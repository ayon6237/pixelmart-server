import { getDB } from "../../config/db.js";

// GET /api/dashboard/buyer
export const getBuyerDashboard = async (req, res) => {
  try {
    const db = getDB();
    const buyerId = req.user.id;

    const [orderStats, reviewCount, recentOrders] = await Promise.all([
      db
        .collection("orders")
        .aggregate([
          { $match: { buyerId, paymentStatus: "paid" } },
          {
            $group: {
              _id: null,
              totalPurchases: { $sum: 1 },
              totalSpent: { $sum: "$totalAmount" },
              downloadableProducts: { $sum: { $size: "$items" } },
            },
          },
        ])
        .toArray(),
      db.collection("reviews").countDocuments({ buyerId }),
      db
        .collection("orders")
        .find({ buyerId, paymentStatus: "paid" })
        .sort({ paidAt: -1, createdAt: -1 })
        .limit(5)
        .toArray(),
    ]);

    const summary = orderStats[0] || {
      totalPurchases: 0,
      totalSpent: 0,
      downloadableProducts: 0,
    };

    res.json({
      success: true,
      stats: {
        totalPurchases: summary.totalPurchases,
        totalSpent: Number(summary.totalSpent.toFixed(2)),
        downloadableProducts: summary.downloadableProducts,
        totalReviews: reviewCount,
      },
      recentOrders,
    });
  } catch (error) {
    console.error("getBuyerDashboard error:", error);
    res.status(500).json({ success: false, message: "Failed to load buyer dashboard." });
  }
};

// GET /api/dashboard/seller
export const getSellerDashboard = async (req, res) => {
  try {
    const db = getDB();
    const sellerId = req.user.id;

    const [productCounts, salesAgg, monthlySales, topProducts] = await Promise.all([
      db
        .collection("products")
        .aggregate([
          { $match: { sellerId } },
          {
            $group: {
              _id: null,
              totalProducts: { $sum: 1 },
              approvedProducts: {
                $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] },
              },
              pendingProducts: {
                $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] },
              },
              rejectedProducts: {
                $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] },
              },
              avgRating: { $avg: "$averageRating" },
            },
          },
        ])
        .toArray(),
      db
        .collection("orders")
        .aggregate([
          { $match: { paymentStatus: "paid", "items.sellerId": sellerId } },
          { $unwind: "$items" },
          { $match: { "items.sellerId": sellerId } },
          {
            $group: {
              _id: null,
              totalSales: { $sum: "$items.quantity" },
              grossSales: { $sum: "$items.price" },
              estimatedEarnings: { $sum: "$items.sellerEarnings" },
            },
          },
        ])
        .toArray(),
      db
        .collection("orders")
        .aggregate([
          { $match: { paymentStatus: "paid", "items.sellerId": sellerId } },
          { $unwind: "$items" },
          { $match: { "items.sellerId": sellerId } },
          {
            $group: {
              _id: {
                $dateToString: { format: "%Y-%m", date: { $ifNull: ["$paidAt", "$createdAt"] } },
              },
              sales: { $sum: "$items.quantity" },
              earnings: { $sum: "$items.sellerEarnings" },
              gross: { $sum: "$items.price" },
            },
          },
          { $sort: { _id: 1 } },
          { $limit: 12 },
        ])
        .toArray(),
      db
        .collection("products")
        .find({ sellerId, status: "approved" })
        .sort({ totalSales: -1 })
        .limit(5)
        .project({ name: 1, category: 1, price: 1, totalSales: 1, averageRating: 1, thumbnail: 1 })
        .toArray(),
    ]);

    const pStats = productCounts[0] || {
      totalProducts: 0,
      approvedProducts: 0,
      pendingProducts: 0,
      rejectedProducts: 0,
      avgRating: 0,
    };
    const sStats = salesAgg[0] || { totalSales: 0, grossSales: 0, estimatedEarnings: 0 };

    res.json({
      success: true,
      stats: {
        totalProducts: pStats.totalProducts,
        approvedProducts: pStats.approvedProducts,
        pendingProducts: pStats.pendingProducts,
        rejectedProducts: pStats.rejectedProducts,
        averageRating: Number((pStats.avgRating || 0).toFixed(1)),
        totalSales: sStats.totalSales,
        grossSales: Number(sStats.grossSales.toFixed(2)),
        estimatedEarnings: Number(sStats.estimatedEarnings.toFixed(2)),
      },
      monthlySales: monthlySales.map((m) => ({
        month: m._id,
        sales: m.sales,
        earnings: Number(m.earnings.toFixed(2)),
        gross: Number(m.gross.toFixed(2)),
      })),
      topProducts,
    });
  } catch (error) {
    console.error("getSellerDashboard error:", error);
    res.status(500).json({ success: false, message: "Failed to load seller dashboard." });
  }
};

