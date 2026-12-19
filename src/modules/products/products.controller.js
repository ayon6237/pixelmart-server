import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";

const toObjectId = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : null);

// Helper: build filter query for public approved products
export const getProducts = async (req, res) => {
  try {
    const db = getDB();
    const {
      q = "",
      category = "",
      minPrice,
      maxPrice,
      rating,
      fileType = "",
      sort = "newest",
      page = "1",
      limit = "9",
    } = req.query;

    const filter = { status: "approved" };

    // Search by name, description, tags (regex works reliably even on partial words)
    if (q.trim()) {
      const regex = new RegExp(q.trim(), "i");
      filter.$or = [
        { name: regex },
        { shortDescription: regex },
        { fullDescription: regex },
        { tags: regex },
        { sellerName: regex },
      ];
    }

    if (category.trim() && category !== "all") {
      filter.category = new RegExp(`^${category.trim()}$`, "i");
    }

    if (fileType.trim() && fileType !== "all") {
      filter.fileType = new RegExp(`^${fileType.trim()}$`, "i");
    }

    if (minPrice !== undefined && minPrice !== "") {
      filter.price = { ...filter.price, $gte: Number(minPrice) };
    }
    if (maxPrice !== undefined && maxPrice !== "") {
      filter.price = { ...filter.price, $lte: Number(maxPrice) };
    }

    if (rating !== undefined && rating !== "") {
      filter.averageRating = { $gte: Number(rating) };
    }

    // Sorting
    let sortStage = { createdAt: -1 };
    if (sort === "price_asc") sortStage = { price: 1 };
    else if (sort === "price_desc") sortStage = { price: -1 };
    else if (sort === "popular") sortStage = { totalSales: -1, createdAt: -1 };
    else if (sort === "newest") sortStage = { createdAt: -1 };

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, Math.min(50, parseInt(limit, 10) || 9));
    const skip = (pageNum - 1) * limitNum;

    const collection = db.collection("products");
    const [products, total] = await Promise.all([
      collection.find(filter).sort(sortStage).skip(skip).limit(limitNum).toArray(),
      collection.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: products,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum) || 1,
      },
    });
  } catch (error) {
    console.error("getProducts error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch products." });
  }
};

// 6 Featured approved products for Home page
export const getFeaturedProducts = async (_req, res) => {
  try {
    const db = getDB();
    const products = await db
      .collection("products")
      .find({ status: "approved" })
      .sort({ isFeatured: -1, totalSales: -1, createdAt: -1 })
      .limit(6)
      .toArray();

    res.json({ success: true, data: products });
  } catch (error) {
    console.error("getFeaturedProducts error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch featured products." });
  }
};

// Trending approved products based on totalSales
export const getTrendingProducts = async (_req, res) => {
  try {
    const db = getDB();
    const products = await db
      .collection("products")
      .find({ status: "approved" })
      .sort({ totalSales: -1, averageRating: -1 })
      .limit(6)
      .toArray();

    res.json({ success: true, data: products });
  } catch (error) {
    console.error("getTrendingProducts error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch trending products." });
  }
};

// Active categories & fileTypes for filters
export const getProductMeta = async (_req, res) => {
  try {
    const db = getDB();
    const [categories, fileTypes] = await Promise.all([
      db.collection("products").distinct("category", { status: "approved" }),
      db.collection("products").distinct("fileType", { status: "approved" }),
    ]);

    res.json({
      success: true,
      categories: categories.filter(Boolean).sort(),
      fileTypes: fileTypes.filter(Boolean).sort(),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch metadata." });
  }
};

// Featured creators aggregation for Home page
export const getFeaturedCreators = async (_req, res) => {
  try {
    const db = getDB();
    const creators = await db
      .collection("products")
      .aggregate([
        { $match: { status: "approved" } },
        {
          $group: {
            _id: "$sellerId",
            name: { $first: "$sellerName" },
            image: { $first: "$sellerImage" },
            productCount: { $sum: 1 },
            totalSales: { $sum: { $ifNull: ["$totalSales", 0] } },
          },
        },
        { $sort: { productCount: -1, totalSales: -1 } },
        { $limit: 4 },
      ])
      .toArray();

    res.json({ success: true, data: creators });
  } catch (error) {
    console.error("getFeaturedCreators error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch creators." });
  }
};

// Single product details
export const getProductById = async (req, res) => {
  try {
    const db = getDB();
    const id = toObjectId(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: "Invalid product ID." });
    }

    const product = await db.collection("products").findOne({ _id: id });
    if (!product) {
      return res.status(404).json({ success: false, message: "Product not found." });
    }

    // Only approved products are publicly visible
    if (product.status !== "approved") {
      return res.status(404).json({ success: false, message: "Product not available." });
    }

    res.json({ success: true, data: product });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch product details." });
  }
};

