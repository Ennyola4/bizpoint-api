
import type { Request, Response, NextFunction } from "express";

import { reportDateQuerySchema } from "./reports.validator.js";
import {
    getSalesSummary,
    getProfitAndLoss,
    getStockValuation,
    getDebtorsAgeing,
    getExpenseReport,
    getSalesByStaff,
    getSalesByCategory,
} from "./reports.service.js";
import {
    createCsv,
    type CsvValue,
} from "./reports-csv.utils.js";

type CsvRow = CsvValue[];

function sendCsv(
    res: Response,
    filename: string,
    headers: string[],
    rows: CsvRow[],
) {
    const csv = createCsv(headers, rows);

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
        "Content-Disposition",
        `attachment; filename="${filename}"`,
    );
    res.setHeader("Cache-Control", "no-store");

    return res.status(200).send(csv);
}

function validateDateQuery(
    req: Request,
    res: Response,
) {
    const parsed = reportDateQuerySchema.safeParse(req.query);

    if (!parsed.success) {
        res.status(400).json({
            success: false,
            message: "Invalid report date filters",
            errors: parsed.error.flatten(),
        });

        return null;
    }

    return parsed.data;
}

// ==========================================
// SALES SUMMARY CSV
// ==========================================

export async function exportSalesSummaryController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const query = validateDateQuery(req, res);
        if (!query) return;

        const report = await getSalesSummary(
            req.businessContext!.businessId,
            query,
        );

        const headers = [
            "Section",
            "Metric",
            "Value",
            "Date",
            "Sales Count",
            "Payment Method",
            "Sale Payments",
            "Debt Repayments",
            "Total Collected",
            "Timezone",
        ];

        const rows: CsvRow[] = [
            ["SUMMARY", "Total Sales", report.summary.totalSales],
            ["SUMMARY", "Completed Sales", report.summary.completedSales],
            ["SUMMARY", "Average Sale Value", report.summary.averageSaleValue],
            ["SUMMARY", "Outstanding Credit", report.summary.outstandingCredit],
            ["COLLECTIONS", "Immediate Sale Payments", report.collections.immediateSalePayments],
            ["COLLECTIONS", "Debt Repayments", report.collections.debtRepayments],
            ["COLLECTIONS", "Total Collected", report.collections.totalCollected],
        ];

        for (const entry of report.dailySales) {
            rows.push([
                "DAILY_SALES",
                null,
                null,
                entry.date,
                entry.salesCount,
                null,
                null,
                null,
                entry.totalSales,
            ]);
        }

        for (const entry of report.collections.byPaymentMethod) {
            rows.push([
                "PAYMENT_METHOD",
                null,
                null,
                null,
                null,
                entry.paymentMethod,
                entry.salePayments,
                entry.debtRepayments,
                entry.totalCollected,
            ]);
        }

        rows.push([
            "PERIOD",
            "Start Date",
            report.period.startDate,
            null, null, null, null, null, null,
            report.period.timezone,
        ]);

        rows.push([
            "PERIOD",
            "End Date",
            report.period.endDate,
            null, null, null, null, null, null,
            report.period.timezone,
        ]);

        return sendCsv(
            res,
            "sales-summary.csv",
            headers,
            rows,
        );
    } catch (error) {
        return next(error);
    }
}

// ==========================================
// PROFIT AND LOSS CSV
// ==========================================

