import { Router } from "express";

import { requireAuth } from "../../middleware/auth.middleware.js";
import { requireBusinessMembership } from "../../middleware/business.middleware.js";

import { getDashboardController } from "./dashboard.controller.js";

const router = Router({ mergeParams: true });

router.use(requireAuth);

// ==========================================
// DASHBOARD
// ==========================================

/**
 * @swagger
 * /api/business/{businessId}/dashboard:
 *   get:
 *     summary: Get business dashboard
 *     description: Retrieves dashboard KPIs and the rolling 12-day sales chart. Includes sales revenue, gross profit, operating expenses and current outstanding customer credit. All active business roles can access this endpoint; reports.read permission is not required.
 *     tags: [Dashboard]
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
 *         name: period
 *         required: false
 *         schema:
 *           type: integer
 *           enum: [1, 7, 30]
 *           default: 1
 *         description: 1 for today, 7 for the last 7 calendar days including today, or 30 for the current calendar month.
 *     responses:
 *       200:
 *         description: Dashboard data retrieved successfully
 *       400:
 *         description: Invalid dashboard query parameters
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Active business membership required
 *       404:
 *         description: Business not found
 */
router.get(
    "/",
    requireBusinessMembership,
    getDashboardController,
);

export default router;
