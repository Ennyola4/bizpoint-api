
import { Request, Response } from "express";

import {
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  SESSION_DURATION_MS,
} from "../../config/session.js";

import {
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "./auth.validator.js";

import {
  loginUser,
  logoutUser,
  forgotPasswordUser,
  resetPasswordUser,
} from "./auth.service.js";

// ==========================================
// LOGIN
// ==========================================

/**
 * @openapi
 * /api/auth/login:
 *   post:
 *     summary: Log in to BizPoint
 *     tags:
 *       - Authentication
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - password
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *               password:
 *                 type: string
 *                 format: password
 *     responses:
 *       200:
 *         description: Login successful
 *       400:
 *         description: Validation failed
 *       401:
 *         description: Invalid email or password
 *       403:
 *         description: Account is suspended
 *       500:
 *         description: Internal server error
 */

export async function loginController(req: Request, res: Response) {
  try {
    const validation = loginSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: validation.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const result = await loginUser(validation.data);

    res.cookie(SESSION_COOKIE_NAME, result.accessToken, {
      ...getSessionCookieOptions(),
      maxAge: SESSION_DURATION_MS,
    });

    const { accessToken, ...safeResult } = result;

    return res.status(200).json({
      success: true,
      message: "Login successful",
      data: safeResult,
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "Invalid email or password") {
        return res.status(401).json({
          success: false,
          message: error.message,
        });
      }

      if (error.message === "Your account is currently suspended") {
        return res.status(403).json({
          success: false,
          message: error.message,
        });
      }
    }

    console.error("Login error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong during login",
    });
  }
}

// ==========================================
// LOGOUT
// ==========================================

/**
 * @openapi
 * /api/auth/logout:
 *   post:
 *     summary: Log out of BizPoint
 *     tags:
 *       - Authentication
 *     responses:
 *       200:
 *         description: Logout successful
 *       500:
 *         description: Internal server error
 */

export async function logoutController(req: Request, res: Response) {
  try {
    const token = req.cookies?.[SESSION_COOKIE_NAME];

    if (typeof token === "string") {
      await logoutUser(token);
    }

    res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions());

    return res.status(200).json({
      success: true,
      message: "Logout successful",
    });
  } catch (error) {
    console.error("Logout error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong during logout",
    });
  }
}

// ==========================================
// GET CURRENT USER
// ==========================================

/**
 * @openapi
 * /api/auth/me:
 *   get:
 *     summary: Get the currently authenticated user
 *     tags:
 *       - Authentication
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Authenticated user retrieved successfully
 *       401:
 *         description: Authentication required
 */

export function meController(req: Request, res: Response) {
  if (!req.authUser) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  return res.status(200).json({
    success: true,
    data: {
      user: req.authUser,
    },
  });
}

// ==========================================
// FORGOT PASSWORD
// ==========================================

/**
 * @openapi
 * /api/auth/forgot-password:
 *   post:
 *     summary: Request a password reset link
 *     tags:
 *       - Authentication
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *                 example: user@example.com
 *     responses:
 *       200:
 *         description: Password reset instructions processed
 *       400:
 *         description: Validation failed
 *       500:
 *         description: Internal server error
 */

export async function forgotPasswordController(
  req: Request,
  res: Response,
) {
  try {
    const validation = forgotPasswordSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: validation.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    await forgotPasswordUser(validation.data);

    return res.status(200).json({
      success: true,
      message:
        "If an account exists with this email, password reset instructions will be sent.",
    });
  } catch (error) {
    console.error("Forgot password error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to process password reset request",
    });
  }
}

// ==========================================
// RESET PASSWORD
// ==========================================

/**
 * @openapi
 * /api/auth/reset-password:
 *   post:
 *     summary: Reset account password using a reset token
 *     tags:
 *       - Authentication
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - token
 *               - password
 *               - confirmPassword
 *             properties:
 *               token:
 *                 type: string
 *               password:
 *                 type: string
 *                 minLength: 8
 *               confirmPassword:
 *                 type: string
 *     responses:
 *       200:
 *         description: Password reset successful
 *       400:
 *         description: Validation failed
 *       401:
 *         description: Invalid or expired reset token
 *       500:
 *         description: Internal server error
 */

export async function resetPasswordController(
  req: Request,
  res: Response,
) {
  try {
    const validation = resetPasswordSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: validation.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    await resetPasswordUser(validation.data);

    return res.status(200).json({
      success: true,
      message: "Password reset successful. Please log in with your new password.",
    });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "Invalid or expired password reset link"
    ) {
      return res.status(401).json({
        success: false,
        message: error.message,
      });
    }

    console.error("Reset password error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to reset password",
    });
  }
}
