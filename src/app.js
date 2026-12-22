import express from "express";
import cors from "cors";
import jwt from "jsonwebtoken";
import { toNodeHandler } from "better-auth/node";
import { getAuth } from "./config/auth.js";
import { verifyToken } from "./middlewares/authMiddleware.js";
import productsRoutes from "./modules/products/products.routes.js";
import reviewsRoutes from "./modules/reviews/reviews.routes.js";
import sellersRoutes from "./modules/seller/sellers.routes.js";
import ordersRoute from "./modules/orders/orders.routes.js";
import aiRoute from "./modules/ai/ai.routes.js";
import usersRoute from "./modules/users/users.routes.js";
import dashboardRoute from "./modules/dashboard/dashboard.routes.js";
import adminRoute from "./modules/admin/admin.routes.js";

const app = express();

// Vercel reverse proxy-er pichone secure cookie thikmoto kaj korar jonno
app.set("trust proxy", 1);

const cleanUrl = (url) => (url || "").trim().replace(/\/+$/, "");

const clientOrigins = (process.env.CLIENT_URL || "")
  .split(",")
  .map(cleanUrl)
  .filter(Boolean);

const allowedOrigins = [
  ...new Set(["http://localhost:3000", ...clientOrigins]),
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(cleanUrl(origin))) {
        return callback(null, true);
      }
      console.warn("CORS blocked origin:", origin);
      return callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    optionsSuccessStatus: 204,
  })
);

// Better Auth handler (MUST be before express.json)
app.all("/api/auth/{*splat}", async (req, res, next) => {
  try {
    const auth = getAuth();
    return await toNodeHandler(auth)(req, res);
  } catch (error) {
    console.error("Better Auth handler error:", error);
    if (!res.headersSent) {
      return res.status(500).json({
        success: false,
        message: "Authentication service error.",
      });
    }
    return next(error);
  }
});

app.use(express.json());

// Health check
app.get("/", (_req, res) => {
  res.json({
    success: true,
    message: "PixelMart API is running",
  });
});

// Issue JWT from verified Better Auth session / cookie / sessionToken fallback
app.post("/api/jwt", verifyToken, (req, res) => {
  try {
    const secret = (process.env.JWT_SECRET || "").trim();
    if (!secret) {
      console.error("/api/jwt error: JWT_SECRET is missing");
      return res.status(500).json({
        success: false,
        message: "Server configuration error: JWT secret missing.",
      });
    }

    const token = jwt.sign(
      { userId: req.user.id, email: req.user.email, role: req.user.role },
      secret,
      { expiresIn: "7d" }
    );

    return res.json({
      success: true,
      token,
      user: req.user,
    });
  } catch (error) {
    console.error("/api/jwt error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to issue JWT token.",
    });
  }
});

// Get currently authenticated user (reload-safe profile check)
app.get("/api/users/me", verifyToken, (req, res) => {
  res.json({ success: true, user: req.user });
});

app.use("/api/products", productsRoutes);
app.use("/api/reviews", reviewsRoutes);
app.use("/api/sellers", sellersRoutes);
app.use("/api/orders", ordersRoute);
app.use("/api/ai", aiRoute);
app.use("/api/users", usersRoute);
app.use("/api/dashboard", dashboardRoute);
app.use("/api/admin", adminRoute);

// Global error handler (clean JSON error + Vercel log)
app.use((err, _req, res, next) => {
  console.error("Unhandled server error:", err);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || "Internal server error.",
  });
});

export default app;