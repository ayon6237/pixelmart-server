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

const router = Router();

// Public
router.get("/recent", getRecentReviews);
router.get("/product/:productId", getProductReviews);

// Protected
router.get("/my-reviews", verifyToken, getMyReviews);
router.get("/seller", verifyToken, verifySeller, getSellerReviews);
router.post("/", verifyToken, createReview);
router.patch("/:id", verifyToken, updateReview);
router.delete("/:id", verifyToken, deleteReview);

export default router;