// SELLER: Create a new product (always starts as "pending")
export const createProduct = async (req, res) => {
  try {
    const db = getDB();
    const {
      name,
      category,
      shortDescription,
      fullDescription,
      thumbnail,
      previewImages = [],
      fileStorageKey,
      price,
      discountPrice = null,
      tags = [],
      fileType,
      fileSize,
    } = req.body;

    if (!name || !category || !shortDescription || !fullDescription || !thumbnail || !price || !fileType) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required product fields.",
      });
    }

    const regularPrice = Number(price);
    const parsedDiscount =
      discountPrice !== null && discountPrice !== "" ? Number(discountPrice) : null;

    if (Number.isNaN(regularPrice) || regularPrice < 0) {
      return res.status(400).json({ success: false, message: "Invalid regular price." });
    }
    if (parsedDiscount !== null && (Number.isNaN(parsedDiscount) || parsedDiscount >= regularPrice)) {
      return res.status(400).json({
        success: false,
        message: "Discount price must be less than regular price.",
      });
    }

    const newProduct = {
      name: name.trim(),
      category: category.trim(),
      shortDescription: shortDescription.trim(),
      fullDescription: fullDescription.trim(),
      thumbnail: thumbnail.trim(),
      previewImages: Array.isArray(previewImages) ? previewImages : [],
      fileStorageKey: fileStorageKey || `private/products/${Date.now()}-${name.trim().replace(/\s+/g, "-")}`,
      price: regularPrice,
      discountPrice: parsedDiscount,
      tags: Array.isArray(tags)
        ? tags.map((t) => t.trim()).filter(Boolean)
        : String(tags).split(",").map((t) => t.trim()).filter(Boolean),
      fileType: fileType.trim().toUpperCase(),
      fileSize: (fileSize || "10 MB").trim(),
      sellerId: req.user.id,
      sellerName: req.user.name,
      sellerImage: req.user.image || "",
      status: "pending", // Seller cannot self-approve
      rejectionReason: "",
      totalSales: 0,
      averageRating: 0,
      reviewCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await db.collection("products").insertOne(newProduct);

    res.status(201).json({
      success: true,
      message: "Product submitted for admin approval.",
      data: { _id: result.insertedId, ...newProduct },
    });
  } catch (error) {
    console.error("createProduct error:", error);
    res.status(500).json({ success: false, message: "Failed to create product." });
  }
};

// SELLER: Get own products
export const getMyProducts = async (req, res) => {
  try {
    const db = getDB();
    const products = await db
      .collection("products")
      .find({ sellerId: req.user.id })
      .sort({ createdAt: -1 })
      .toArray();

    res.json({ success: true, data: products });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch your products." });
  }
};

// SELLER: Update own product (major updates send back to pending)
export const updateProduct = async (req, res) => {
  try {
    const db = getDB();
    const id = toObjectId(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: "Invalid product ID." });
    }

    const existing = await db.collection("products").findOne({ _id: id });
    if (!existing) {
      return res.status(404).json({ success: false, message: "Product not found." });
    }
    if (existing.sellerId !== req.user.id) {
      return res.status(403).json({ success: false, message: "Forbidden: Not your product." });
    }

    const allowedFields = [
      "name",
      "category",
      "shortDescription",
      "fullDescription",
      "thumbnail",
      "previewImages",
      "fileStorageKey",
      "price",
      "discountPrice",
      "tags",
      "fileType",
      "fileSize",
    ];

    const updates = { updatedAt: new Date() };
    for (const key of allowedFields) {
      if (req.body[key] !== undefined) {
        updates[key] = req.body[key];
      }
    }

    if (updates.price !== undefined) updates.price = Number(updates.price);
    if (updates.discountPrice !== undefined && updates.discountPrice !== "" && updates.discountPrice !== null) {
      updates.discountPrice = Number(updates.discountPrice);
    }

    // Re-submit for approval if key product fields changed
    const majorChanged = ["name", "price", "fileStorageKey", "category", "thumbnail"].some(
      (field) => req.body[field] !== undefined
    );
    if (majorChanged) {
      updates.status = "pending";
      updates.rejectionReason = "";
    }

    await db.collection("products").updateOne({ _id: id }, { $set: updates });
    const updated = await db.collection("products").findOne({ _id: id });

    res.json({
      success: true,
      message: majorChanged
        ? "Product updated and resubmitted for approval."
        : "Product updated successfully.",
      data: updated,
    });
  } catch (error) {
    console.error("updateProduct error:", error);
    res.status(500).json({ success: false, message: "Failed to update product." });
  }
};

// SELLER: Delete own product
export const deleteProduct = async (req, res) => {
  try {
    const db = getDB();
    const id = toObjectId(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: "Invalid product ID." });
    }

    const existing = await db.collection("products").findOne({ _id: id });
    if (!existing) {
      return res.status(404).json({ success: false, message: "Product not found." });
    }
    if (existing.sellerId !== req.user.id) {
      return res.status(403).json({ success: false, message: "Forbidden: Not your product." });
    }

    await db.collection("products").deleteOne({ _id: id });
    res.json({ success: true, message: "Product deleted successfully." });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to delete product." });
  }
};