
import { Router } from "express";

import { requireAuth } from "../../middleware/auth.middleware.js";
import { requireBusinessMembership } from "../../middleware/business.middleware.js";
import { requirePermission } from "../../middleware/permission.middleware.js";

import {
    createTransactionController,
    getTransactionsController,
    getTransactionByIdController,
    reverseTransactionController,
    createTransactionCategoryController,
    getTransactionCategoriesController,
    updateTransactionCategoryController,
    deactivateTransactionCategoryController,
} from "./transaction.controller.js";

const router = Router({ mergeParams: true });

// All transaction routes require authentication
router.use(requireAuth);

/**
 * @swagger
 * tags:
 *   name: Transactions
 *   description: Income, expenses, transaction history and financial category management
 */

/**
 * @swagger
 * /api/business/{businessId}/transactions:
 *   post:
 *     summary: Create an income or expense transaction
 *     description: Creates a manual financial transaction for the selected business. System-generated transaction types cannot be created manually.
 *     tags: [Transactions]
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
 *               - type
 *               - paymentMethod
 *               - amount
 *             properties:
 *               type:
 *                 type: string
 *                 enum: [INCOME, EXPENSE]
 *                 example: EXPENSE
 *               paymentMethod:
 *                 type: string
 *                 enum: [CASH, TRANSFER, POS, OTHER]
 *                 example: TRANSFER
 *               amount:
 *                 type: number
 *                 exclusiveMinimum: 0
 *                 example: 15000
 *                 description: Amount in Naira, not kobo.
 *               categoryId:
 *                 type: string
 *                 format: uuid
 *                 nullable: true
 *               description:
 *                 type: string
 *                 maxLength: 500
 *                 example: Monthly electricity bill
 *               reference:
 *                 type: string
 *                 maxLength: 100
 *                 example: ELEC-2026-001
 *               transactionDate:
 *                 type: string
 *                 format: date-time
 *                 example: "2026-12-04T10:00:00.000Z"
 *     responses:
 *       201:
 *         description: Transaction created successfully
 *       400:
 *         description: Validation failed or invalid transaction category
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business membership or permission required
 */
router.post(
    "/",
    requireBusinessMembership,
    requirePermission("transactions.create"),
    createTransactionController,
);

/**
 * @swagger
 * /api/business/{businessId}/transactions:
 *   get:
 *     summary: Get business transactions
 *     description: Returns a paginated list of transactions with optional filters.
 *     tags: [Transactions]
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
 *         name: type
 *         schema:
 *           type: string
 *           enum: [INCOME, EXPENSE, SALE_PAYMENT, REFUND, DEBT_REPAYMENT]
 *       - in: query
 *         name: paymentMethod
 *         schema:
 *           type: string
 *           enum: [CASH, TRANSFER, POS, OTHER]
 *       - in: query
 *         name: categoryId
 *         schema:
 *           type: string
 *           format: uuid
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
 *           minimum: 1
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 100
 *           default: 20
 *     responses:
 *       200:
 *         description: Transactions retrieved successfully
 *       400:
 *         description: Invalid query parameters
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business membership or permission required
 */
router.get(
    "/",
    requireBusinessMembership,
    requirePermission("transactions.read"),
    getTransactionsController,
);

/**
 * @swagger
 * /api/business/{businessId}/transactions/categories:
 *   post:
 *     summary: Create a transaction category
 *     description: Creates a category for manually recorded income or expenses.
 *     tags: [Transactions]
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
 *               - name
 *               - type
 *             properties:
 *               name:
 *                 type: string
 *                 minLength: 2
 *                 maxLength: 100
 *                 example: Electricity
 *               type:
 *                 type: string
 *                 enum: [INCOME, EXPENSE]
 *                 example: EXPENSE
 *     responses:
 *       201:
 *         description: Transaction category created successfully
 *       400:
 *         description: Validation failed or duplicate category
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business membership or permission required
 */
router.post(
    "/categories",
    requireBusinessMembership,
    requirePermission("transactions.manage"),
    createTransactionCategoryController,
);

/**
 * @swagger
 * /api/business/{businessId}/transactions/categories:
 *   get:
 *     summary: Get transaction categories
 *     description: Returns all transaction categories belonging to the selected business, including inactive categories.
 *     tags: [Transactions]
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
 *         description: Transaction categories retrieved successfully
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business membership or permission required
 */
router.get(
    "/categories",
    requireBusinessMembership,
    requirePermission("transactions.read"),
    getTransactionCategoriesController,
);

/**
 * @swagger
 * /api/business/{businessId}/transactions/categories/{categoryId}:
 *   patch:
 *     summary: Update a transaction category
 *     description: Updates the name or active status of a business transaction category.
 *     tags: [Transactions]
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
 *         name: categoryId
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
 *                 minLength: 2
 *                 maxLength: 100
 *                 example: Electricity and Utilities
 *               isActive:
 *                 type: boolean
 *                 example: true
 *     responses:
 *       200:
 *         description: Transaction category updated successfully
 *       400:
 *         description: Validation failed or duplicate category
 *       404:
 *         description: Transaction category not found
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business membership or permission required
 */
router.patch(
    "/categories/:categoryId",
    requireBusinessMembership,
    requirePermission("transactions.manage"),
    updateTransactionCategoryController,
);

/**
 * @swagger
 * /api/business/{businessId}/transactions/categories/{categoryId}:
 *   delete:
 *     summary: Deactivate a transaction category
 *     description: Deactivates a category without deleting its existing transaction history.
 *     tags: [Transactions]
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
 *         name: categoryId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Transaction category deactivated successfully
 *       404:
 *         description: Transaction category not found
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business membership or permission required
 */
router.delete(
    "/categories/:categoryId",
    requireBusinessMembership,
    requirePermission("transactions.manage"),
    deactivateTransactionCategoryController,
);


/**
 * @swagger
 * /api/business/{businessId}/transactions/{transactionId}/reverse:
 *   post:
 *     summary: Reverse a financial transaction
 *     description: Reverses an eligible transaction by marking the original as reversed and creating an opposite transaction. Financial records are retained for audit purposes.
 *     tags: [Transactions]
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
 *         name: transactionId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       201:
 *         description: Transaction reversed successfully
 *       400:
 *         description: Transaction reversal is not permitted
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business membership or permission required
 *       404:
 *         description: Transaction not found
 *       409:
 *         description: Transaction has already been reversed
 */
router.post(
    "/:transactionId/reverse",
    requireBusinessMembership,
    requirePermission("transactions.reverse"),
    reverseTransactionController,
);

/**
 * @swagger
 * /api/business/{businessId}/transactions/{transactionId}:
 *   get:
 *     summary: Get a transaction by ID
 *     description: Retrieves one transaction belonging to the selected business.
 *     tags: [Transactions]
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
 *         name: transactionId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Transaction retrieved successfully
 *       404:
 *         description: Transaction not found
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business membership or permission required
 */
router.get(
    "/:transactionId",
    requireBusinessMembership,
    requirePermission("transactions.read"),
    getTransactionByIdController,
);

export default router;
