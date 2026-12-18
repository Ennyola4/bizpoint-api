
import { Router } from "express";

import { requireAuth } from "../../middleware/auth.middleware.js";
import { requireBusinessMembership } from "../../middleware/business.middleware.js";
import { requireFeature } from "../../middleware/feature.middleware.js";
import { requirePermission } from "../../middleware/permission.middleware.js";

import {
    getSalesSummaryController,
    getProfitAndLossController,
    getStockValuationController,
    getDebtorsAgeingController,
    getExpenseReportController,
    getSalesByStaffController,
    getSalesByCategoryController,
} from "./reports.controller.js";

import {
    exportSalesSummaryController,
    exportProfitAndLossController,
    exportStockValuationController,
    exportDebtorsAgeingController,
    exportExpenseReportController,
    exportSalesByStaffController,
    exportSalesByCategoryController,
} from "./reports-export.controller.js";

const router = Router({ mergeParams: true });

router.use(requireAuth);

// ==========================================
// SALES SUMMARY
// ==========================================

/**
 * @swagger
 * /api/business/{businessId}/reports/sales-summary:
 *   get:
 *     summary: Get sales summary report
 *     description: Retrieves completed sales totals, average sale value, outstanding credit, payment collections and daily sales for a selected date range. Requires reports.read permission.
 *     tags: [Reports]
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
 *         name: startDate
 *         required: false
 *         schema:
 *           type: string
 *           format: date-time
 *         description: Inclusive start date. Defaults to the beginning of the current calendar month in the business timezone.
 *       - in: query
 *         name: endDate
 *         required: false
 *         schema:
 *           type: string
 *           format: date-time
 *         description: Inclusive end date. Defaults to the current time.
 *     responses:
 *       200:
 *         description: Sales summary retrieved successfully
 *       400:
 *         description: Invalid report date filters
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Insufficient permissions
 *       404:
 *         description: Business not found
 */
router.get(
    "/sales-summary",
    requireBusinessMembership,
    requirePermission("reports.read"),
    getSalesSummaryController,
);

// ==========================================
// PROFIT AND LOSS
// ==========================================

/**
 * @swagger
 * /api/business/{businessId}/reports/profit-and-loss:
 *   get:
 *     summary: Get profit and loss report
 *     description: Retrieves sales revenue, historical cost of goods sold, gross profit, other income, operating expenses and estimated net profit for a selected date range. Missing historical item costs are flagged in dataQuality. Requires reports.read permission.
 *     tags: [Reports]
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
 *         name: startDate
 *         required: false
 *         schema:
 *           type: string
 *           format: date-time
 *         description: Inclusive start date. Defaults to the beginning of the current calendar month in the business timezone.
 *       - in: query
 *         name: endDate
 *         required: false
 *         schema:
 *           type: string
 *           format: date-time
 *         description: Inclusive end date. Defaults to the current time.
 *     responses:
 *       200:
 *         description: Profit and loss report retrieved successfully
 *       400:
 *         description: Invalid report date filters
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Insufficient permissions
 *       404:
 *         description: Business not found
 */
router.get(
    "/profit-and-loss",
    requireBusinessMembership,
    requirePermission("reports.read"),
    getProfitAndLossController,
);



/**
 * @swagger
 * /api/business/{businessId}/reports/stock-valuation:
 *   get:
 *     summary: Get stock valuation report
 *     description: Returns the current stock valuation for all products with positive on-hand stock, including active and archived products.
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Stock valuation report retrieved successfully
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Insufficient permissions
 *       404:
 *         description: Business not found
 */
router.get(
    "/stock-valuation",
    requireBusinessMembership,
    requirePermission("reports.read"),
    getStockValuationController,
);

/**
 * @swagger
 * /api/business/{businessId}/reports/debtors-ageing:
 *   get:
 *     summary: Get debtors ageing report
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Debtors ageing report retrieved successfully
 */
router.get(
    "/debtors-ageing",
    requireBusinessMembership,
    requirePermission("reports.read"),
    getDebtorsAgeingController,
);




/**
 * @swagger
 * /api/business/{businessId}/reports/expense-report:
 *   get:
 *     summary: Get expense report
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: startDate
 *         required: false
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: endDate
 *         required: false
 *         schema:
 *           type: string
 *           format: date-time
 *     responses:
 *       200:
 *         description: Expense report retrieved successfully
 *       400:
 *         description: Invalid report date filters
 */
router.get(
    "/expense-report",
    requireBusinessMembership,
    requirePermission("reports.read"),
    getExpenseReportController,
);


/**
 * @swagger
 * /api/business/{businessId}/reports/sales-by-staff:
 *   get:
 *     summary: Get sales by staff report
 *     tags: [Reports]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: businessId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: startDate
 *         required: false
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: endDate
 *         required: false
 *         schema:
 *           type: string
 *           format: date-time
 *     responses:
 *       200:
 *         description: Sales by staff report retrieved successfully
 *       400:
 *         description: Invalid report date filters
 */
