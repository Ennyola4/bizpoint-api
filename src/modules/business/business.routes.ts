
import { Router } from "express";

import {
  registerBusinessController,
  createAdditionalBusinessController,
  getUserBusinessesController,
  getBusinessSettingsController,
  updateBusinessSettingsController,
} from "./business.controller.js";

import { requireAuth } from "../../middleware/auth.middleware.js";
import { requireBusinessMembership } from "../../middleware/business.middleware.js";
import { requirePermission } from "../../middleware/permission.middleware.js";

import productRoutes from "../product/product.routes.js";

const router = Router();

// Business registration
router.post("/register", registerBusinessController);

// Create an additional business under an existing Owner account
router.post("/", requireAuth, createAdditionalBusinessController);

// Get businesses belonging to authenticated user
router.get("/my", requireAuth, getUserBusinessesController);

// Business settings
router.get(
  "/:businessId/settings",
  requireAuth,
  requireBusinessMembership,
  requirePermission("business.read"),
  getBusinessSettingsController,
);

router.patch(
  "/:businessId/settings",
  requireAuth,
  requireBusinessMembership,
  requirePermission("business.update"),
  updateBusinessSettingsController,
);

// Product management
router.use("/:businessId/products", productRoutes);

export default router;
