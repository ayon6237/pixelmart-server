import { Router } from "express";
import { verifyToken, verifySeller } from "../../middlewares/authMiddleware.js";
import {
  getProducts,
  getFeaturedProducts,
  getTrendingProducts,
  getProductMeta,
  getFeaturedCreators,
  getProductById,
  createProduct,
  getMyProducts,
  updateProduct,
  deleteProduct,
} from "./products.controller.js";

const router = Router();

// Public routes
router.get("/", getProducts);
router.get("/featured", getFeaturedProducts);
router.get("/trending", getTrendingProducts);
router.get("/meta", getProductMeta);
router.get("/creators", getFeaturedCreators);

// Seller protected routes (placed before /:id)
router.get("/seller/my-products", verifyToken, verifySeller, getMyProducts);
router.post("/", verifyToken, verifySeller, createProduct);
router.patch("/:id", verifyToken, verifySeller, updateProduct);
router.delete("/:id", verifyToken, verifySeller, deleteProduct);

// Single public product detail
router.get("/:id", getProductById);

export default router;