router.get(
    "/sales-by-staff",
    requireBusinessMembership,
    requireFeature("advancedReportsEnabled", "Advanced reports"),
    requirePermission("reports.read"),
    getSalesByStaffController,
);

/**
 * @swagger
 * /api/business/{businessId}/reports/sales-by-category:
 *   get:
 *     summary: Get sales by category report
 *     description: Returns completed sales grouped by the current product category, including allocated revenue, historical cost of goods sold, gross profit, margin, units sold and data quality information. Discounts and tax are allocated proportionally across sale items. Requires reports.read permission.
 *     tags: [Reports]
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
 *         name: startDate
 *         required: false
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: endDate
 *         required: false
 *         schema:
 *           type: string
 *           format: date-time
 *     responses:
 *       200:
 *         description: Sales by category report retrieved successfully
 *       400:
 *         description: Invalid report date filters
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Insufficient permissions
 *       404:
 *         description: Business not found
 */
router.get(
    "/sales-by-category",
    requireBusinessMembership,
    requireFeature("advancedReportsEnabled", "Advanced reports"),
    requirePermission("reports.read"),
    getSalesByCategoryController,
);




// ==========================================
// CSV REPORT EXPORTS
// ==========================================

/**
 * @swagger
 * /api/business/{businessId}/reports/sales-summary/export:
 *   get:
 *     summary: Export sales summary as CSV
 *     tags: [Reports]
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
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date-time
 *     responses:
 *       200:
 *         description: CSV file download
 *       403:
 *         description: Insufficient permissions
 */
router.get(
    "/sales-summary/export",
    requireBusinessMembership,
    requireFeature("reportExportEnabled", "Report exports"),
    requirePermission("reports.export"),
    exportSalesSummaryController,
);

/**
 * @swagger
 * /api/business/{businessId}/reports/profit-and-loss/export:
 *   get:
 *     summary: Export profit and loss as CSV
 *     tags: [Reports]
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
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date-time
 *     responses:
 *       200:
 *         description: CSV file download
 *       403:
 *         description: Insufficient permissions
 */
router.get(
    "/profit-and-loss/export",
    requireBusinessMembership,
    requireFeature("reportExportEnabled", "Report exports"),
    requirePermission("reports.export"),
    exportProfitAndLossController,
);

/**
 * @swagger
 * /api/business/{businessId}/reports/stock-valuation/export:
 *   get:
 *     summary: Export stock valuation as CSV
 *     tags: [Reports]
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
 *         description: CSV file download
 *       403:
 *         description: Insufficient permissions
 */
router.get(
    "/stock-valuation/export",
    requireBusinessMembership,
    requireFeature("reportExportEnabled", "Report exports"),
    requirePermission("reports.export"),
    exportStockValuationController,
);

/**
 * @swagger
 * /api/business/{businessId}/reports/debtors-ageing/export:
 *   get:
 *     summary: Export debtors ageing as CSV
 *     tags: [Reports]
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
 *         description: CSV file download
 *       403:
 *         description: Insufficient permissions
 */
router.get(
    "/debtors-ageing/export",
    requireBusinessMembership,
    requireFeature("reportExportEnabled", "Report exports"),
    requirePermission("reports.export"),
    exportDebtorsAgeingController,
);

/**
 * @swagger
 * /api/business/{businessId}/reports/expense-report/export:
 *   get:
 *     summary: Export expense report as CSV
 *     tags: [Reports]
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
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date-time
 *     responses:
 *       200:
 *         description: CSV file download
 *       403:
 *         description: Insufficient permissions
 */
router.get(
    "/expense-report/export",
    requireBusinessMembership,
    requireFeature("reportExportEnabled", "Report exports"),
    requirePermission("reports.export"),
    exportExpenseReportController,
);

/**
 * @swagger
 * /api/business/{businessId}/reports/sales-by-staff/export:
 *   get:
 *     summary: Export sales by staff as CSV
 *     tags: [Reports]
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
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date-time
 *     responses:
 *       200:
 *         description: CSV file download
 *       403:
 *         description: Insufficient permissions
 */
router.get(
    "/sales-by-staff/export",
    requireBusinessMembership,
    requireFeature("reportExportEnabled", "Report exports"),
    requireFeature("advancedReportsEnabled", "Advanced reports"),
    requirePermission("reports.export"),
    exportSalesByStaffController,
);

/**
 * @swagger
 * /api/business/{businessId}/reports/sales-by-category/export:
 *   get:
 *     summary: Export sales by category as CSV
 *     tags: [Reports]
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
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date-time
 *     responses:
 *       200:
 *         description: CSV file download
 *       403:
 *         description: Insufficient permissions
 */
router.get(
    "/sales-by-category/export",
    requireBusinessMembership,
    requireFeature("reportExportEnabled", "Report exports"),
    requireFeature("advancedReportsEnabled", "Advanced reports"),
    requirePermission("reports.export"),
    exportSalesByCategoryController,
);

export default router;

