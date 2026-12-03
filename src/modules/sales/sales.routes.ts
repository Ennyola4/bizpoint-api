
import { Router } from "express";

import { requireAuth } from "../../middleware/auth.middleware.js";
import { requireBusinessMembership } from "../../middleware/business.middleware.js";
import { requirePermission } from "../../middleware/permission.middleware.js";

import {
    createSaleController,
    getSalesController,
    getSaleByIdController,
} from "./sales.controller.js";

const router = Router({ mergeParams: true });

// All sales routes require authentication.
router.use(requireAuth);

/**
 * @swagger
 * /api/business/{businessId}/sales:
 *   post:
 *     summary: Create a sale
 *     description: Creates a fully paid sale and automatically deducts product stock.
 *     tags: [Sales]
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
 *             required:
 *               - paymentMethod
 *               - items
 *             properties:
 *               paymentMethod:
 *                 type: string
 *                 enum: [CASH, TRANSFER, POS]
 *               items:
 *                 type: array
 *                 minItems: 1
 *                 items:
 *                   type: object
 *                   required:
 *                     - productId
 *                     - quantity
 *                   properties:
 *                     productId:
 *                       type: string
 *                       format: uuid
 *                     quantity:
 *                       type: integer
 *                       minimum: 1
 *     responses:
 *       201:
 *         description: Sale created successfully
 *       400:
 *         description: Validation failed
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Insufficient permissions
 *       404:
 *         description: Product not found
 *       409:
 *         description: Insufficient stock
 */
router.post(
    "/",
    requireBusinessMembership,
    requirePermission("sales.create"),
    createSaleController,
);

/**
 * @swagger
 * /api/business/{businessId}/sales:
 *   get:
 *     summary: Get all sales
 *     description: Retrieves sales belonging to the authenticated business with filtering and pagination.
 *     tags: [Sales]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *         description: Search by receipt number
 *       - in: query
 *         name: paymentMethod
 *         schema:
 *           type: string
 *           enum: [CASH, TRANSFER, POS]
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [COMPLETED, VOIDED, PARTIALLY_RETURNED, RETURNED]
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *           maximum: 100
 *     responses:
 *       200:
 *         description: Sales retrieved successfully
 *       400:
 *         description: Invalid query parameters
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Insufficient permissions
 */
router.get(
    "/",
    requireBusinessMembership,
    requirePermission("sales.read"),
    getSalesController,
);

/**
 * @swagger
 * /api/business/{businessId}/sales/{saleId}:
 *   get:
 *     summary: Get a sale by ID
 *     description: Retrieves a sale, including its items and stock movements.
 *     tags: [Sales]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: path
 *         name: saleId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Sale retrieved successfully
 *       400:
 *         description: Invalid sale ID
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Insufficient permissions
 *       404:
 *         description: Sale not found
 */
router.get(
    "/:saleId",
    requireBusinessMembership,
    requirePermission("sales.read"),
    getSaleByIdController,
);

export default router;
