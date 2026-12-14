import prisma from "../../config/prisma.js";
import {
    getBusinessDateLabel,
    getDashboardDateRanges,
} from "../reports/reports-date.utils.js";
import type { DashboardQueryInput } from "./dashboard.validator.js";

// ==========================================
// MONEY HELPERS
// ==========================================

function fromKobo(amount: bigint): number {
    return Number(amount) / 100;
}

// ==========================================
// CALENDAR DATE HELPERS
// ==========================================

function addDaysToDateLabel(
    dateLabel: string,
    days: number,
): string {
    const [year, month, day] = dateLabel
        .split("-")
        .map(Number);

    const date = new Date(
        Date.UTC(year, month - 1, day + days),
    );

    return [
        date.getUTCFullYear(),
        String(date.getUTCMonth() + 1).padStart(2, "0"),
        String(date.getUTCDate()).padStart(2, "0"),
    ].join("-");
}

// ==========================================
// DASHBOARD
// ==========================================

export async function getDashboard(
    businessId: string,
    query: DashboardQueryInput,
) {
    const business = await prisma.business.findUnique({
        where: { id: businessId },
        select: {
            id: true,
            timezone: true,
        },
    });

    if (!business) {
        throw new Error("Business not found");
    }

    const now = new Date();

    const ranges = getDashboardDateRanges(
        business.timezone,
        query.period as 1 | 7 | 30,
        now,
    );

    // ======================================
    // COMPLETED SALES AND HISTORICAL COSTS
    // ======================================

    const salesQueryStart =
        ranges.periodStart < ranges.chartStart
            ? ranges.periodStart
            : ranges.chartStart;

    const sales = await prisma.sale.findMany({
        where: {
            businessId,
            status: "COMPLETED",
            createdAt: {
                gte: salesQueryStart,
                lte: ranges.chartEnd,
            },
        },
        select: {
            totalKobo: true,
            createdAt: true,
            items: {
                select: {
                    unitCostKobo: true,
                    quantity: true,
                },
            },
        },
    });

    let salesRevenueKobo = 0n;
    let costOfGoodsSoldKobo = 0n;
    let itemsWithMissingCost = 0;
    let quantityWithMissingCost = 0;

    const dailySalesKobo = new Map<string, bigint>();

    const chartStartLabel = getBusinessDateLabel(
        ranges.chartStart,
        business.timezone,
    );

    const dailySales = Array.from(
        { length: 12 },
        (_, index) => {
            const date = addDaysToDateLabel(
                chartStartLabel,
                index,
            );

            dailySalesKobo.set(date, 0n);

            return date;
        },
    );

    for (const sale of sales) {
        const saleDate = getBusinessDateLabel(
            sale.createdAt,
            business.timezone,
        );

        // Populate the rolling 12-day chart.
        if (dailySalesKobo.has(saleDate)) {
            dailySalesKobo.set(
                saleDate,
                (dailySalesKobo.get(saleDate) ?? 0n) +
                    sale.totalKobo,
            );
        }

        // Only selected-period sales contribute to KPI totals.
        if (sale.createdAt < ranges.periodStart) {
            continue;
        }

        salesRevenueKobo += sale.totalKobo;

        for (const item of sale.items) {
            if (item.unitCostKobo === null) {
                itemsWithMissingCost += 1;
                quantityWithMissingCost += item.quantity;
                continue;
            }

            costOfGoodsSoldKobo +=
                item.unitCostKobo * BigInt(item.quantity);
        }
    }

    const grossProfitComplete =
        itemsWithMissingCost === 0;

    const grossProfitKobo = grossProfitComplete
        ? salesRevenueKobo - costOfGoodsSoldKobo
        : null;

    // ======================================
    // OPERATING EXPENSES
    // ======================================

    const expenses = await prisma.transaction.findMany({
        where: {
            businessId,
            type: "EXPENSE",
            reversedAt: null,
            reversalOfId: null,
            transactionDate: {
                gte: ranges.periodStart,
                lte: ranges.periodEnd,
            },
        },
        select: {
            amountKobo: true,
        },
    });

    const operatingExpensesKobo = expenses.reduce(
        (total, expense) => total + expense.amountKobo,
        0n,
    );

    // ======================================
    // CURRENT OUTSTANDING CUSTOMER CREDIT
    // ======================================

    const outstandingSales = await prisma.sale.findMany({
        where: {
            businessId,
            status: "COMPLETED",
            customerId: {
                not: null,
            },
            balanceDueKobo: {
                gt: 0n,
            },
        },
        select: {
            customerId: true,
            balanceDueKobo: true,
        },
    });

    let outstandingCreditKobo = 0n;

    const owingCustomerIds = new Set<string>();

    for (const sale of outstandingSales) {
        outstandingCreditKobo += sale.balanceDueKobo;

        if (sale.customerId) {
            owingCustomerIds.add(sale.customerId);
        }
    }

    // ======================================
    // RESPONSE
    // ======================================

    return {
        period: {
            days: query.period,
            startDate: ranges.periodStart,
            endDate: ranges.periodEnd,
            timezone: ranges.timeZone,
        },

        summary: {
            salesRevenue: fromKobo(salesRevenueKobo),

            grossProfit: grossProfitKobo === null
                ? null
                : fromKobo(grossProfitKobo),

            operatingExpenses: fromKobo(
                operatingExpensesKobo,
            ),

            outstandingCredit: fromKobo(
                outstandingCreditKobo,
            ),

            customersOwing: owingCustomerIds.size,
        },

        dataQuality: {
            grossProfitComplete,
            itemsWithMissingCost,
            quantityWithMissingCost,
        },

        dailySales: dailySales.map((date) => ({
            date,
            sales: fromKobo(
                dailySalesKobo.get(date) ?? 0n,
            ),
        })),
    };
}
