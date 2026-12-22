import Stripe from "stripe";
import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";

const toObjectId = (id) => {
  const idStr = String(id || "").trim();
  return /^[0-9a-fA-F]{24}$/.test(idStr) && ObjectId.isValid(idStr)
    ? new ObjectId(idStr)
    : null;
};

const getStripe = () => {
  const secretKey = (process.env.STRIPE_SECRET_KEY || "").trim();
  if (!secretKey) {
    throw new Error("STRIPE_SECRET_KEY is not configured in environment variables.");
  }
  return new Stripe(secretKey);
};

// POST /api/orders/create-checkout-session (Buyer / Logged-in user)
export const createCheckoutSession = async (req, res) => {
  try {
    const db = getDB();
    const { items = [], couponCode = "" } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: "Your cart is empty." });
    }

    const productIds = items
      .map((item) => toObjectId(item.productId))
      .filter(Boolean);

    if (productIds.length === 0) {
      return res.status(400).json({ success: false, message: "Invalid product IDs." });
    }

    // Fetch real approved products from MongoDB (never trust client prices)
    const dbProducts = await db
      .collection("products")
      .find({ _id: { $in: productIds }, status: "approved" })
      .toArray();

    if (dbProducts.length === 0) {
      return res.status(404).json({ success: false, message: "No valid approved products found." });
    }

    const orderItems = [];
    let subtotal = 0;

    for (const prod of dbProducts) {
      // Prevent sellers from buying their own product
      if (prod.sellerId === req.user.id) {
        return res.status(400).json({
          success: false,
          message: `You cannot purchase your own product: ${prod.name}`,
        });
      }

      const unitPrice =
        prod.discountPrice != null && Number(prod.discountPrice) < Number(prod.price)
          ? Number(prod.discountPrice)
          : Number(prod.price);

      const commission = Number((unitPrice * 0.1).toFixed(2)); // 10% platform commission
      const sellerEarnings = Number((unitPrice - commission).toFixed(2)); // 90% net

      subtotal += unitPrice;
      orderItems.push({
        productId: prod._id.toString(),
        name: prod.name,
        category: prod.category,
        thumbnail: prod.thumbnail,
        fileType: prod.fileType,
        fileSize: prod.fileSize,
        fileStorageKey: prod.fileStorageKey,
        sellerId: prod.sellerId,
        sellerName: prod.sellerName,
        price: unitPrice,
        quantity: 1,
        commission,
        sellerEarnings,
      });
    }

    subtotal = Number(subtotal.toFixed(2));

    // Optional coupon validation (simple backend-checked promo codes)
    let discountAmount = 0;
    let appliedCoupon = null;
    if (couponCode?.trim()) {
      const code = couponCode.trim().toUpperCase();
      const couponDoc = await db.collection("coupons").findOne({
        code,
        isActive: true,
        expiresAt: { $gt: new Date() },
      });
      if (couponDoc && (!couponDoc.usageLimit || couponDoc.usedCount < couponDoc.usageLimit)) {
        discountAmount =
          couponDoc.discountType === "percent"
            ? Number(((subtotal * couponDoc.discountValue) / 100).toFixed(2))
            : Math.min(subtotal, Number(couponDoc.discountValue));
        appliedCoupon = code;
      }
    }

    const totalAmount = Number(Math.max(0.5, subtotal - discountAmount).toFixed(2));

    // Create pending order in MongoDB
    const orderDoc = {
      orderCode: `PM-${Date.now().toString().slice(-8)}`,
      buyerId: req.user.id,
      buyerName: req.user.name,
      buyerEmail: req.user.email,
      items: orderItems,
      subtotal,
      discountAmount,
      couponCode: appliedCoupon,
      totalAmount,
      paymentGateway: "stripe",
      paymentStatus: "pending",
      orderStatus: "pending",
      transactionId: null,
      stripeSessionId: null,
      paidAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const insertResult = await db.collection("orders").insertOne(orderDoc);
    const orderId = insertResult.insertedId.toString();

    const stripe = getStripe();
    const clientUrl = (process.env.CLIENT_URL || "http://localhost:3000")
      .split(",")[0]
      .trim()
      .replace(/\/+$/, "");

    const lineItems = orderItems.map((item) => ({
      price_data: {
        currency: "usd",
        product_data: {
          name: item.name,
          description: `${item.category} • ${item.fileType}`,
          images: item.thumbnail?.startsWith("http") ? [item.thumbnail] : [],
        },
        unit_amount: Math.round(item.price * 100),
      },
      quantity: 1,
    }));

    let session;
    try {
      session = await stripe.checkout.sessions.create({
        // Card-only rakhte allowed_payment_method_types use kora hoyeche
        // (Dashboard default sob methods dekhate ei line ta remove kore dio)
        allowed_payment_method_types: ["card"],
        mode: "payment",
        customer_email: req.user.email,
        line_items: lineItems,
        metadata: {
          orderId,
          buyerId: req.user.id,
          couponCode: appliedCoupon || "",
        },
        success_url: `${clientUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}&order_id=${orderId}`,
        cancel_url: `${clientUrl}/payment/cancelled?order_id=${orderId}`,
      });
    } catch (stripeError) {
      // Stripe session fail hole pending order MongoDB-te jome thakbe na
      await db.collection("orders").deleteOne({ _id: insertResult.insertedId }).catch(() => {});
      throw stripeError;
    }

    await db.collection("orders").updateOne(
      { _id: insertResult.insertedId },
      { $set: { stripeSessionId: session.id, updatedAt: new Date() } }
    );

    res.json({
      success: true,
      url: session.url,
      sessionId: session.id,
      orderId,
      summary: { subtotal, discountAmount, totalAmount, appliedCoupon },
    });
  } catch (error) {
    console.error("createCheckoutSession error:", error);
    res.status(500).json({
      success: false,
      message: error.message || "Failed to initiate Stripe checkout.",
    });
  }
};

