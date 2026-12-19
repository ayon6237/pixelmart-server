import { Router } from "express";
import { recommendProducts } from "./ai.controller.js";

const aiRoute = Router();

aiRoute.post("/recommend", recommendProducts);

export default aiRoute;