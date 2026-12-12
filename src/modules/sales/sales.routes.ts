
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
 *     description: >
 *       Creates a sale and automatically deducts product stock.
 *       Sales can be fully paid, partially paid, or unpaid.
 *       A customer can optionally be attached to the sale.
 *       If the customer has an account balance, it is automatically
 *       applied before calculating any remaining amount.
 *       Any remaining unpaid amount is subject to the customer's
 *       available credit limit and requires a due date.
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
 *               - items
 *             properties:
 *               customerId:
 *                 type: string
 *                 format: uuid
 *                 description: Optional customer associated with the sale.
 *               paymentAmount:
 *                 type: number
 *                 minimum: 0.01
 *                 multipleOf: 0.01
 *                 description: >
 *                   Optional immediate payment amount in naira.
 *                   If omitted, no immediate payment is recorded.
 *                   Must be provided together with paymentMethod.
 *               paymentMethod:
 *                 type: string
 *                 enum: [CASH, TRANSFER, POS]
 *                 description: Required when paymentAmount is provided.
 *               dueDate:
 *                 type: string
 *                 format: date-time
 *                 description: >
 *                   Required when the sale has an outstanding balance
 *                   after applying account balance and immediate payment.
 *               items:
 *                 type: array
 *                 minItems: 1
 *                 maxItems: 100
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
 *                       maximum: 2147483647
 *           examples:
 *             fullyPaidSale:
 *               summary: Fully paid sale
 *               value:
 *                 paymentAmount: 15000
 *                 paymentMethod: CASH
 *                 items:
 *                   - productId: "11111111-1111-4111-8111-111111111111"
 *                     quantity: 2
 *             creditSale:
 *               summary: Customer credit sale
 *               value:
 *                 customerId: "22222222-2222-4222-8222-222222222222"
 *                 paymentAmount: 5000
 *                 paymentMethod: TRANSFER
 *                 dueDate: "2026-12-20T23:59:59.000Z"
 *                 items:
 *                   - productId: "11111111-1111-4111-8111-111111111111"
 *                     quantity: 2
 *             unpaidSale:
 *               summary: Fully unpaid customer sale
 *               value:
 *                 customerId: "22222222-2222-4222-8222-222222222222"
 *                 dueDate: "2026-12-20T23:59:59.000Z"
 *                 items:
 *                   - productId: "11111111-1111-4111-8111-111111111111"
 *                     quantity: 2
 *     responses:
 *       201:
 *         description: Sale created successfully
 *       400:
 *         description: Validation failed, missing due date, or invalid payment amount
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Insufficient permissions
 *       404:
 *         description: Product or customer not found
 *       409:
 *         description: Insufficient stock, inactive customer, or credit limit exceeded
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
