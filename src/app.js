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

const allowedOrigins = [
  "http://localhost:3000",
  process.env.CLIENT_URL,
].filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
  })
);

// Better Auth handler (MUST be before express.json)
app.all("/api/auth/{*splat}", (req, res) => {
  const auth = getAuth();
  return toNodeHandler(auth)(req, res);
});

app.use(express.json());

// Health check
app.get("/", (_req, res) => {
  res.json({
    success: true,
    message: "PixelMart API is running",
  });
});

// Issue JWT from verified Better Auth session (for Express API calls)
app.post("/api/jwt", verifyToken, (req, res) => {
  const token = jwt.sign(
    { userId: req.user.id, email: req.user.email, role: req.user.role },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );

  res.json({
    success: true,
    token,
    user: req.user,
  });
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

export default app;