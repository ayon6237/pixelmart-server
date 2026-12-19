import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";

const toObjectId = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : null);

// Recalculate product averageRating and reviewCount via aggregation
async function recalculateProductRating(db, productIdStr) {
  const stats = await db
    .collection("reviews")
    .aggregate([
      { $match: { productId: productIdStr } },
      {
        $group: {
          _id: "$productId",
          avgRating: { $avg: "$rating" },
          count: { $sum: 1 },
        },
      },
    ])
    .toArray();

  const productObjId = toObjectId(productIdStr);
  if (!productObjId) return;

  if (stats.length > 0) {
    await db.collection("products").updateOne(
      { _id: productObjId },
      {
        $set: {
          averageRating: Number(stats[0].avgRating.toFixed(1)),
          reviewCount: stats[0].count,
        },
      }
    );
  } else {
    await db.collection("products").updateOne(
      { _id: productObjId },
      { $set: { averageRating: 0, reviewCount: 0 } }
    );
  }
}

// Public: recent reviews for Home page (min 4 dynamically)
export const getRecentReviews = async (_req, res) => {
  try {
    const db = getDB();
    const reviews = await db
      .collection("reviews")
      .find({})
      .sort({ createdAt: -1 })
      .limit(6)
      .toArray();

    res.json({ success: true, data: reviews });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch reviews." });
  }
};

// Public: reviews for a specific product
export const getProductReviews = async (req, res) => {
  try {
    const db = getDB();
    const reviews = await db
      .collection("reviews")
      .find({ productId: req.params.productId })
      .sort({ createdAt: -1 })
      .toArray();

    res.json({ success: true, data: reviews });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch product reviews." });
  }
};

// Buyer: get own reviews
export const getMyReviews = async (req, res) => {
  try {
    const db = getDB();
    const reviews = await db
      .collection("reviews")
      .find({ buyerId: req.user.id })
      .sort({ createdAt: -1 })
      .toArray();

    res.json({ success: true, data: reviews });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch your reviews." });
  }
};

// Seller: get reviews on their own products
export const getSellerReviews = async (req, res) => {
  try {
    const db = getDB();
    const { productId, rating } = req.query;

    const myProducts = await db
      .collection("products")
      .find({ sellerId: req.user.id }, { projection: { _id: 1 } })
      .toArray();

    const productIds = myProducts.map((p) => p._id.toString());
    if (productIds.length === 0) {
      return res.json({ success: true, data: [] });
    }

    const filter = { productId: { $in: productIds } };
    if (productId && productIds.includes(productId)) {
      filter.productId = productId;
    }
    if (rating) {
      filter.rating = Number(rating);
    }

    const reviews = await db
      .collection("reviews")
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();

    res.json({ success: true, data: reviews });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch seller reviews." });
  }
};

// Buyer: create a review (must have purchased & cannot review own product)
export const createReview = async (req, res) => {
  try {
    const db = getDB();
    const { productId, rating, comment } = req.body;

    if (!productId || !rating || !comment?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Product, rating, and comment are required.",
      });
    }

    const productObjId = toObjectId(productId);
    if (!productObjId) {
      return res.status(400).json({ success: false, message: "Invalid product ID." });
    }

    const product = await db.collection("products").findOne({ _id: productObjId });
    if (!product) {
      return res.status(404).json({ success: false, message: "Product not found." });
    }

    // Sellers cannot review their own product
    if (product.sellerId === req.user.id) {
      return res.status(403).json({
        success: false,
        message: "You cannot review your own product.",
      });
    }

    // Verify purchase
    const purchased = await db.collection("orders").findOne({
      buyerId: req.user.id,
      paymentStatus: "paid",
      "items.productId": productId,
    });

    if (!purchased) {
      return res.status(403).json({
        success: false,
        message: "Only verified purchasers can review this product.",
      });
    }

    const numRating = Math.min(5, Math.max(1, Number(rating)));
    const reviewDoc = {
      productId,
      productName: product.name,
      productThumbnail: product.thumbnail,
      buyerId: req.user.id,
      buyerName: req.user.name,
      buyerImage: req.user.image || "",
      rating: numRating,
      comment: comment.trim(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await db.collection("reviews").insertOne(reviewDoc);
    await recalculateProductRating(db, productId);

    res.status(201).json({
      success: true,
      message: "Review submitted successfully.",
      data: { _id: result.insertedId, ...reviewDoc },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "You have already reviewed this product.",
      });
    }
    console.error("createReview error:", error);
    res.status(500).json({ success: false, message: "Failed to submit review." });
  }
};

// Buyer: update own review
export const updateReview = async (req, res) => {
  try {
    const db = getDB();
    const id = toObjectId(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: "Invalid review ID." });
    }

    const existing = await db.collection("reviews").findOne({ _id: id });
    if (!existing) {
      return res.status(404).json({ success: false, message: "Review not found." });
    }
    if (existing.buyerId !== req.user.id) {
      return res.status(403).json({ success: false, message: "Forbidden: Not your review." });
    }

    const updates = { updatedAt: new Date() };
    if (req.body.rating !== undefined) {
      updates.rating = Math.min(5, Math.max(1, Number(req.body.rating)));
    }
    if (req.body.comment !== undefined) {
      updates.comment = req.body.comment.trim();
    }

    await db.collection("reviews").updateOne({ _id: id }, { $set: updates });
    await recalculateProductRating(db, existing.productId);

    res.json({ success: true, message: "Review updated successfully." });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to update review." });
  }
};

// Buyer: delete own review
export const deleteReview = async (req, res) => {
  try {
    const db = getDB();
    const id = toObjectId(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: "Invalid review ID." });
    }

    const existing = await db.collection("reviews").findOne({ _id: id });
    if (!existing) {
      return res.status(404).json({ success: false, message: "Review not found." });
    }
    if (existing.buyerId !== req.user.id) {
      return res.status(403).json({ success: false, message: "Forbidden: Not your review." });
    }

    await db.collection("reviews").deleteOne({ _id: id });
    await recalculateProductRating(db, existing.productId);

    res.json({ success: true, message: "Review deleted successfully." });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to delete review." });
  }
};