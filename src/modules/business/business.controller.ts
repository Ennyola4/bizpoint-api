
import { Request, Response } from "express";
import {
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  SESSION_DURATION_MS,
} from "../../config/session.js";
import {
  registerBusinessSchema,
  createAdditionalBusinessSchema,
  updateBusinessSettingsSchema,
} from "./business.validator.js";
import {
  registerBusiness,
  BusinessLocationLimitError,
  createAdditionalBusiness,
  getUserBusinesses,
  getBusinessSettings,
  updateBusinessSettings,
} from "./business.service.js";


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


/**
 * @openapi
 * /api/business/{businessId}/settings:
 *   get:
 *     summary: Get business settings
 *     tags:
 *       - Business
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Business settings retrieved successfully
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Permission denied
 *       404:
 *         description: Business not found
 */
export async function getBusinessSettingsController(
  req: Request,
  res: Response,
) {
  try {
    const businessId = Array.isArray(req.params.businessId)
      ? req.params.businessId[0]
      : req.params.businessId;

    if (!businessId) {
      return res.status(400).json({
        success: false,
        message: "Business ID is required",
      });
    }

    const settings = await getBusinessSettings(businessId);

    return res.status(200).json({
      success: true,
      message: "Business settings retrieved successfully",
      data: settings,
    });
  } catch (error) {
    console.error("Get business settings error:", error);

    if (error instanceof Error && error.message === "Business not found") {
      return res.status(404).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "Something went wrong while retrieving business settings",
    });
  }
}

/**
 * @openapi
 * /api/business/{businessId}/settings:
 *   patch:
 *     summary: Update business settings
 *     tags:
 *       - Business
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *               phone:
 *                 type: string
 *                 nullable: true
 *               address:
 *                 type: string
 *                 nullable: true
 *               receiptFooter:
 *                 type: string
 *               defaultLowStockLevel:
 *                 type: integer
 *                 minimum: 0
 *               allowSalesWhenStockIsZero:
 *                 type: boolean
 *               dailySummaryEnabled:
 *                 type: boolean
 *               lowStockAlertsEnabled:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Business settings updated successfully
 *       400:
 *         description: Validation failed
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Permission denied
 *       404:
 *         description: Business not found
 */
export async function updateBusinessSettingsController(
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

    const businessId = Array.isArray(req.params.businessId)
      ? req.params.businessId[0]
      : req.params.businessId;

    if (!businessId) {
      return res.status(400).json({
        success: false,
        message: "Business ID is required",
      });
    }

    const validation = updateBusinessSettingsSchema.safeParse(req.body);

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

    const settings = await updateBusinessSettings(
      businessId,
      req.authUser.id,
      validation.data,
    );

    return res.status(200).json({
      success: true,
      message: "Business settings updated successfully",
      data: settings,
    });
  } catch (error) {
    console.error("Update business settings error:", error);

    if (error instanceof Error && error.message === "Business not found") {
      return res.status(404).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "Something went wrong while updating business settings",
    });
  }
}



/**
 * @openapi
 * /api/business:
 *   post:
 *     summary: Create an additional business
 *     description: Allows an existing Owner to create another business under their existing account. No new user account or session is created.
 *     tags:
 *       - Business
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - businessName
 *             properties:
 *               businessName:
 *                 type: string
 *                 example: Enitan's Second Mini Mart
 *               businessType:
 *                 type: string
 *                 example: RETAIL
 *               businessPhone:
 *                 type: string
 *                 example: "08012345678"
 *               address:
 *                 type: string
 *                 example: 15 Allen Avenue
 *               state:
 *                 type: string
 *                 example: Lagos
 *     responses:
 *       201:
 *         description: Additional business created successfully
 *       400:
 *         description: Validation failed
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Only an existing business Owner can create another business, or the Account location limit has been reached
 *       500:
 *         description: Internal server error
 */
export async function createAdditionalBusinessController(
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

    const validation = createAdditionalBusinessSchema.safeParse(req.body);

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

    const result = await createAdditionalBusiness(
      req.authUser.id,
      validation.data,
    );

    return res.status(201).json({
      success: true,
      message: "Additional business created successfully",
      data: result,
    });
  } catch (error) {
    console.error("Create additional business error:", error);

    if (
      error instanceof Error &&
      (
        error.message ===
          "Only an existing business Owner can create another business" ||
        error instanceof BusinessLocationLimitError
      )
    ) {
      return res.status(403).json({
        success: false,
        message: error.message,
      });
    }
    return res.status(500).json({
      success: false,
      message: "Something went wrong while creating the business",
    });
  }
}