export async function exportProfitAndLossController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const query = validateDateQuery(req, res);
        if (!query) return;

        const report = await getProfitAndLoss(
            req.businessContext!.businessId,
            query,
        );

        const headers = [
            "Section",
            "Metric",
            "Value",
            "Start Date",
            "End Date",
            "Timezone",
        ];

        const rows: CsvRow[] = [
            ["SUMMARY", "Sales Revenue", report.summary.salesRevenue],
            ["SUMMARY", "Cost of Goods Sold", report.summary.costOfGoodsSold],
            ["SUMMARY", "Gross Profit", report.summary.grossProfit],
            ["SUMMARY", "Gross Profit Margin (%)", report.summary.grossProfitMargin],
            ["SUMMARY", "Other Income", report.summary.otherIncome],
            ["SUMMARY", "Operating Expenses", report.summary.operatingExpenses],
            ["SUMMARY", "Net Profit", report.summary.netProfit],
            ["SUMMARY", "Net Profit Margin (%)", report.summary.netProfitMargin],
            ["DATA_QUALITY", "Total Sale Items", report.dataQuality.totalSaleItems],
            ["DATA_QUALITY", "Items With Missing Cost", report.dataQuality.itemsWithMissingCost],
            ["DATA_QUALITY", "Quantity With Missing Cost", report.dataQuality.quantityWithMissingCost],
            ["DATA_QUALITY", "COGS Complete", report.dataQuality.cogsComplete],
            [
                "PERIOD",
                "Reporting Period",
                null,
                report.period.startDate,
                report.period.endDate,
                report.period.timezone,
            ],
        ];

        return sendCsv(
            res,
            "profit-and-loss.csv",
            headers,
            rows,
        );
    } catch (error) {
        return next(error);
    }
}

// ==========================================
// STOCK VALUATION CSV
// ==========================================

export async function exportStockValuationController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const report = await getStockValuation(
            req.businessContext!.businessId,
        );

        const headers = [
            "Section",
            "Product ID",
            "Product",
            "SKU",
            "Category",
            "Status",
            "Stock Quantity",
            "Cost Price",
            "Selling Price",
            "Cost Value",
            "Selling Value",
            "Potential Gross Profit",
            "Metric",
            "Value",
        ];

        const rows: CsvRow[] = [];

        for (const [metric, value] of Object.entries(report.summary)) {
            rows.push([
                "SUMMARY",
                null, null, null, null, null, null, null, null, null, null, null,
                metric,
                value,
            ]);
        }

        for (const product of report.products) {
            rows.push([
                "PRODUCT",
                product.id,
                product.name,
                product.sku,
                product.category?.name ?? null,
                product.status,
                product.stockQuantity,
                product.costPrice,
                product.sellingPrice,
                product.costValue,
                product.sellingValue,
                product.potentialGrossProfit,
            ]);
        }

        return sendCsv(
            res,
            "stock-valuation.csv",
            headers,
            rows,
        );
    } catch (error) {
        return next(error);
    }
}

// ==========================================
// DEBTORS AGEING CSV
// ==========================================

export async function exportDebtorsAgeingController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const report = await getDebtorsAgeing(
            req.businessContext!.businessId,
        );

        const headers = [
            "Section",
            "As Of",
            "Customer",
            "Phone",
            "Customer Active",
            "Outstanding Sales",
            "Customer Outstanding",
            "Receipt Number",
            "Sale Total",
            "Outstanding Balance",
            "Due Date",
            "Overdue Days",
            "Ageing Bucket",
            "Metric",
            "Count",
            "Amount",
            "Timezone",
        ];

        const rows: CsvRow[] = [];

        rows.push([
            "REPORT_SUMMARY",
            report.asOf,
            null, null, null,
            report.summary.outstandingSales,
            report.summary.totalOutstanding,
            null, null, null, null, null, null,
            "Customers With Outstanding Debt",
            report.summary.customersWithOutstandingDebt,
            report.summary.totalOutstanding,
            report.timezone,
        ]);

        const buckets = [
            ["Not Yet Due", report.summary.notYetDue],
            ["1–30 Days", report.summary.overdue1To30],
            ["31–60 Days", report.summary.overdue31To60],
            ["61–90 Days", report.summary.overdue61To90],
            ["Over 90 Days", report.summary.overdueOver90],
            ["Missing Due Date", report.summary.missingDueDate],
        ] as const;

        for (const [name, bucket] of buckets) {
            rows.push([
                "AGEING_SUMMARY",
                report.asOf,
                null, null, null,
                bucket.count,
                bucket.amount,
                null, null, null, null, null, name,
                name,
                bucket.count,
                bucket.amount,
                report.timezone,
            ]);
        }

        for (const customer of report.customers) {
            rows.push([
                "CUSTOMER_SUMMARY",
                report.asOf,
                customer.name,
                customer.phone,
                customer.isActive,
                customer.outstandingSales,
                customer.totalOutstanding,
                null, null, null, null, null, null,
                "Oldest Overdue Date",
                null,
                customer.oldestOverdueDate,
                report.timezone,
            ]);

            for (const sale of customer.sales) {
                rows.push([
                    "OUTSTANDING_SALE",
                    report.asOf,
                    customer.name,
                    customer.phone,
                    customer.isActive,
                    null,
                    null,
                    sale.receiptNumber,
                    sale.saleTotal,
                    sale.outstandingBalance,
                    sale.dueDate,
                    sale.overdueDays,
                    sale.ageingBucket,
                    null, null, null,
                    report.timezone,
                ]);
            }
        }

        return sendCsv(
            res,
            "debtors-ageing.csv",
            headers,
            rows,
        );
    } catch (error) {
        return next(error);
    }
}

