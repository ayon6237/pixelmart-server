import { Router } from "express";
import { verifyToken } from "../../middlewares/authMiddleware.js";
import {
  applyForSeller,
  getMyApplication,
  getSellerPublicProfile,
} from "./sellers.controller.js";

const router = Router();

router.post("/apply", verifyToken, applyForSeller);
router.get("/my-application", verifyToken, getMyApplication);
router.get("/:id/profile", getSellerPublicProfile);

export default router;