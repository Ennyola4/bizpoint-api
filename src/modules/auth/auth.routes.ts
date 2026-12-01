import { Router } from "express";
import {
  loginController,
  logoutController,
  meController,
} from "./auth.controller.js";

import { requireAuth } from "../../middleware/auth.middleware.js";

const router = Router();

router.post("/login", loginController);
router.post("/logout", logoutController);
router.get("/me", requireAuth, meController);

export default router;