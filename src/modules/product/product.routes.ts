
import { Router } from "express";

import { requireAuth } from "../../middleware/auth.middleware.js";
import { requireBusinessMembership } from "../../middleware/business.middleware.js";
import { requirePermission } from "../../middleware/permission.middleware.js";

import {
    adjustProductStockController,
    createProductController,
    getProductsController,
    getProductByIdController,
    getProductStockHistoryController,
    updateProductController,
    archiveProductController,
    unarchiveProductController,
    getLatestStockAdditionController
} from "./product.controller.js";

const router = Router({ mergeParams: true });

// All product routes require authentication
router.use(requireAuth);



/**
 * @swagger
 * /api/business/{businessId}/products:
 *   get:
 *     summary: Get all products
 *     description: Retrieves products belonging to the specified business. Supports search, category filtering, status filtering, and pagination.
 *     tags: [Product]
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
 *         description: Search by product name or SKU
 *       - in: query
 *         name: categoryId
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [ACTIVE, ARCHIVED]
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
 *         description: Products retrieved successfully
 *       400:
 *         description: Invalid query parameters
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access denied or insufficient permission
 */

router.get(
    "/",
    requireBusinessMembership,
    requirePermission("products.read"),
    getProductsController,
);



/**
 * @swagger
 * /api/business/{businessId}/products/{productId}/stock-history:
 *   get:
 *     summary: Get product stock movement history
 *     description: Retrieves stock movement history for a product belonging to the specified business.
 *     tags: [Product]
 *     security:
 *       - bearerAuth: []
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
 *         description: Product stock history retrieved successfully
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Insufficient permissions
 *       404:
 *         description: Product not found
 */
router.get(
    "/:productId/stock-history",
    requireBusinessMembership,
    requirePermission("inventory.read"),
    getProductStockHistoryController,
);

/**
 * @swagger
 * /api/business/{businessId}/products/stock-movements/latest:
 *   get:
 *     summary: Get the latest stock addition
 *     description: Retrieves the most recent stock addition and the user who recorded it for the specified business.
 *     tags: [Product]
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
 *         description: Latest stock addition retrieved successfully, or null if none exists
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Insufficient permissions
 */
router.get(
    "/stock-movements/latest",
    requireBusinessMembership,
    requirePermission("inventory.read"),
    getLatestStockAdditionController,
);

/**
 * @swagger
 * /api/business/{businessId}/products/{productId}:
 *   get:
 *     summary: Get a single product
 *     description: Retrieve a product by ID within the authenticated business.
 *     tags: [Product]
 *     security:
 *       - bearerAuth: []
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
 *         description: Product retrieved successfully
 *       400:
 *         description: Invalid product ID
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Insufficient permissions
 *       404:
 *         description: Product not found
 */
router.get(
    "/:productId",
    requireBusinessMembership,
    requirePermission("products.read"),
    getProductByIdController,
);

/**
 * @swagger
 * /api/business/{businessId}/products/{productId}/stock:
 *   patch:
 *     summary: Adjust product stock
 *     description: Adds, removes, or sets stock for a product belonging to the specified business.
 *     tags: [Product]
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
 *             required: [operation, quantity]
 *             properties:
 *               operation:
 *                 type: string
 *                 enum: [ADD, REMOVE, SET]
 *               quantity:
 *                 type: integer
 *                 minimum: 0
 *     responses:
 *       200:
 *         description: Product stock adjusted successfully
 *       400:
 *         description: Invalid stock adjustment
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access denied or insufficient permission
 *       404:
 *         description: Product not found
 *       409:
 *         description: Insufficient stock to complete the adjustment
 */
router.patch(
    "/:productId/stock",
    requireBusinessMembership,
    requirePermission("inventory.adjust"),
    adjustProductStockController,
);

/**
 * @swagger
 * /api/business/{businessId}/products:
 *   post:
 *     summary: Create product
 *     description: Creates a new product for the specified business. Requires authentication, active business membership, and products.create permission.
 *     tags: [Product]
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
 *               - categoryId
 *               - sellingPrice
 *               - openingStock
 *             properties:
 *               name:
 *                 type: string
 *                 example: Coca-Cola 50cl
 *               sku:
 *                 type: string
 *                 example: COKE-50CL
 *               categoryId:
 *                 type: string
 *                 format: uuid
 *               sellingPrice:
 *                 type: number
 *                 example: 500
 *               costPrice:
 *                 type: number
 *                 example: 400
 *               openingStock:
 *                 type: integer
 *                 example: 50
 *               lowStockLevel:
 *                 type: integer
 *                 example: 10
 *     responses:
 *       201:
 *         description: Product created successfully
 *       400:
 *         description: Invalid product information
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access denied or insufficient permission
 */
router.post(
    "/",
    requireBusinessMembership,
    requirePermission("products.create"),
    createProductController,
);





/**
 * @swagger
 * /api/business/{businessId}/products/{productId}:
 *   patch:
 *     summary: Update product details
 *     description: Updates non-price product details without changing selling price, cost price, or stock quantity. Use the Price Guard endpoints to update selling prices and record supplier cost changes.
 *     tags: [Product]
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
 *             properties:
 *               name:
 *                 type: string
 *               sku:
 *                 type: string
 *               categoryId:
 *                 type: string
 *                 format: uuid
 *               lowStockLevel:
 *                 type: integer
 *     responses:
 *       200:
 *         description: Product updated successfully
 *       400:
 *         description: Validation failed
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Insufficient permissions
 *       404:
 *         description: Product not found
 */

router.patch(
    "/:productId",
    requireBusinessMembership,
    requirePermission("products.update"),
    updateProductController,
);


/**
 * @swagger
 * /api/business/{businessId}/products/{productId}/archive:
 *   patch:
 *     summary: Archive a product
 *     description: Archives an active product without permanently deleting its record or stock information.
 *     tags: [Product]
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
 *         description: Product archived successfully
 *       400:
 *         description: Invalid product ID
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Insufficient permissions
 *       404:
 *         description: Product not found
 *       500:
 *         description: Product is already archived or another server error occurred
 */
router.patch(
    "/:productId/archive",
    requireBusinessMembership,
    requirePermission("products.delete"),
    archiveProductController,
);




/**
 * @swagger
 * /api/business/{businessId}/products/{productId}/unarchive:
 *   patch:
 *     summary: Unarchive a product
 *     description: Restores an archived product to active status without changing its existing stock or product information
 *     tags: [Product]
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
 *         description: Product archived successfully
 *       400:
 *         description: Invalid product ID
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Insufficient permissions
 *       404:
 *         description: Product not found
 *       500:
 *         description: Product is already archived or another server error occurred
 */
router.patch(
    "/:productId/unarchive",
    requireBusinessMembership,
    requirePermission("products.update"),
    unarchiveProductController,
);

export default router;
