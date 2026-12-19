import { Router } from "express";
import { verifyToken, verifySeller } from "../../middlewares/authMiddleware.js";
import {
  getRecentReviews,
  getProductReviews,
  getMyReviews,
  getSellerReviews,
  createReview,
  updateReview,
  deleteReview,
} from "./reviews.controller.js";

const reviewsRoutes = Router();

// Public
reviewsRoutes.get("/recent", getRecentReviews);
reviewsRoutes.get("/product/:productId", getProductReviews);

// Protected
reviewsRoutes.get("/my-reviews", verifyToken, getMyReviews);
reviewsRoutes.get("/seller", verifyToken, verifySeller, getSellerReviews);
reviewsRoutes.post("/", verifyToken, createReview);
reviewsRoutes.patch("/:id", verifyToken, updateReview);
reviewsRoutes.delete("/:id", verifyToken, deleteReview);

export default reviewsRoutes;