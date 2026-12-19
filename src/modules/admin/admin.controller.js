import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";

const toObjectId = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : null);
const buildUserQuery = (id) => {
  if (ObjectId.isValid(id)) {
    return { $or: [{ _id: new ObjectId(id) }, { _id: id }, { id }] };
  }
  return { $or: [{ _id: id }, { id }] };
};

// USERS
export const getAllUsers = async (_req, res) => {
  try {
    const db = getDB();
    const users = await db
      .collection("user")
      .find({}, { projection: { name: 1, email: 1, image: 1, role: 1, accountStatus: 1, createdAt: 1 } })
      .sort({ createdAt: -1 })
      .toArray();

    res.json({ success: true, data: users });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch users." });
  }
};

export const updateUserRole = async (req, res) => {
  try {
    const db = getDB();
    const { role } = req.body;
    const allowed = ["admin", "seller", "buyer"];
    if (!allowed.includes(role)) {
      return res.status(400).json({ success: false, message: "Invalid role specified." });
    }

    const target = await db.collection("user").findOne(buildUserQuery(req.params.id));
    if (!target) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    // Prevent demoting the only active admin
    if (target.role === "admin" && role !== "admin") {
      const adminCount = await db
        .collection("user")
        .countDocuments({ role: "admin", accountStatus: { $ne: "blocked" } });
      if (adminCount <= 1) {
        return res.status(400).json({
          success: false,
          message: "Cannot demote the only active Admin account.",
        });
      }
    }

    await db.collection("user").updateOne(buildUserQuery(req.params.id), {
      $set: { role, updatedAt: new Date() },
    });

    res.json({ success: true, message: `User role updated to ${role}.` });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to update role." });
  }
};

export const updateUserStatus = async (req, res) => {
  try {
    const db = getDB();
    const { accountStatus } = req.body;
    if (!["active", "blocked"].includes(accountStatus)) {
      return res.status(400).json({ success: false, message: "Invalid account status." });
    }

    const target = await db.collection("user").findOne(buildUserQuery(req.params.id));
    if (!target) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    if (target.role === "admin" && accountStatus === "blocked") {
      const adminCount = await db
        .collection("user")
        .countDocuments({ role: "admin", accountStatus: { $ne: "blocked" } });
      if (adminCount <= 1) {
        return res.status(400).json({
          success: false,
          message: "Cannot block the only active Admin account.",
        });
      }
    }

    await db.collection("user").updateOne(buildUserQuery(req.params.id), {
      $set: { accountStatus, updatedAt: new Date() },
    });

    res.json({ success: true, message: `User account ${accountStatus}.` });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to update user status." });
  }
};

// SELLER APPLICATIONS
export const getSellerApplications = async (_req, res) => {
  try {
    const db = getDB();
    const applications = await db
      .collection("sellerApplications")
      .find({})
      .sort({ createdAt: -1 })
      .toArray();

    res.json({ success: true, data: applications });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch applications." });
  }
};

export const reviewSellerApplication = async (req, res) => {
  try {
    const db = getDB();
    const id = toObjectId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid application ID." });

    const { status, rejectionReason = "" } = req.body;
    if (!["approved", "rejected"].includes(status)) {
      return res.status(400).json({ success: false, message: "Status must be approved or rejected." });
    }

    const appDoc = await db.collection("sellerApplications").findOne({ _id: id });
    if (!appDoc) return res.status(404).json({ success: false, message: "Application not found." });

    await db.collection("sellerApplications").updateOne(
      { _id: id },
      { $set: { status, rejectionReason: rejectionReason.trim(), updatedAt: new Date() } }
    );

    if (status === "approved") {
      await db.collection("user").updateOne(buildUserQuery(appDoc.userId), {
        $set: { role: "seller", updatedAt: new Date() },
      });
    }

    res.json({ success: true, message: `Seller application ${status}.` });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to review application." });
  }
};

// PRODUCTS MODERATION
export const getAllProductsAdmin = async (_req, res) => {
  try {
    const db = getDB();
    const products = await db.collection("products").find({}).sort({ createdAt: -1 }).toArray();
    res.json({ success: true, data: products });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch products." });
  }
};

export const updateProductStatus = async (req, res) => {
  try {
    const db = getDB();
    const id = toObjectId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid product ID." });

    const { status, rejectionReason = "" } = req.body;
    if (!["approved", "rejected", "archived", "pending"].includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid product status." });
    }
    if (status === "rejected" && !rejectionReason.trim()) {
      return res.status(400).json({
        success: false,
        message: "A rejection reason is required when rejecting a product.",
      });
    }

    await db.collection("products").updateOne(
      { _id: id },
      { $set: { status, rejectionReason: rejectionReason.trim(), updatedAt: new Date() } }
    );

    res.json({ success: true, message: `Product marked as ${status}.` });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to update product status." });
  }
};

export const deleteProductAdmin = async (req, res) => {
  try {
    const db = getDB();
    const id = toObjectId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid product ID." });

    await db.collection("products").deleteOne({ _id: id });
    res.json({ success: true, message: "Product deleted permanently." });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to delete product." });
  }
};

// ORDERS & PAYMENTS
export const getAllOrdersAdmin = async (req, res) => {
  try {
    const db = getDB();
    const { q = "", status = "" } = req.query;
    const filter = {};
    if (status && status !== "all") filter.paymentStatus = status;
    if (q.trim()) {
      const regex = new RegExp(q.trim(), "i");
      filter.$or = [{ orderCode: regex }, { buyerEmail: regex }, { transactionId: regex }];
    }

    const orders = await db.collection("orders").find(filter).sort({ createdAt: -1 }).toArray();
    res.json({ success: true, data: orders });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch orders." });
  }
};

// REVIEWS MODERATION
export const getAllReviewsAdmin = async (_req, res) => {
  try {
    const db = getDB();
    const reviews = await db.collection("reviews").find({}).sort({ createdAt: -1 }).toArray();
    res.json({ success: true, data: reviews });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch reviews." });
  }
};

export const deleteReviewAdmin = async (req, res) => {
  try {
    const db = getDB();
    const id = toObjectId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid review ID." });

    const { moderationReason = "" } = req.body || {};
    if (!moderationReason.trim()) {
      return res.status(400).json({
        success: false,
        message: "A moderation reason is required to remove a review.",
      });
    }

    const existing = await db.collection("reviews").findOne({ _id: id });
    if (!existing) return res.status(404).json({ success: false, message: "Review not found." });

    await db.collection("reviews").deleteOne({ _id: id });

    // Recalculate product rating
    const stats = await db
      .collection("reviews")
      .aggregate([
        { $match: { productId: existing.productId } },
        { $group: { _id: "$productId", avgRating: { $avg: "$rating" }, count: { $sum: 1 } } },
      ])
      .toArray();

    const prodObjId = toObjectId(existing.productId);
    if (prodObjId) {
      await db.collection("products").updateOne(
        { _id: prodObjId },
        {
          $set: {
            averageRating: stats[0] ? Number(stats[0].avgRating.toFixed(1)) : 0,
            reviewCount: stats[0] ? stats[0].count : 0,
          },
        }
      );
    }

    res.json({ success: true, message: "Review removed by admin moderation." });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to remove review." });
  }
};