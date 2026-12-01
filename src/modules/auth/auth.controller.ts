
import { Request, Response } from "express";
import {
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  SESSION_DURATION_MS,
} from "../../config/session.js";
import { loginSchema } from "./auth.validator.js";
import { loginUser, logoutUser } from "./auth.service.js";

/**
 * @openapi
 * /api/auth/login:
 *   post:
 *     summary: Log in to BizPoint
 *     description: Authenticates a user and creates an HttpOnly cookie session that expires after 10 minutes of inactivity.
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
 *                 example: johin@example.com
 *               password:
 *                 type: string
 *                 format: password
 *                 example: SecurePass123!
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

/**
 * @openapi
 * /api/auth/logout:
 *   post:
 *     summary: Log out of BizPoint
 *     description: Revokes the current session and clears the session cookie.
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

/**
 * @openapi
 * /api/auth/me:
 *   get:
 *     summary: Get the currently authenticated user
 *     description: Returns the profile details of the user associated with the current session.
 *     tags:
 *       - Authentication
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Authenticated user retrieved successfully
 *       401:
 *         description: Authentication required or session expired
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
