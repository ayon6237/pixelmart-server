import { Router } from "express";
import { verifyToken, verifyAdmin } from "../../middlewares/authMiddleware.js";
import {
  getAllUsers,
  updateUserRole,
  updateUserStatus,
  getSellerApplications,
  reviewSellerApplication,
  getAllProductsAdmin,
  updateProductStatus,
  deleteProductAdmin,
  getAllOrdersAdmin,
  getAllReviewsAdmin,
  deleteReviewAdmin,
} from "./admin.controller.js";

const adminRoute = Router();

// Every admin route requires BOTH valid auth AND admin role
adminRoute.use(verifyToken, verifyAdmin);

adminRoute.get("/users", getAllUsers);
adminRoute.patch("/users/:id/role", updateUserRole);
adminRoute.patch("/users/:id/status", updateUserStatus);

adminRoute.get("/seller-applications", getSellerApplications);
adminRoute.patch("/seller-applications/:id", reviewSellerApplication);

adminRoute.get("/products", getAllProductsAdmin);
adminRoute.patch("/products/:id/status", updateProductStatus);
adminRoute.delete("/products/:id", deleteProductAdmin);

adminRoute.get("/orders", getAllOrdersAdmin);

adminRoute.get("/reviews", getAllReviewsAdmin);
adminRoute.delete("/reviews/:id", deleteReviewAdmin);

export default adminRoute;