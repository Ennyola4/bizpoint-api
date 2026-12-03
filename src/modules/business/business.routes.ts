
import { Router } from "express";

import {
  registerBusinessController,
  getUserBusinessesController,
} from "./business.controller.js";

import { requireAuth } from "../../middleware/auth.middleware.js";
import productRoutes from "../product/product.routes.js";

const router = Router();

// Business registration
router.post("/register", registerBusinessController);

// Get businesses belonging to authenticated user
router.get("/my", requireAuth, getUserBusinessesController);

// Product management
router.use("/:businessId/products", productRoutes);

export default router;