// ==========================================
// EXPENSE REPORT CSV
// ==========================================

export async function exportExpenseReportController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const query = validateDateQuery(req, res);
        if (!query) return;

        const report = await getExpenseReport(
            req.businessContext!.businessId,
            query,
        );

        const headers = [
            "Section",
            "Date",
            "Month",
            "Description",
            "Reference",
            "Category",
            "Payment Method",
            "Transaction Count",
            "Amount",
            "Metric",
            "Value",
            "Timezone",
        ];

        const rows: CsvRow[] = [
            [
                "SUMMARY", null, null, null, null, null, null,
                report.summary.transactionCount,
                report.summary.totalExpenses,
                "Categories Count",
                report.summary.categoriesCount,
                report.period.timezone,
            ],
        ];

        for (const entry of report.byCategory) {
            rows.push([
                "BY_CATEGORY", null, null, null, null,
                entry.categoryName, null,
                entry.transactionCount,
                entry.totalAmount,
            ]);
        }

        for (const entry of report.byMonth) {
            rows.push([
                "BY_MONTH", null, entry.month, null, null, null, null,
                entry.transactionCount,
                entry.totalAmount,
            ]);
        }

        for (const entry of report.byPaymentMethod) {
            rows.push([
                "BY_PAYMENT_METHOD", null, null, null, null, null,
                entry.paymentMethod,
                entry.transactionCount,
                entry.totalAmount,
            ]);
        }

        for (const transaction of report.transactions) {
            rows.push([
                "TRANSACTION",
                transaction.date,
                null,
                transaction.description,
                transaction.reference,
                transaction.category,
                transaction.paymentMethod,
                null,
                transaction.amount,
            ]);
        }

        rows.push([
            "PERIOD", report.period.startDate, null, null, null, null, null,
            null, null, "End Date", report.period.endDate,
            report.period.timezone,
        ]);

        return sendCsv(
            res,
            "expense-report.csv",
            headers,
            rows,
        );
    } catch (error) {
        return next(error);
    }
}

// ==========================================
// SALES BY STAFF CSV
// ==========================================

