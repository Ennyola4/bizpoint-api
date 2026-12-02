
import { Router } from "express";

import { requireAuth } from "../../middleware/auth.middleware.js";
import { requireBusinessMembership } from "../../middleware/business.middleware.js";
import { requirePermission } from "../../middleware/permission.middleware.js";

import {
  createCategoryController,
  getCategoriesController,
  getCategoryByIdController,
  updateCategoryController,
  deactivateCategoryController,
} from "./category.controller.js";

const router = Router({ mergeParams: true });

// All category routes require authentication
router.use(requireAuth);

/**
 * @swagger
 * /api/business/{businessId}/categories:
 *   post:
 *     summary: Create category
 *     description: Creates a new category for the specified business. Requires authentication, active business membership, and products.create permission.
 *     tags: [Category]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Unique ID of the business
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *             properties:
 *               name:
 *                 type: string
 *                 minLength: 2
 *                 maxLength: 100
 *                 example: Beverages
 *               description:
 *                 type: string
 *                 maxLength: 500
 *                 example: Drinks and beverages
 *     responses:
 *       201:
 *         description: Category created successfully
 *       400:
 *         description: Invalid category information
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access denied or insufficient permission
 */
router.post(
  "/",
  requireBusinessMembership,
  requirePermission("products.create"),
  createCategoryController,
);

/**
 * @swagger
 * /api/business/{businessId}/categories:
 *   get:
 *     summary: Retrieve all categories
 *     description: Retrieves all categories belonging to the specified business, including product counts. Requires authentication, active business membership, and products.read permission.
 *     tags: [Category]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Unique ID of the business
 *     responses:
 *       200:
 *         description: Categories retrieved successfully
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access denied or insufficient permission
 */
router.get(
  "/",
  requireBusinessMembership,
  requirePermission("products.read"),
  getCategoriesController,
);


// Get one category
/**
 * @swagger
 * /api/business/{businessId}/categories/{categoryId}:
 *   get:
 *     summary: Retrieve one category
 *     description: Retrieves a specific category belonging to the specified business. Requires authentication, active business membership, and products.read permission.
 *     tags: [Category]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Unique ID of the business
 *       - in: path
 *         name: categoryId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Unique ID of the category
 *     responses:
 *       200:
 *         description: Category retrieved successfully
 *       400:
 *         description: Invalid category ID
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access denied or insufficient permission
 *       404:
 *         description: Category not found
 */
router.get(
  "/:categoryId",
  requireBusinessMembership,
  requirePermission("products.read"),
  getCategoryByIdController,
);


// Update category

/**
 * @swagger
 * /api/business/{businessId}/categories/{categoryId}:
 *   patch:
 *     summary: Update category
 *     description: Updates the name, description, or active status of a category belonging to the specified business. Requires authentication, active business membership, and products.update permission.
 *     tags: [Category]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Unique ID of the business
 *       - in: path
 *         name: categoryId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Unique ID of the category
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             minProperties: 1
 *             properties:
 *               name:
 *                 type: string
 *                 minLength: 2
 *                 maxLength: 100
 *                 example: Beverages
 *               description:
 *                 type: string
 *                 nullable: true
 *                 maxLength: 500
 *                 example: Drinks, juices and water
 *               isActive:
 *                 type: boolean
 *                 example: true
 *     responses:
 *       200:
 *         description: Category updated successfully
 *       400:
 *         description: Invalid category information or category ID
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access denied or insufficient permission
 *       404:
 *         description: Category not found
 */
router.patch(
  "/:categoryId",
  requireBusinessMembership,
  requirePermission("products.update"),
  updateCategoryController,
);


// Deactivate category

/**
 * @swagger
 * /api/business/{businessId}/categories/{categoryId}:
 *   delete:
 *     summary: Deactivate category
 *     description: Soft-deletes a category by setting its isActive status to false. The category remains in the database. Requires authentication, active business membership, and products.delete permission.
 *     tags: [Category]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Unique ID of the business
 *       - in: path
 *         name: categoryId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Unique ID of the category
 *     responses:
 *       200:
 *         description: Category deactivated successfully
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access denied or insufficient permission
 *       404:
 *         description: Category not found
 */
router.delete(
  "/:categoryId",
  requireBusinessMembership,
  requirePermission("products.delete"),
  deactivateCategoryController,
);


export default router;
