import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";

const buildUserQuery = (id) => {
  if (ObjectId.isValid(id)) {
    return { $or: [{ _id: new ObjectId(id) }, { _id: id }, { id }] };
  }
  return { $or: [{ _id: id }, { id }] };
};

// Logged-in Buyer: apply to become a Seller
export const applyForSeller = async (req, res) => {
  try {
    const db = getDB();
    const { storeName, storeDescription, portfolioUrl = "", phone = "" } = req.body;

    if (req.user.role === "seller" || req.user.role === "admin") {
      return res.status(400).json({
        success: false,
        message: "You already have seller or admin privileges.",
      });
    }

    if (!storeName?.trim() || !storeDescription?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Store name and description are required.",
      });
    }

    const existing = await db
      .collection("sellerApplications")
      .findOne({ userId: req.user.id });

    if (existing && existing.status === "pending") {
      return res.status(409).json({
        success: false,
        message: "Your seller application is already under review.",
      });
    }

    if (existing && existing.status === "rejected") {
      // Allow re-applying after rejection
      await db.collection("sellerApplications").updateOne(
        { userId: req.user.id },
        {
          $set: {
            storeName: storeName.trim(),
            storeDescription: storeDescription.trim(),
            portfolioUrl: portfolioUrl.trim(),
            phone: phone.trim(),
            status: "pending",
            rejectionReason: "",
            updatedAt: new Date(),
          },
        }
      );
      return res.json({
        success: true,
        message: "Seller application resubmitted successfully.",
      });
    }

    const appDoc = {
      userId: req.user.id,
      userName: req.user.name,
      userEmail: req.user.email,
      userImage: req.user.image || "",
      storeName: storeName.trim(),
      storeDescription: storeDescription.trim(),
      portfolioUrl: portfolioUrl.trim(),
      phone: phone.trim(),
      status: "pending",
      rejectionReason: "",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await db.collection("sellerApplications").insertOne(appDoc);

    res.status(201).json({
      success: true,
      message: "Seller application submitted! Waiting for admin approval.",
      data: { _id: result.insertedId, ...appDoc },
    });
  } catch (error) {
    console.error("applyForSeller error:", error);
    res.status(500).json({ success: false, message: "Failed to submit application." });
  }
};

// Logged-in user: check own application status
export const getMyApplication = async (req, res) => {
  try {
    const db = getDB();
    const application = await db
      .collection("sellerApplications")
      .findOne({ userId: req.user.id });

    res.json({ success: true, data: application || null });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch application status." });
  }
};

// Public: Seller profile & approved products
export const getSellerPublicProfile = async (req, res) => {
  try {
    const db = getDB();
    const sellerId = req.params.id;

    const seller = await db.collection("user").findOne(
      buildUserQuery(sellerId),
      { projection: { name: 1, image: 1, bio: 1, role: 1, createdAt: 1 } }
    );

    if (!seller) {
      return res.status(404).json({ success: false, message: "Seller not found." });
    }

    const [products, application] = await Promise.all([
      db
        .collection("products")
        .find({ sellerId: seller._id.toString(), status: "approved" })
        .sort({ createdAt: -1 })
        .toArray(),
      db.collection("sellerApplications").findOne({ userId: seller._id.toString() }),
    ]);

    res.json({
      success: true,
      seller: {
        id: seller._id.toString(),
        name: seller.name,
        image: seller.image || "",
        bio: seller.bio || "",
        storeName: application?.storeName || seller.name,
        storeDescription: application?.storeDescription || "",
        isVerified: application?.status === "approved",
        productCount: products.length,
      },
      products,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch seller profile." });
  }
};