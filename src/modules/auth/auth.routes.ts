
import { Router } from "express";

import {
  loginController,
  logoutController,
  meController,
  forgotPasswordController,
  resetPasswordController,
} from "./auth.controller.js";

import { requireAuth } from "../../middleware/auth.middleware.js";

const router = Router();

// ==========================================
// AUTHENTICATION ROUTES
// ==========================================

// Login
router.post("/login", loginController);

// Logout
router.post("/logout", logoutController);

// Current authenticated user
router.get("/me", requireAuth, meController);

// Forgot password
router.post("/forgot-password", forgotPasswordController);

// Reset password
router.post("/reset-password", resetPasswordController);

export default router;
