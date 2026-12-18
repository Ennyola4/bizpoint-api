
import { Router } from "express";

import { requireAuth } from "../../middleware/auth.middleware.js";
import { requireBusinessMembership } from "../../middleware/business.middleware.js";
import { requirePermission } from "../../middleware/permission.middleware.js";
import { requireFeature } from "../../middleware/feature.middleware.js";

import {
    getPriceGuardController,
    updatePriceGuardSettingsController,
    recordSupplierCostController,
    getProductCostHistoryController,
    updateProductSellingPriceController,
    applyAllPriceSuggestionsController,
} from "./priceGuard.controller.js";

const router = Router({ mergeParams: true });

// All Price Guard routes require authentication.
router.use(requireAuth);

// ==========================================
// GET PRICE GUARD DASHBOARD
// ==========================================




/**
 * @swagger
 * /api/business/{businessId}/price-guard:
 *   get:
 *     summary: Get Price Guard dashboard
 *     description: Retrieves tracked products, current margins, suggested selling prices, product statuses and estimated monthly profit leakage.
 *     tags: [Price Guard]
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
 *         description: Price Guard dashboard retrieved successfully.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: Business membership or permission denied.
 *       404:
 *         description: Price Guard business settings not found.
 */

router.get(
    "/",
    requireBusinessMembership,
    requireFeature("priceGuardEnabled", "Price Guard"),
    requirePermission("price-guard.read"),
    getPriceGuardController,
);

// ==========================================
// UPDATE PRICE GUARD SETTINGS
// ==========================================



/**
 * @swagger
 * /api/business/{businessId}/price-guard/settings:
 *   patch:
 *     summary: Update Price Guard target margin
 *     description: Updates the business-wide target gross profit margin. Only Owner and Manager roles can perform this operation.
 *     tags: [Price Guard]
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
 *               - targetMargin
 *             properties:
 *               targetMargin:
 *                 type: integer
 *                 minimum: 1
 *                 maximum: 60
 *                 example: 20
 *                 description: Target gross margin percentage.
 *     responses:
 *       200:
 *         description: Target margin updated successfully.
 *       400:
 *         description: Invalid target margin.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: Insufficient permission.
 *       404:
 *         description: Business settings not found.
 */

router.patch(
    "/settings",
    requireBusinessMembership,
    requireFeature("priceGuardEnabled", "Price Guard"),
    requirePermission("price-guard.settings.update"),
    updatePriceGuardSettingsController,
);

// ==========================================
// RECORD SUPPLIER COST CHANGE
// ==========================================




/**
 * @swagger
 * /api/business/{businessId}/price-guard/products/{productId}/cost:
 *   post:
 *     summary: Record a supplier cost change
 *     description: Records a new product cost and creates an immutable cost history entry. Does not automatically change the selling price.
 *     tags: [Price Guard]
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
 *         name: productId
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
 *               - cost
 *             properties:
 *               cost:
 *                 type: number
 *                 exclusiveMinimum: 0
 *                 example: 1250.50
 *                 description: New supplier cost in naira.
 *               supplierName:
 *                 type: string
 *                 maxLength: 60
 *                 example: ABC Distributors
 *     responses:
 *       201:
 *         description: Supplier cost recorded successfully.
 *       400:
 *         description: Invalid cost or supplier details.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: Insufficient permission.
 *       404:
 *         description: Product not found.
 *       409:
 *         description: Cost has not changed or a concurrent update occurred.
 */

router.post(
    "/products/:productId/cost",
    requireBusinessMembership,
    requireFeature("priceGuardEnabled", "Price Guard"),
    requirePermission("price-guard.cost.update"),
    recordSupplierCostController,
);

// ==========================================
// GET PRODUCT SUPPLIER COST HISTORY
// ==========================================





/**
 * @swagger
 * /api/business/{businessId}/price-guard/products/{productId}/cost-history:
 *   get:
 *     summary: Get product supplier cost history
 *     description: Retrieves the immutable history of supplier cost changes, including previous cost, new cost, supplier name, recording user and timestamp.
 *     tags: [Price Guard]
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
 *         name: productId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Supplier cost history retrieved successfully.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: Business membership or permission denied.
 *       404:
 *         description: Product not found.
 */

router.get(
    "/products/:productId/cost-history",
    requireBusinessMembership,
    requireFeature("priceGuardEnabled", "Price Guard"),
    requirePermission("price-guard.read"),
    getProductCostHistoryController,
);

// ==========================================
// UPDATE PRODUCT SELLING PRICE
// ==========================================



/**
 * @swagger
 * /api/business/{businessId}/price-guard/products/{productId}/price:
 *   patch:
 *     summary: Update product selling price
 *     description: Updates a product's selling price. The supplied price must be positive, but it does not have to meet the target margin.
 *     tags: [Price Guard]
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
 *         name: productId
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
 *               - sellingPrice
 *             properties:
 *               sellingPrice:
 *                 type: number
 *                 exclusiveMinimum: 0
 *                 example: 1800
 *                 description: New selling price in naira.
 *     responses:
 *       200:
 *         description: Selling price updated successfully.
 *       400:
 *         description: Invalid selling price.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: Insufficient permission.
 *       404:
 *         description: Product or business settings not found.
 *       409:
 *         description: Concurrent selling price update conflict.
 */

router.patch(
    "/products/:productId/price",
    requireBusinessMembership,
    requireFeature("priceGuardEnabled", "Price Guard"),
    requirePermission("price-guard.prices.update"),
    updateProductSellingPriceController,
);

// ==========================================
// APPLY ALL PRICE SUGGESTIONS
// ==========================================



/**
 * @swagger
 * /api/business/{businessId}/price-guard/prices/apply-suggestions:
 *   post:
 *     summary: Apply all price suggestions
 *     description: Automatically updates every active product with a recorded cost whose current gross margin is below the business target margin. Archived products are excluded. Each changed product receives an audit log entry.
 *     tags: [Price Guard]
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
 *         description: Price suggestions applied successfully.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: Insufficient permission.
 *       404:
 *         description: Business settings not found.
 *       409:
 *         description: A concurrent price update prevented the bulk operation.
 */

router.post(
    "/prices/apply-suggestions",
    requireBusinessMembership,
    requireFeature("priceGuardEnabled", "Price Guard"),
    requirePermission("price-guard.prices.update"),
    applyAllPriceSuggestionsController,
);

export default router;

