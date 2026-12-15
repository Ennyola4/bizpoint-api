
import { Router } from "express";

import { requireAuth } from "../../middleware/auth.middleware.js";
import { requireBusinessMembership } from "../../middleware/business.middleware.js";
import { requirePermission } from "../../middleware/permission.middleware.js";

import {
    getEmployeesController,
    getEmployeeRolesController,
    createEmployeeInvitationController,
    getEmployeeInvitationPreviewController,
    acceptEmployeeInvitationController,
    acceptExistingEmployeeInvitationController,
    updateEmployeeStatusController
} from "./employees.controller.js";

const router = Router({ mergeParams: true });

/**
 * @swagger
 * /api/business/{businessId}/employees:
 *   get:
 *     summary: Get all business employees
 *     tags: [Employees]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Employees retrieved successfully
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access or permission denied
 */
router.get(
    "/",
    requireAuth,
    requireBusinessMembership,
    requirePermission("users.manage"),
    getEmployeesController,
);

/**
 * @swagger
 * /api/business/{businessId}/employees/roles:
 *   get:
 *     summary: Get roles that can be assigned to employees
 *     tags: [Employees]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Employee roles retrieved successfully
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access or permission denied
 */
router.get(
    "/roles",
    requireAuth,
    requireBusinessMembership,
    requirePermission("users.manage"),
    getEmployeeRolesController,
);



/**
 * @swagger
 * /api/business/{businessId}/employees/{membershipId}/status:
 *   patch:
 *     summary: Update an employee's membership status
 *     tags: [Employees]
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
 *         name: membershipId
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
 *               - status
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [ACTIVE, SUSPENDED, REMOVED]
 *                 example: SUSPENDED
 *     responses:
 *       200:
 *         description: Employee status updated successfully
 *       400:
 *         description: Invalid employee status
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access denied, insufficient permission, owner protection or self-action blocked
 *       404:
 *         description: Employee membership not found in this business
 *       409:
 *         description: Invalid status transition
 */
router.patch(
    "/:membershipId/status",
    requireAuth,
    requireBusinessMembership,
    requirePermission("users.manage"),
    updateEmployeeStatusController,
);


/**
 * @swagger
 * /api/business/{businessId}/employees/invitations:
 *   post:
 *     summary: Invite an employee to a business
 *     tags: [Employees]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - roleId
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *                 example: employee@example.com
 *               roleId:
 *                 type: string
 *                 format: uuid
 *     responses:
 *       201:
 *         description: Employee invitation sent successfully
 *       400:
 *         description: Invalid invitation information or Owner role assignment
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Business access or permission denied
 *       404:
 *         description: Selected role not found
 *       409:
 *         description: Employee membership conflict
 */
router.post(
    "/invitations",
    requireAuth,
    requireBusinessMembership,
    requirePermission("users.manage"),
    createEmployeeInvitationController,
);

/**
 * @swagger
 * /api/business/{businessId}/employees/invitations/preview:
 *   get:
 *     summary: Preview an employee invitation
 *     tags: [Employees]
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: token
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Invitation details retrieved successfully
 *       400:
 *         description: Invalid, expired, revoked or already accepted invitation
 */
router.get(
    "/invitations/preview",
    getEmployeeInvitationPreviewController,
);

/**
 * @swagger
 * /api/business/{businessId}/employees/invitations/accept:
 *   post:
 *     summary: Accept an invitation and create a new employee account
 *     tags: [Employees]
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - token
 *               - fullName
 *               - password
 *               - confirmPassword
 *             properties:
 *               token:
 *                 type: string
 *               fullName:
 *                 type: string
 *                 example: John Doe
 *               password:
 *                 type: string
 *                 format: password
 *               confirmPassword:
 *                 type: string
 *                 format: password
 *     responses:
 *       201:
 *         description: Invitation accepted and employee account created
 *       400:
 *         description: Invalid invitation or registration information
 *       403:
 *         description: Invitation email mismatch or account suspended
 *       409:
 *         description: Account or membership conflict
 */
router.post(
    "/invitations/accept",
    acceptEmployeeInvitationController,
);

/**
 * @swagger
 * /api/business/{businessId}/employees/invitations/accept-existing:
 *   post:
 *     summary: Accept an invitation using an existing employee account
 *     tags: [Employees]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - token
 *             properties:
 *               token:
 *                 type: string
 *     responses:
 *       200:
 *         description: Invitation accepted successfully
 *       400:
 *         description: Invalid invitation
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Invitation email mismatch or account suspended
 *       409:
 *         description: Membership conflict
 */
router.post(
    "/invitations/accept-existing",
    requireAuth,
    acceptExistingEmployeeInvitationController,
);

export default router;
