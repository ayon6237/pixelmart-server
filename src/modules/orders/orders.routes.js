import { Router } from "express";
import { verifyToken, verifySeller } from "../../middlewares/authMiddleware.js";
import {
  createCheckoutSession,
  verifyStripePayment,
  getMyPurchases,
  getOrderById,
  getSellerSales,
} from "./orders.controller.js";

const orderRoute = Router();

orderRoute.post("/create-checkout-session", verifyToken, createCheckoutSession);
orderRoute.post("/verify-payment", verifyToken, verifyStripePayment);
orderRoute.get("/my-purchases", verifyToken, getMyPurchases);
orderRoute.get("/seller/sales", verifyToken, verifySeller, getSellerSales);
orderRoute.get("/:id", verifyToken, getOrderById);

export default orderRoute;