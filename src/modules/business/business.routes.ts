import { Router } from "express";
import {
  registerBusinessController,
  getUserBusinessesController,
} from "./business.controller.js";

import { requireAuth } from "../../middleware/auth.middleware.js";

const router = Router();

// Business registration
router.post("/register", registerBusinessController);

// Get businesses belonging to authenticated user
router.get("/my", requireAuth, getUserBusinessesController);






export default router;