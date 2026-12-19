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

const productsRoutes = Router();

// Public routes
productsRoutes.get("/", getProducts);
productsRoutes.get("/featured", getFeaturedProducts);
productsRoutes.get("/trending", getTrendingProducts);
productsRoutes.get("/meta", getProductMeta);
productsRoutes.get("/creators", getFeaturedCreators);

// Seller protected routes (placed before /:id)
productsRoutes.get("/seller/my-products", verifyToken, verifySeller, getMyProducts);
productsRoutes.post("/", verifyToken, verifySeller, createProduct);
productsRoutes.patch("/:id", verifyToken, verifySeller, updateProduct);
productsRoutes.delete("/:id", verifyToken, verifySeller, deleteProduct);

// Single public product detail
productsRoutes.get("/:id", getProductById);

export default productsRoutes;