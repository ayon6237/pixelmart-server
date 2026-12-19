import { getDB } from "../config/db.js";

export async function initIndexes() {
  const db = getDB();

  await Promise.all([
    // Products: text search + filter/sort compound indexes
    db.collection("products").createIndex(
      { name: "text", shortDescription: "text", fullDescription: "text", tags: "text" },
      { name: "product_text_search" }
    ),
    db.collection("products").createIndex({ status: 1, category: 1, price: 1 }),
    db.collection("products").createIndex({ status: 1, totalSales: -1 }),
    db.collection("products").createIndex({ status: 1, createdAt: -1 }),
    db.collection("products").createIndex({ sellerId: 1 }),

    // Orders & Payments
    db.collection("orders").createIndex({ buyerId: 1, createdAt: -1 }),
    db.collection("orders").createIndex({ paymentStatus: 1, createdAt: -1 }),
    db.collection("orders").createIndex({ transactionId: 1 }, { sparse: true }),

    // Reviews: 1 review per buyer per product
    db.collection("reviews").createIndex(
      { productId: 1, buyerId: 1 },
      { unique: true }
    ),
    db.collection("reviews").createIndex({ productId: 1, createdAt: -1 }),

    // Seller applications
    db.collection("sellerApplications").createIndex({ userId: 1 }, { unique: true }),
    db.collection("sellerApplications").createIndex({ status: 1 }),
  ]);

  console.log("MongoDB indexes initialized");
}