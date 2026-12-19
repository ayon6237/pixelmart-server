import { Router } from "express";
import { verifyToken } from "../../middlewares/authMiddleware.js";
import {
  applyForSeller,
  getMyApplication,
  getSellerPublicProfile,
} from "./sellers.controller.js";

const sellersRoutes = Router();

sellersRoutes.post("/apply", verifyToken, applyForSeller);
sellersRoutes.get("/my-application", verifyToken, getMyApplication);
sellersRoutes.get("/:id/profile", getSellerPublicProfile);

export default sellersRoutes;