// POST /api/orders/verify-payment (Server-side Stripe verification)
export const verifyStripePayment = async (req, res) => {
  try {
    const db = getDB();
    const { sessionId, orderId } = req.body;

    if (!sessionId) {
      return res.status(400).json({ success: false, message: "Stripe session ID is required." });
    }

    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId);

    const targetOrderId = orderId || session.metadata?.orderId;
    const objId = toObjectId(targetOrderId);
    if (!objId) {
      return res.status(400).json({ success: false, message: "Invalid order ID." });
    }

    const order = await db.collection("orders").findOne({ _id: objId });
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found." });
    }

    // Ownership check
    if (order.buyerId !== req.user.id && req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Forbidden: Not your order." });
    }

    // Idempotent: already verified
    if (order.paymentStatus === "paid") {
      return res.json({ success: true, alreadyVerified: true, order });
    }

    if (session.payment_status !== "paid") {
      await db.collection("orders").updateOne(
        { _id: objId },
        { $set: { paymentStatus: "failed", orderStatus: "failed", updatedAt: new Date() } }
      );
      return res.status(400).json({
        success: false,
        message: "Payment has not been completed.",
      });
    }

    const transactionId =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.id;

    // Update order status to paid
    await db.collection("orders").updateOne(
      { _id: objId },
      {
        $set: {
          paymentStatus: "paid",
          orderStatus: "completed",
          transactionId,
          paidAt: new Date(),
          updatedAt: new Date(),
        },
      }
    );

    // Increment totalSales for each purchased product
    const bulkProductOps = order.items
      .map((item) => {
        const prodObjId = toObjectId(item.productId);
        if (!prodObjId) return null;
        return {
          updateOne: {
            filter: { _id: prodObjId },
            update: { $inc: { totalSales: 1 } },
          },
        };
      })
      .filter(Boolean);

    if (bulkProductOps.length > 0) {
      await db.collection("products").bulkWrite(bulkProductOps);
    }

    // Update coupon usage count if applied
    if (order.couponCode) {
      await db.collection("coupons").updateOne(
        { code: order.couponCode },
        { $inc: { usedCount: 1 } }
      );
    }

    const updatedOrder = await db.collection("orders").findOne({ _id: objId });

    res.json({
      success: true,
      message: "Payment verified successfully! Your downloads are ready.",
      order: updatedOrder,
    });
  } catch (error) {
    console.error("verifyStripePayment error:", error);
    res.status(500).json({ success: false, message: "Payment verification failed." });
  }
};

// GET /api/orders/my-purchases (Buyer)
export const getMyPurchases = async (req, res) => {
  try {
    const db = getDB();
    const orders = await db
      .collection("orders")
      .find({ buyerId: req.user.id })
      .sort({ createdAt: -1 })
      .toArray();

    res.json({ success: true, data: orders });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch purchases." });
  }
};

// GET /api/orders/:id (Single order detail - Buyer owner or Admin)
export const getOrderById = async (req, res) => {
  try {
    const db = getDB();
    const objId = toObjectId(req.params.id);
    if (!objId) {
      return res.status(400).json({ success: false, message: "Invalid order ID." });
    }

    const order = await db.collection("orders").findOne({ _id: objId });
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found." });
    }

    if (order.buyerId !== req.user.id && req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Forbidden." });
    }

    res.json({ success: true, data: order });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch order." });
  }
};

// GET /api/orders/seller/sales (Seller sales & earnings items)
export const getSellerSales = async (req, res) => {
  try {
    const db = getDB();
    const sales = await db
      .collection("orders")
      .aggregate([
        { $match: { paymentStatus: "paid", "items.sellerId": req.user.id } },
        { $unwind: "$items" },
        { $match: { "items.sellerId": req.user.id } },
        {
          $project: {
            _id: 1,
            orderCode: 1,
            paidAt: 1,
            createdAt: 1,
            buyerName: 1,
            productId: "$items.productId",
            productName: "$items.name",
            quantity: "$items.quantity",
            grossSale: "$items.price",
            commission: "$items.commission",
            netEarnings: "$items.sellerEarnings",
          },
        },
        { $sort: { paidAt: -1, createdAt: -1 } },
      ])
      .toArray();

    const totals = sales.reduce(
      (acc, row) => ({
        grossSales: Number((acc.grossSales + row.grossSale).toFixed(2)),
        totalCommission: Number((acc.totalCommission + row.commission).toFixed(2)),
        netEarnings: Number((acc.netEarnings + row.netEarnings).toFixed(2)),
      }),
      { grossSales: 0, totalCommission: 0, netEarnings: 0 }
    );

    res.json({ success: true, data: sales, totals });
  } catch (error) {
    console.error("getSellerSales error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch seller sales." });
  }
};