export async function exportSalesByStaffController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const query = validateDateQuery(req, res);
        if (!query) return;

        const report = await getSalesByStaff(
            req.businessContext!.businessId,
            query,
        );

        const headers = [
            "Section",
            "Staff ID",
            "Staff Name",
            "Sales Count",
            "Total Revenue",
            "Average Sale Value",
            "Paid Sales",
            "Partially Paid Sales",
            "Unpaid Sales",
            "Receipt Number",
            "Customer",
            "Sale Total",
            "Payment Status",
            "Payment Method",
            "Date",
            "Metric",
            "Value",
            "Timezone",
        ];

        const rows: CsvRow[] = [
            [
                "SUMMARY", null, null,
                report.summary.totalSales,
                report.summary.totalRevenue,
                report.summary.averageSaleValue,
                null, null, null, null, null, null, null, null, null,
                "Staff Count",
                report.summary.staffCount,
                report.period.timezone,
            ],
        ];

        for (const staff of report.staff) {
            rows.push([
                "STAFF",
                staff.staffId,
                staff.staffName,
                staff.salesCount,
                staff.totalRevenue,
                staff.averageSaleValue,
                staff.paymentStatus.paid,
                staff.paymentStatus.partiallyPaid,
                staff.paymentStatus.unpaid,
            ]);
        }

        for (const sale of report.sales) {
            rows.push([
                "SALE",
                sale.staffId,
                sale.staffName,
                null, null, null, null, null, null,
                sale.receiptNumber,
                sale.customerName,
                sale.saleTotal,
                sale.paymentStatus,
                sale.paymentMethod,
                sale.date,
            ]);
        }

        rows.push([
            "PERIOD", null, null, null, null, null, null, null, null,
            null, null, null, null, null, null,
            "Start Date",
            report.period.startDate,
            report.period.timezone,
        ]);

        rows.push([
            "PERIOD", null, null, null, null, null, null, null, null,
            null, null, null, null, null, null,
            "End Date",
            report.period.endDate,
            report.period.timezone,
        ]);

        return sendCsv(
            res,
            "sales-by-staff.csv",
            headers,
            rows,
        );
    } catch (error) {
        return next(error);
    }
}

// ==========================================
// SALES BY CATEGORY CSV
// ==========================================

export async function exportSalesByCategoryController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const query = validateDateQuery(req, res);
        if (!query) return;

        const report = await getSalesByCategory(
            req.businessContext!.businessId,
            query,
        );

        const headers = [
            "Section",
            "Category ID",
            "Category",
            "Sales Count",
            "Item Count",
            "Units Sold",
            "Revenue",
            "Cost of Goods Sold",
            "Gross Profit",
            "Gross Profit Margin (%)",
            "Items With Missing Cost",
            "Quantity With Missing Cost",
            "Metric",
            "Value",
            "Start Date",
            "End Date",
            "Timezone",
        ];

        const rows: CsvRow[] = [
            [
                "SUMMARY", null, null,
                report.summary.totalSales,
                report.summary.totalSaleItems,
                report.summary.totalUnitsSold,
                report.summary.totalRevenue,
                report.summary.costOfGoodsSold,
                report.summary.grossProfit,
                null,
                report.summary.itemsWithMissingCost,
                report.summary.quantityWithMissingCost,
                "Categories Count",
                report.summary.categoriesCount,
                report.period.startDate,
                report.period.endDate,
                report.period.timezone,
            ],
            [
                "DATA_QUALITY", null, null,
                null, null, null, null, null, null, null,
                report.dataQuality.itemsWithMissingCost,
                report.dataQuality.quantityWithMissingCost,
                "COGS Complete",
                report.dataQuality.cogsComplete,
                null, null,
                report.period.timezone,
            ],
            [
                "DATA_QUALITY", null, null,
                null, null, null, null, null, null, null,
                null, null,
                "Unallocated Sales Count",
                report.dataQuality.unallocatedSalesCount,
                null, null,
                report.period.timezone,
            ],
            [
                "DATA_QUALITY", null, null,
                null, null, null, null, null, null, null,
                null, null,
                "Unallocated Revenue",
                report.dataQuality.unallocatedRevenue,
                null, null,
                report.period.timezone,
            ],
        ];

        for (const category of report.categories) {
            rows.push([
                "CATEGORY",
                category.categoryId,
                category.categoryName,
                category.salesCount,
                category.itemCount,
                category.unitsSold,
                category.totalRevenue,
                category.costOfGoodsSold,
                category.grossProfit,
                category.grossProfitMargin,
                category.itemsWithMissingCost,
                category.quantityWithMissingCost,
            ]);
        }

        return sendCsv(
            res,
            "sales-by-category.csv",
            headers,
            rows,
        );
    } catch (error) {
        return next(error);
    }
}
