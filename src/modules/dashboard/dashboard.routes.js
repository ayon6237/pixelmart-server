import { Router } from "express";
import { verifyToken, verifySeller, verifyAdmin } from "../../middlewares/authMiddleware.js";
import {
  getBuyerDashboard,
  getSellerDashboard,
  getAdminDashboard,
} from "./dashboard.controller.js";

const dashboardRoute = Router();

dashboardRoute.get("/buyer", verifyToken, getBuyerDashboard);
dashboardRoute.get("/seller", verifyToken, verifySeller, getSellerDashboard);
dashboardRoute.get("/admin", verifyToken, verifyAdmin, getAdminDashboard);

export default dashboardRoute;