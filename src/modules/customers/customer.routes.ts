
import { Router } from "express";

import { requireAuth } from "../../middleware/auth.middleware.js";
import { requireBusinessMembership } from "../../middleware/business.middleware.js";
import { requirePermission } from "../../middleware/permission.middleware.js";

import {
  createCustomerController,
  getCustomersController,
  getCustomerByIdController,
  updateCustomerController,
  deactivateCustomerController,
  reactivateCustomerController,
  updateCustomerCreditLimitController,
} from "./customer.controller.js";

const router = Router({ mergeParams: true });

// All customer routes require authentication
router.use(requireAuth);

/**
 * @swagger
 * /api/business/{businessId}/customers:
 *   post:
 *     summary: Register customer
 *     description: Registers a customer under the specified business. Phone number must be a valid Nigerian number and unique within the business. Requires customers.create permission.
 *     tags: [Customers]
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
 *               - phone
 *             properties:
 *               name:
 *                 type: string
 *                 minLength: 2
 *                 maxLength: 100
 *                 example: John Adewale
 *               phone:
 *                 type: string
 *                 example: "08012345678"
 *               email:
 *                 type: string
 *                 format: email
 *                 example: john@example.com
 *               address:
 *                 type: string
 *                 maxLength: 250
 *                 example: Ikeja, Lagos
 *     responses:
 *       201:
 *         description: Customer created successfully
 *       400:
 *         description: Invalid customer information
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access denied or insufficient permission
 */

/**
 * @swagger
 * /api/business/{businessId}/customers:
 *   get:
 *     summary: Retrieve all customers
 *     description: Retrieves all customers belonging to the specified business. Requires customers.read permission.
 *     tags: [Customers]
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
 *         description: Customers retrieved successfully
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access denied or insufficient permission
 */

router.post(
  "/",
  requireBusinessMembership,
  requirePermission("customers.create"),
  createCustomerController,
);

router.get(
  "/",
  requireBusinessMembership,
  requirePermission("customers.read"),
  getCustomersController,
);

/**
 * @swagger
 * /api/business/{businessId}/customers/{customerId}:
 *   get:
 *     summary: Retrieve one customer
 *     description: Retrieves a specific customer belonging to the specified business. Requires customers.read permission.
 *     tags: [Customers]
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
 *         name: customerId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Customer retrieved successfully
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access denied or insufficient permission
 *       404:
 *         description: Customer not found
 *
 *   patch:
 *     summary: Update customer details
 *     description: Updates customer name, phone, email, or address. Financial fields cannot be changed through this endpoint. Requires customers.update permission.
 *     tags: [Customers]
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
 *         name: customerId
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
 *             minProperties: 1
 *             properties:
 *               name:
 *                 type: string
 *                 minLength: 2
 *                 maxLength: 100
 *               phone:
 *                 type: string
 *                 example: "08012345678"
 *               email:
 *                 type: string
 *                 format: email
 *                 nullable: true
 *               address:
 *                 type: string
 *                 maxLength: 250
 *                 nullable: true
 *     responses:
 *       200:
 *         description: Customer updated successfully
 *       400:
 *         description: Invalid customer information
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access denied or insufficient permission
 *       404:
 *         description: Customer not found
 *
 *   delete:
 *     summary: Deactivate customer
 *     description: Soft-deactivates a customer without deleting their records or financial history. Requires customers.deactivate permission.
 *     tags: [Customers]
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
 *         name: customerId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Customer deactivated successfully
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access denied or insufficient permission
 *       404:
 *         description: Customer not found or already inactive
 */

router.get(
  "/:customerId",
  requireBusinessMembership,
  requirePermission("customers.read"),
  getCustomerByIdController,
);

router.patch(
  "/:customerId",
  requireBusinessMembership,
  requirePermission("customers.update"),
  updateCustomerController,
);


/**
 * @swagger
 * /api/business/{businessId}/customers/{customerId}/credit-limit:
 *   patch:
 *     summary: Update customer credit limit
 *     description: Updates a customer's credit limit. The new limit cannot be lower than their outstanding debt. Requires customers.credit-limit.update permission.
 *     tags: [Customers]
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
 *         name: customerId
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
 *               - creditLimit
 *             properties:
 *               creditLimit:
 *                 type: number
 *                 minimum: 0
 *                 maximum: 100000000
 *                 example: 50000
 *                 description: Credit limit in Nigerian naira.
 *     responses:
 *       200:
 *         description: Customer credit limit updated successfully
 *       400:
 *         description: Invalid credit limit
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access denied or insufficient permission
 *       404:
 *         description: Customer not found
 *       409:
 *         description: Credit limit cannot be lower than outstanding debt
 */

router.patch(
  "/:customerId/credit-limit",
  requireBusinessMembership,
  requirePermission("customers.credit-limit.update"),
  updateCustomerCreditLimitController,
);

router.delete(
  "/:customerId",
  requireBusinessMembership,
  requirePermission("customers.deactivate"),
  deactivateCustomerController,
);

/**
 * @swagger
 * /api/business/{businessId}/customers/{customerId}/reactivate:
 *   patch:
 *     summary: Reactivate customer
 *     description: Reactivates a previously deactivated customer. Requires customers.reactivate permission.
 *     tags: [Customers]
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
 *         name: customerId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Customer reactivated successfully
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access denied or insufficient permission
 *       404:
 *         description: Customer not found or already active
 */

router.patch(
  "/:customerId/reactivate",
  requireBusinessMembership,
  requirePermission("customers.reactivate"),
  reactivateCustomerController,
);

export default router;
