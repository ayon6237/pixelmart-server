import { Router } from "express";
import { verifyToken } from "../../middlewares/authMiddleware.js";
import {
  getMyProfile,
  updateMyProfile,
  getWishlist,
  toggleWishlist,
} from "./users.controller.js";

const userRoute = Router();

userRoute.get("/profile", verifyToken, getMyProfile);
userRoute.patch("/profile", verifyToken, updateMyProfile);
userRoute.get("/wishlist", verifyToken, getWishlist);
userRoute.post("/wishlist/:productId", verifyToken, toggleWishlist);

export default userRoute;