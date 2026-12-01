
import { Request, Response } from "express";
import {
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  SESSION_DURATION_MS,
} from "../../config/session.js";
import { registerBusinessSchema } from "./business.validator.js";
import { registerBusiness, getUserBusinesses } from "./business.service.js";


/**
 * @openapi
 * /api/business/register:
 *   post:
 *     summary: Register a new business
 *     description: Creates a user account, registers a business, assigns the Owner role, and creates an authenticated session.
 *     tags:
 *       - Business
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - fullName
 *               - email
 *               - password
 *               - businessName
 *               - businessType
 *             properties:
 *               fullName:
 *                 type: string
 *                 example: John Mary
 *               email:
 *                 type: string
 *                 format: email
 *                 example: johin@example.com
 *               password:
 *                 type: string
 *                 format: password
 *                 minLength: 8
 *                 maxLength: 72
 *                 example: SecurePass123!
 *               phone:
 *                 type: string
 *                 nullable: true
 *                 example: "08012345678"
 *               businessName:
 *                 type: string
 *                 example: John's Mini Mart
 *               businessType:
 *                 type: string
 *                 example: RETAIL
 *               businessPhone:
 *                 type: string
 *                 nullable: true
 *                 example: "08098765432"
 *               address:
 *                 type: string
 *                 nullable: true
 *                 example: 12 Allen Avenue
 *               state:
 *                 type: string
 *                 nullable: true
 *                 example: Lagos
 *     responses:
 *       201:
 *         description: Business registered successfully. An authenticated session cookie is created.
 *       400:
 *         description: Validation failed
 *       409:
 *         description: An account with this email already exists
 *       500:
 *         description: Internal server error
 */
export async function registerBusinessController(
  req: Request,
  res: Response,
) {
  try {
    const validation = registerBusinessSchema.safeParse(req.body);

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

    const result = await registerBusiness(validation.data);

    res.cookie(SESSION_COOKIE_NAME, result.accessToken, {
      ...getSessionCookieOptions(),
      maxAge: SESSION_DURATION_MS,
    });

    const { accessToken, ...safeResult } = result;

    return res.status(201).json({
      success: true,
      message: "Business registered successfully",
      data: safeResult,
    });
  } catch (error) {
    console.error("Business registration error:", error);

    if (
      error instanceof Error &&
      error.message === "An account with this email already exists"
    ) {
      return res.status(409).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "Something went wrong during registration",
    });
  }
}




/**
 * @openapi
 * /api/business/my:
 *   get:
 *     summary: Get my businesses
 *     description: Retrieves all active businesses associated with the currently authenticated user, including their roles and permissions.
 *     tags:
 *       - Business
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Businesses retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 message:
 *                   type: string
 *                   example: Businesses retrieved successfully
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *       401:
 *         description: Authentication required
 *       500:
 *         description: Internal server error
 */



export async function getUserBusinessesController(
  req: Request,
  res: Response,
) {
  try {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const businesses = await getUserBusinesses(req.authUser.id);

    return res.status(200).json({
      success: true,
      message: "Businesses retrieved successfully",
      data: businesses,
    });
  } catch (error) {
    console.error("Get user businesses error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while retrieving businesses",
    });
  }
}