// GET /api/dashboard/admin
export const getAdminDashboard = async (_req, res) => {
  try {
    const db = getDB();

    const [
      userCounts,
      productCounts,
      orderCounts,
      monthlyRevenue,
      categoryDist,
      userGrowth,
    ] = await Promise.all([
      db
        .collection("user")
        .aggregate([
          {
            $group: {
              _id: null,
              totalUsers: { $sum: 1 },
              totalSellers: { $sum: { $cond: [{ $eq: ["$role", "seller"] }, 1, 0] } },
              totalBuyers: { $sum: { $cond: [{ $eq: ["$role", "buyer"] }, 1, 0] } },
            },
          },
        ])
        .toArray(),
      db
        .collection("products")
        .aggregate([
          {
            $group: {
              _id: null,
              totalProducts: { $sum: 1 },
              pendingApprovals: {
                $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] },
              },
            },
          },
        ])
        .toArray(),
      db
        .collection("orders")
        .aggregate([
          { $match: { paymentStatus: "paid" } },
          {
            $group: {
              _id: null,
              totalOrders: { $sum: 1 },
              grossRevenue: { $sum: "$totalAmount" },
            },
          },
        ])
        .toArray(),
      db
        .collection("orders")
        .aggregate([
          { $match: { paymentStatus: "paid" } },
          {
            $group: {
              _id: {
                $dateToString: { format: "%Y-%m", date: { $ifNull: ["$paidAt", "$createdAt"] } },
              },
              revenue: { $sum: "$totalAmount" },
              orders: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
          { $limit: 12 },
        ])
        .toArray(),
      db
        .collection("products")
        .aggregate([
          { $group: { _id: "$category", count: { $sum: 1 } } },
          { $sort: { count: -1 } },
        ])
        .toArray(),
      db
        .collection("user")
        .aggregate([
          {
            $group: {
              _id: {
                $dateToString: {
                  format: "%Y-%m",
                  date: { $ifNull: ["$createdAt", new Date()] },
                },
              },
              users: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
          { $limit: 12 },
        ])
        .toArray(),
    ]);

    const u = userCounts[0] || { totalUsers: 0, totalSellers: 0, totalBuyers: 0 };
    const p = productCounts[0] || { totalProducts: 0, pendingApprovals: 0 };
    const o = orderCounts[0] || { totalOrders: 0, grossRevenue: 0 };

    res.json({
      success: true,
      stats: {
        totalUsers: u.totalUsers,
        totalSellers: u.totalSellers,
        totalBuyers: u.totalBuyers,
        totalProducts: p.totalProducts,
        pendingApprovals: p.pendingApprovals,
        totalOrders: o.totalOrders,
        grossRevenue: Number(o.grossRevenue.toFixed(2)),
      },
      monthlyRevenue: monthlyRevenue.map((m) => ({
        month: m._id,
        revenue: Number(m.revenue.toFixed(2)),
        orders: m.orders,
      })),
      categoryDistribution: categoryDist.map((c) => ({
        name: c._id || "Other",
        value: c.count,
      })),
      userGrowth: userGrowth.map((g) => ({
        month: g._id,
        users: g.users,
      })),
    });
  } catch (error) {
    console.error("getAdminDashboard error:", error);
    res.status(500).json({ success: false, message: "Failed to load admin dashboard." });
  }
};