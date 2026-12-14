
import prisma from "../../config/prisma.js";
import type { ReportDateQueryInput } from "./reports.validator.js";
import {
    getBusinessDateLabel,
    getReportDateRange,
} from "./reports-date.utils.js";

// ==========================================
// MONEY HELPERS
// ==========================================

function fromKobo(amount: bigint): number {
    return Number(amount) / 100;
}

function roundMoney(amount: number): number {
    return Number(amount.toFixed(2));
}

type PaymentMethod = "CASH" | "TRANSFER" | "POS" | "OTHER";

const paymentMethods: PaymentMethod[] = [
    "CASH",
    "TRANSFER",
    "POS",
    "OTHER",
];

// ==========================================
// SALES SUMMARY
// ==========================================

export async function getSalesSummary(
    businessId: string,
    query: ReportDateQueryInput,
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

    const period = getReportDateRange(
        business.timezone,
        query,
    );

    // --------------------------------------
    // COMPLETED SALES
    // --------------------------------------

    const sales = await prisma.sale.findMany({
        where: {
            businessId,
            status: "COMPLETED",
            createdAt: {
                gte: period.start,
                lte: period.end,
            },
        },
        select: {
            totalKobo: true,
            balanceDueKobo: true,
            createdAt: true,
        },
        orderBy: {
            createdAt: "asc",
        },
    });

    let totalSalesKobo = 0n;
    let outstandingCreditKobo = 0n;

    const dailySales = new Map<
        string,
        { salesCount: number; totalKobo: bigint }
    >();

    for (const sale of sales) {
        totalSalesKobo += sale.totalKobo;
        outstandingCreditKobo += sale.balanceDueKobo;

        const date = getBusinessDateLabel(
            sale.createdAt,
            business.timezone,
        );

        const existing = dailySales.get(date);

        if (existing) {
            existing.salesCount += 1;
            existing.totalKobo += sale.totalKobo;
        } else {
            dailySales.set(date, {
                salesCount: 1,
                totalKobo: sale.totalKobo,
            });
        }
    }

    const completedSalesCount = sales.length;

    const averageSaleKobo =
        completedSalesCount > 0
            ? totalSalesKobo / BigInt(completedSalesCount)
            : 0n;

    // --------------------------------------
    // IMMEDIATE SALE PAYMENT COLLECTIONS
    // --------------------------------------

    // SALE_PAYMENT represents actual immediate payments.
    // Reversed originals and reversal records are excluded.
    const salePayments = await prisma.transaction.findMany({
        where: {
            businessId,
            type: "SALE_PAYMENT",
            reversedAt: null,
            reversalOfId: null,
            transactionDate: {
                gte: period.start,
                lte: period.end,
            },
        },
        select: {
            paymentMethod: true,
            amountKobo: true,
        },
    });

    // --------------------------------------
    // DEBT REPAYMENT COLLECTIONS
    // --------------------------------------

    // A debt repayment is collection of an existing receivable,
    // not new sales revenue.
    // Reversed repayments have status REVERSED.
    const debtRepaymentPayments =
        await prisma.debtRepaymentPayment.findMany({
            where: {
                businessId,
                createdAt: {
                    gte: period.start,
                    lte: period.end,
                },
                repayment: {
                    is: {
                        status: "COMPLETED",
                    },
                },
            },
            select: {
                paymentMethod: true,
                amountKobo: true,
            },
        });

    // --------------------------------------
    // PAYMENT METHOD BREAKDOWN
    // --------------------------------------

    const paymentBreakdown = Object.fromEntries(
        paymentMethods.map((method) => [
            method,
            {
                salePayments: 0n,
                debtRepayments: 0n,
                total: 0n,
            },
        ]),
    ) as Record<
        PaymentMethod,
        {
            salePayments: bigint;
            debtRepayments: bigint;
            total: bigint;
        }
    >;

    for (const payment of salePayments) {
        const method = payment.paymentMethod as PaymentMethod;

        paymentBreakdown[method].salePayments +=
            payment.amountKobo;

        paymentBreakdown[method].total +=
            payment.amountKobo;
    }

    for (const payment of debtRepaymentPayments) {
        const method = payment.paymentMethod as PaymentMethod;

        paymentBreakdown[method].debtRepayments +=
            payment.amountKobo;

        paymentBreakdown[method].total +=
            payment.amountKobo;
    }

    const paymentMethodTotals = paymentMethods.map(
        (method) => ({
            paymentMethod: method,
            salePayments: fromKobo(
                paymentBreakdown[method].salePayments,
            ),
            debtRepayments: fromKobo(
                paymentBreakdown[method].debtRepayments,
            ),
            totalCollected: fromKobo(
                paymentBreakdown[method].total,
            ),
        }),
    );

    const totalSalePaymentsKobo = salePayments.reduce(
        (total, payment) => total + payment.amountKobo,
        0n,
    );

    const totalDebtRepaymentsKobo =
        debtRepaymentPayments.reduce(
            (total, payment) => total + payment.amountKobo,
            0n,
        );

    const totalCollectionsKobo =
        totalSalePaymentsKobo + totalDebtRepaymentsKobo;

    // --------------------------------------
    // RESPONSE
    // --------------------------------------

    return {
        period: {
            startDate: period.start,
            endDate: period.end,
            timezone: period.timeZone,
        },

        summary: {
            totalSales: fromKobo(totalSalesKobo),
            completedSales: completedSalesCount,
            averageSaleValue: fromKobo(averageSaleKobo),
            outstandingCredit: fromKobo(
                outstandingCreditKobo,
            ),
        },

        collections: {
            immediateSalePayments: fromKobo(
                totalSalePaymentsKobo,
            ),
            debtRepayments: fromKobo(
                totalDebtRepaymentsKobo,
            ),
            totalCollected: fromKobo(
                totalCollectionsKobo,
            ),
            byPaymentMethod: paymentMethodTotals,
        },

        dailySales: Array.from(dailySales.entries()).map(
            ([date, values]) => ({
                date,
                salesCount: values.salesCount,
                totalSales: fromKobo(values.totalKobo),
            }),
        ),

        notes: [
            "Sales revenue includes completed sales only.",
            "Outstanding credit represents the current unpaid balance on completed sales created within the selected period.",
            "Collections include immediate sale payments and completed debt repayments. They are not additional sales revenue.",
            "Customer account balance applied to a sale is not counted as a cash collection.",
            "Returned and partially returned sales are excluded until item-level return quantities are supported.",
        ],
    };
}




// ==========================================
// PROFIT AND LOSS
// ==========================================


export async function getProfitAndLoss(
    businessId: string,
    query: ReportDateQueryInput,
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

    const period = getReportDateRange(
        business.timezone,
        query,
    );

    // --------------------------------------
    // COMPLETED SALES AND HISTORICAL COGS
    // --------------------------------------

    const sales = await prisma.sale.findMany({
        where: {
            businessId,
            status: "COMPLETED",
            createdAt: {
                gte: period.start,
                lte: period.end,
            },
        },
        select: {
            totalKobo: true,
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
    let totalSaleItems = 0;
    let itemsWithMissingCost = 0;
    let quantityWithMissingCost = 0;

    for (const sale of sales) {
        // Use the final sale total, including applicable
        // discounts and taxes, as the revenue figure.
        salesRevenueKobo += sale.totalKobo;

        for (const item of sale.items) {
            totalSaleItems += 1;

            if (item.unitCostKobo === null) {
                itemsWithMissingCost += 1;
                quantityWithMissingCost += item.quantity;
                continue;
            }

            costOfGoodsSoldKobo +=
                item.unitCostKobo * BigInt(item.quantity);
        }
    }

    const grossProfitKobo =
        salesRevenueKobo - costOfGoodsSoldKobo;

    // --------------------------------------
    // OTHER INCOME AND OPERATING EXPENSES
    // --------------------------------------

    const financialTransactions =
        await prisma.transaction.findMany({
            where: {
                businessId,
                type: {
                    in: ["INCOME", "EXPENSE"],
                },
                reversedAt: null,
                reversalOfId: null,
                transactionDate: {
                    gte: period.start,
                    lte: period.end,
                },
            },
            select: {
                type: true,
                amountKobo: true,
            },
        });

    let otherIncomeKobo = 0n;
    let operatingExpensesKobo = 0n;

    for (const transaction of financialTransactions) {
        if (transaction.type === "INCOME") {
            otherIncomeKobo += transaction.amountKobo;
        } else {
            operatingExpensesKobo += transaction.amountKobo;
        }
    }

    // --------------------------------------
    // PROFIT CALCULATIONS
    // --------------------------------------

    const netProfitKobo =
        grossProfitKobo +
        otherIncomeKobo -
        operatingExpensesKobo;

    const grossProfitMargin =
        salesRevenueKobo > 0n
            ? Number(
                (
                    grossProfitKobo * 10000n +
                    salesRevenueKobo / 2n
                ) / salesRevenueKobo,
            ) / 100
            : 0;

    const netProfitMargin =
        salesRevenueKobo > 0n
            ? Number(
                (
                    netProfitKobo * 10000n +
                    salesRevenueKobo / 2n
                ) / salesRevenueKobo,
            ) / 100
            : 0;

    return {
        period: {
            startDate: period.start,
            endDate: period.end,
            timezone: period.timeZone,
        },

        summary: {
            salesRevenue: fromKobo(salesRevenueKobo),
            costOfGoodsSold: fromKobo(
                costOfGoodsSoldKobo,
            ),
            grossProfit: fromKobo(grossProfitKobo),
            grossProfitMargin,
            otherIncome: fromKobo(otherIncomeKobo),
            operatingExpenses: fromKobo(
                operatingExpensesKobo,
            ),
            netProfit: fromKobo(netProfitKobo),
            netProfitMargin,
        },

        dataQuality: {
            totalSaleItems,
            itemsWithMissingCost,
            quantityWithMissingCost,
            cogsComplete: itemsWithMissingCost === 0,
        },

        notes: [
            "Sales revenue uses the final total of completed sales.",
            "Cost of goods sold uses historical unit cost snapshots recorded when each sale was made.",
            "Items without historical cost snapshots are excluded from the COGS calculation and flagged in dataQuality.",
            "Other income and operating expenses include manual INCOME and EXPENSE transactions only.",
            "Sale payments and debt repayments are collections, not additional revenue.",
            "Refund and reversal transactions are excluded from this report.",
            "Returned and partially returned sales are excluded until item-level return quantities are supported.",
            "Net profit is an operating estimate and does not include taxes, payroll or other expenses that have not been recorded in BizPoint.",
        ],
    };
}




// ==========================================
// STOCK VALUATION
// ==========================================

export async function getStockValuation(
    businessId: string,
) {
    const products = await prisma.product.findMany({
        where: {
            businessId,
            stockQuantity: {
                gt: 0,
            },
        },
        select: {
            id: true,
            name: true,
            sku: true,
            status: true,
            stockQuantity: true,
            sellingPriceKobo: true,
            costPriceKobo: true,
            category: {
                select: {
                    id: true,
                    name: true,
                },
            },
        },
        orderBy: {
            name: "asc",
        },
    });

    let totalUnits = 0;
    let totalCostValueKobo = 0n;
    let totalSellingValueKobo = 0n;
    let productsWithMissingCost = 0;
    let unitsWithMissingCost = 0;

    let activeProducts = 0;
    let archivedProducts = 0;

    const productDetails = products.map((product) => {
        const sellingValueKobo =
            product.sellingPriceKobo *
            BigInt(product.stockQuantity);

        totalUnits += product.stockQuantity;
        totalSellingValueKobo += sellingValueKobo;

        let costValueKobo: bigint | null = null;
        let potentialGrossProfitKobo: bigint | null = null;

        if (product.costPriceKobo === null) {
            productsWithMissingCost += 1;
            unitsWithMissingCost += product.stockQuantity;
        } else {
            costValueKobo =
                product.costPriceKobo *
                BigInt(product.stockQuantity);

            totalCostValueKobo += costValueKobo;

            potentialGrossProfitKobo =
                sellingValueKobo - costValueKobo;
        }

        if (product.status === "ACTIVE") {
            activeProducts += 1;
        } else {
            archivedProducts += 1;
        }

        return {
            id: product.id,
            name: product.name,
            sku: product.sku,
            status: product.status,
            category: product.category,
            stockQuantity: product.stockQuantity,
            costPrice:
                product.costPriceKobo !== null
                    ? fromKobo(product.costPriceKobo)
                    : null,
            sellingPrice: fromKobo(
                product.sellingPriceKobo,
            ),
            costValue:
                costValueKobo !== null
                    ? fromKobo(costValueKobo)
                    : null,
            sellingValue: fromKobo(sellingValueKobo),
            potentialGrossProfit:
                potentialGrossProfitKobo !== null
                    ? fromKobo(potentialGrossProfitKobo)
                    : null,
        };
    });

    const knownCostUnits = totalUnits - unitsWithMissingCost;

    return {
        summary: {
            totalProducts: products.length,
            activeProducts,
            archivedProducts,
            totalUnits,
            productsWithMissingCost,
            unitsWithMissingCost,
            productsWithKnownCost:
                products.length - productsWithMissingCost,
            knownCostUnits,
            totalStockCostValue: fromKobo(
                totalCostValueKobo,
            ),
            totalStockSellingValue: fromKobo(
                totalSellingValueKobo,
            ),
            potentialGrossProfit: fromKobo(
                totalSellingValueKobo - totalCostValueKobo,
            ),
            costValuationComplete:
                productsWithMissingCost === 0,
        },

        products: productDetails,

        notes: [
            "Stock valuation includes active and archived products with positive on-hand stock.",
            "Cost valuation uses each product's current recorded cost price.",
            "Products without a recorded cost price are excluded from total stock cost value and potential gross profit.",
            "Selling value represents the amount expected if all included stock sells at its current selling price.",
            "Potential gross profit is an estimate before operating expenses, discounts, taxes and other selling costs.",
            "Archived products remain included because archiving does not necessarily mean their physical stock has been removed.",
        ],
    };
}



// ==========================================
// DEBTORS AGEING
// ==========================================

export async function getDebtorsAgeing(
    businessId: string,
) {
    const business = await prisma.business.findUnique({
        where: {
            id: businessId,
        },
        select: {
            timezone: true,
        },
    });

    if (!business) {
        throw new Error("Business not found");
    }

    const timeZone = business.timezone;
    const now = new Date();
    const todayLabel = getBusinessDateLabel(now, timeZone);

    const todayParts = todayLabel.split("-").map(Number);

    const todayUtc = Date.UTC(
        todayParts[0],
        todayParts[1] - 1,
        todayParts[2],
    );

    const sales = await prisma.sale.findMany({
        where: {
            businessId,
            status: "COMPLETED",
            customerId: {
                not: null,
            },
            balanceDueKobo: {
                gt: BigInt(0),
            },
        },
        select: {
            id: true,
            receiptNumber: true,
            customerId: true,
            totalKobo: true,
            balanceDueKobo: true,
            dueDate: true,
            createdAt: true,
            customer: {
                select: {
                    id: true,
                    name: true,
                    phone: true,
                    isActive: true,
                },
            },
        },
        orderBy: [
            { dueDate: "asc" },
            { createdAt: "asc" },
        ],
    });

    type AgeingBucket = {
        count: number;
        amountKobo: bigint;
    };

    type CustomerAgeing = {
        id: string;
        name: string;
        phone: string;
        isActive: boolean;
        outstandingSales: number;
        totalOutstandingKobo: bigint;
        notYetDue: AgeingBucket;
        overdue1To30: AgeingBucket;
        overdue31To60: AgeingBucket;
        overdue61To90: AgeingBucket;
        overdueOver90: AgeingBucket;
        missingDueDate: AgeingBucket;
        oldestOverdueDate: string | null;
        sales: Array<{
            saleId: string;
            receiptNumber: string;
            saleTotal: number;
            outstandingBalance: number;
            dueDate: string | null;
            overdueDays: number;
            ageingBucket: string;
        }>;
    };

    const customers = new Map<string, CustomerAgeing>();

    const overall = {
        outstandingSales: 0,
        totalOutstandingKobo: BigInt(0),
        notYetDue: {
            count: 0,
            amountKobo: BigInt(0),
        },
        overdue1To30: {
            count: 0,
            amountKobo: BigInt(0),
        },
        overdue31To60: {
            count: 0,
            amountKobo: BigInt(0),
        },
        overdue61To90: {
            count: 0,
            amountKobo: BigInt(0),
        },
        overdueOver90: {
            count: 0,
            amountKobo: BigInt(0),
        },
        missingDueDate: {
            count: 0,
            amountKobo: BigInt(0),
        },
    };

    function addToBucket(
        bucket: AgeingBucket,
        amountKobo: bigint,
    ) {
        bucket.count += 1;
        bucket.amountKobo += amountKobo;
    }

    for (const sale of sales) {
        if (!sale.customer) {
            continue;
        }

        const customerId = sale.customer.id;

        let customer = customers.get(customerId);

        if (!customer) {
            customer = {
                id: customerId,
                name: sale.customer.name,
                phone: sale.customer.phone,
                isActive: sale.customer.isActive,
                outstandingSales: 0,
                totalOutstandingKobo: BigInt(0),
                notYetDue: {
                    count: 0,
                    amountKobo: BigInt(0),
                },
                overdue1To30: {
                    count: 0,
                    amountKobo: BigInt(0),
                },
                overdue31To60: {
                    count: 0,
                    amountKobo: BigInt(0),
                },
                overdue61To90: {
                    count: 0,
                    amountKobo: BigInt(0),
                },
                overdueOver90: {
                    count: 0,
                    amountKobo: BigInt(0),
                },
                missingDueDate: {
                    count: 0,
                    amountKobo: BigInt(0),
                },
                oldestOverdueDate: null,
                sales: [],
            };

            customers.set(customerId, customer);
        }

        const amountKobo = sale.balanceDueKobo;

        customer.outstandingSales += 1;
        customer.totalOutstandingKobo += amountKobo;

        overall.outstandingSales += 1;
        overall.totalOutstandingKobo += amountKobo;

        let ageingBucket = "NOT_YET_DUE";
        let overdueDays = 0;

        if (!sale.dueDate) {
            ageingBucket = "NOT_YET_DUE";

            // Missing due dates are also classified as Not Yet Due.
            addToBucket(
                customer.notYetDue,
                amountKobo,
            );

            addToBucket(
                overall.notYetDue,
                amountKobo,
            );

            // Track missing due dates separately as a subset.
            addToBucket(
                customer.missingDueDate,
                amountKobo,
            );

            addToBucket(
                overall.missingDueDate,
                amountKobo,
            );
        } else {
            const dueDateLabel = getBusinessDateLabel(
                sale.dueDate,
                timeZone,
            );

            const dueParts = dueDateLabel.split("-").map(Number);

            const dueUtc = Date.UTC(
                dueParts[0],
                dueParts[1] - 1,
                dueParts[2],
            );

            overdueDays = Math.floor(
                (todayUtc - dueUtc) /
                (24 * 60 * 60 * 1000),
            );

            if (overdueDays <= 0) {
                ageingBucket = "NOT_YET_DUE";

                addToBucket(
                    customer.notYetDue,
                    amountKobo,
                );

                addToBucket(
                    overall.notYetDue,
                    amountKobo,
                );
            } else if (overdueDays <= 30) {
                ageingBucket = "OVERDUE_1_TO_30";

                addToBucket(
                    customer.overdue1To30,
                    amountKobo,
                );

                addToBucket(
                    overall.overdue1To30,
                    amountKobo,
                );
            } else if (overdueDays <= 60) {
                ageingBucket = "OVERDUE_31_TO_60";

                addToBucket(
                    customer.overdue31To60,
                    amountKobo,
                );

                addToBucket(
                    overall.overdue31To60,
                    amountKobo,
                );
            } else if (overdueDays <= 90) {
                ageingBucket = "OVERDUE_61_TO_90";

                addToBucket(
                    customer.overdue61To90,
                    amountKobo,
                );

                addToBucket(
                    overall.overdue61To90,
                    amountKobo,
                );
            } else {
                ageingBucket = "OVERDUE_OVER_90";

                addToBucket(
                    customer.overdueOver90,
                    amountKobo,
                );

                addToBucket(
                    overall.overdueOver90,
                    amountKobo,
                );
            }

            if (overdueDays > 0) {
                if (
                    !customer.oldestOverdueDate ||
                    dueDateLabel < customer.oldestOverdueDate
                ) {
                    customer.oldestOverdueDate = dueDateLabel;
                }
            }
        }

        customer.sales.push({
            saleId: sale.id,
            receiptNumber: sale.receiptNumber,
            saleTotal: fromKobo(sale.totalKobo),
            outstandingBalance: fromKobo(amountKobo),
            dueDate: sale.dueDate
                ? getBusinessDateLabel(sale.dueDate, timeZone)
                : null,
            overdueDays,
            ageingBucket,
        });
    }

    const formatBucket = (bucket: AgeingBucket) => ({
        count: bucket.count,
        amount: fromKobo(bucket.amountKobo),
    });

    return {
        asOf: todayLabel,
        timezone: timeZone,

        summary: {
            customersWithOutstandingDebt: customers.size,
            outstandingSales: overall.outstandingSales,
            totalOutstanding: fromKobo(
                overall.totalOutstandingKobo,
            ),
            notYetDue: formatBucket(overall.notYetDue),
            overdue1To30: formatBucket(overall.overdue1To30),
            overdue31To60: formatBucket(overall.overdue31To60),
            overdue61To90: formatBucket(overall.overdue61To90),
            overdueOver90: formatBucket(overall.overdueOver90),
            missingDueDate: formatBucket(overall.missingDueDate),
        },

        customers: Array.from(customers.values())
            .sort((a, b) =>
                a.name.localeCompare(b.name),
            )
            .map((customer) => ({
                id: customer.id,
                name: customer.name,
                phone: customer.phone,
                isActive: customer.isActive,
                outstandingSales: customer.outstandingSales,
                totalOutstanding: fromKobo(
                    customer.totalOutstandingKobo,
                ),
                notYetDue: formatBucket(customer.notYetDue),
                overdue1To30: formatBucket(customer.overdue1To30),
                overdue31To60: formatBucket(customer.overdue31To60),
                overdue61To90: formatBucket(customer.overdue61To90),
                overdueOver90: formatBucket(customer.overdueOver90),
                missingDueDate: formatBucket(customer.missingDueDate),
                oldestOverdueDate: customer.oldestOverdueDate,
                sales: customer.sales,
            })),

        notes: [
            "Only completed sales with positive outstanding balances are included.",
            "Outstanding balances reflect current sale balances after repayments and reversals.",
            "Sales without due dates are classified as not yet due and separately identified under missing due date.",
            "Ageing is calculated using calendar days in the business timezone.",
            "Overdue ageing is based on each sale's due date, not its creation date.",
            "Inactive customers are included when they have outstanding debt.",
            "Voided and returned sales are excluded.",
        ],
    };
}




export async function getExpenseReport(
    businessId: string,
    query: ReportDateQueryInput,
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

    const period = getReportDateRange(
        business.timezone,
        query,
    );

    const transactions = await prisma.transaction.findMany({
        where: {
            businessId,
            type: "EXPENSE",
            reversedAt: null,
            reversalOfId: null,
            transactionDate: {
                gte: period.start,
                lte: period.end,
            },
        },
        select: {
            id: true,
            amountKobo: true,
            description: true,
            reference: true,
            paymentMethod: true,
            transactionDate: true,
            category: {
                select: {
                    id: true,
                    name: true,
                },
            },
        },
        orderBy: [
            { transactionDate: "desc" },
            { createdAt: "desc" },
        ],
    });

    let totalExpensesKobo = 0n;

    const categoryTotals = new Map<
        string,
        {
            categoryId: string | null;
            categoryName: string;
            count: number;
            amountKobo: bigint;
        }
    >();

    const monthlyTotals = new Map<
        string,
        {
            count: number;
            amountKobo: bigint;
        }
    >();

    const paymentMethodTotals = new Map<
        string,
        {
            count: number;
            amountKobo: bigint;
        }
    >();

    for (const transaction of transactions) {
        totalExpensesKobo += transaction.amountKobo;

        const categoryId = transaction.category?.id ?? null;
        const categoryName =
            transaction.category?.name ?? "Uncategorised";

        const categoryKey = categoryId ?? "uncategorised";

        const categoryEntry = categoryTotals.get(categoryKey) ?? {
            categoryId,
            categoryName,
            count: 0,
            amountKobo: 0n,
        };

        categoryEntry.count += 1;
        categoryEntry.amountKobo += transaction.amountKobo;

        categoryTotals.set(categoryKey, categoryEntry);

        const month = getBusinessDateLabel(
            transaction.transactionDate,
            business.timezone,
        ).slice(0, 7);

        const monthEntry = monthlyTotals.get(month) ?? {
            count: 0,
            amountKobo: 0n,
        };

        monthEntry.count += 1;
        monthEntry.amountKobo += transaction.amountKobo;

        monthlyTotals.set(month, monthEntry);

        const method = transaction.paymentMethod;

        const methodEntry = paymentMethodTotals.get(method) ?? {
            count: 0,
            amountKobo: 0n,
        };

        methodEntry.count += 1;
        methodEntry.amountKobo += transaction.amountKobo;

        paymentMethodTotals.set(method, methodEntry);
    }

    return {
        period: {
            startDate: period.start,
            endDate: period.end,
            timezone: period.timeZone,
        },

        summary: {
            totalExpenses: fromKobo(totalExpensesKobo),
            transactionCount: transactions.length,
            categoriesCount: categoryTotals.size,
        },

        byCategory: Array.from(categoryTotals.values())
            .map((entry) => ({
                categoryId: entry.categoryId,
                categoryName: entry.categoryName,
                transactionCount: entry.count,
                totalAmount: fromKobo(entry.amountKobo),
            }))
            .sort((a, b) => b.totalAmount - a.totalAmount),

        byMonth: Array.from(monthlyTotals.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([month, entry]) => ({
                month,
                transactionCount: entry.count,
                totalAmount: fromKobo(entry.amountKobo),
            })),

        byPaymentMethod: Array.from(paymentMethodTotals.entries())
            .map(([paymentMethod, entry]) => ({
                paymentMethod,
                transactionCount: entry.count,
                totalAmount: fromKobo(entry.amountKobo),
            }))
            .sort((a, b) => b.totalAmount - a.totalAmount),

        transactions: transactions.map((transaction) => ({
            id: transaction.id,
            date: transaction.transactionDate,
            description: transaction.description,
            reference: transaction.reference,
            category: transaction.category?.name ?? "Uncategorised",
            paymentMethod: transaction.paymentMethod,
            amount: fromKobo(transaction.amountKobo),
        })),

        notes: [
            "Only manual EXPENSE transactions are included.",
            "Reversed transactions and their reversal entries are excluded.",
            "Expenses without a category are included under Uncategorised.",
            "Monthly totals use calendar months in the business timezone.",
            "Sale payments, debt repayments and refunds are not treated as operating expenses.",
        ],
    };
}



export async function getSalesByStaff(
    businessId: string,
    query: ReportDateQueryInput,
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

    const period = getReportDateRange(
        business.timezone,
        query,
    );

    const sales = await prisma.sale.findMany({
        where: {
            businessId,
            status: "COMPLETED",
            createdAt: {
                gte: period.start,
                lte: period.end,
            },
        },
        select: {
            id: true,
            receiptNumber: true,
            cashierId: true,
            customer: {
                select: {
                    name: true,
                },
            },
            totalKobo: true,
            paymentStatus: true,
            paymentMethod: true,
            createdAt: true,
            cashier: {
                select: {
                    fullName: true,
                },
            },
        },
        orderBy: {
            createdAt: "desc",
        },
    });

    const staffTotals = new Map<
        string,
        {
            staffId: string;
            staffName: string;
            salesCount: number;
            totalRevenueKobo: bigint;
            paidCount: number;
            partiallyPaidCount: number;
            unpaidCount: number;
        }
    >();

    let totalRevenueKobo = 0n;

    for (const sale of sales) {
        totalRevenueKobo += sale.totalKobo;

        const staff = staffTotals.get(sale.cashierId) ?? {
            staffId: sale.cashierId,
            staffName: sale.cashier.fullName,
            salesCount: 0,
            totalRevenueKobo: 0n,
            paidCount: 0,
            partiallyPaidCount: 0,
            unpaidCount: 0,
        };

        staff.salesCount += 1;
        staff.totalRevenueKobo += sale.totalKobo;

        if (sale.paymentStatus === "PAID") {
            staff.paidCount += 1;
        } else if (sale.paymentStatus === "PARTIALLY_PAID") {
            staff.partiallyPaidCount += 1;
        } else {
            staff.unpaidCount += 1;
        }

        staffTotals.set(sale.cashierId, staff);
    }

    return {
        period: {
            startDate: period.start,
            endDate: period.end,
            timezone: period.timeZone,
        },

        summary: {
            totalSales: sales.length,
            totalRevenue: fromKobo(totalRevenueKobo),
            staffCount: staffTotals.size,
            averageSaleValue: sales.length > 0
                ? fromKobo(
                    totalRevenueKobo / BigInt(sales.length),
                )
                : 0,
        },

        staff: Array.from(staffTotals.values())
            .map((entry) => ({
                staffId: entry.staffId,
                staffName: entry.staffName,
                salesCount: entry.salesCount,
                totalRevenue: fromKobo(
                    entry.totalRevenueKobo,
                ),
                averageSaleValue: entry.salesCount > 0
                    ? fromKobo(
                        entry.totalRevenueKobo /
                        BigInt(entry.salesCount),
                    )
                    : 0,
                paymentStatus: {
                    paid: entry.paidCount,
                    partiallyPaid: entry.partiallyPaidCount,
                    unpaid: entry.unpaidCount,
                },
            }))
            .sort(
                (a, b) => b.totalRevenue - a.totalRevenue,
            ),

        sales: sales.map((sale) => ({
            saleId: sale.id,
            receiptNumber: sale.receiptNumber,
            staffId: sale.cashierId,
            staffName: sale.cashier.fullName,
            customerName: sale.customer?.name ?? null,
            saleTotal: fromKobo(sale.totalKobo),
            paymentStatus: sale.paymentStatus,
            paymentMethod: sale.paymentMethod,
            date: sale.createdAt,
        })),

        notes: [
            "Only completed sales are included.",
            "Sales are attributed to the staff member recorded as the cashier.",
            "Revenue uses the final sale total, not payment collections.",
            "Payment status reflects the current status of each sale.",
            "Voided, returned and partially returned sales are excluded.",
            "Average sale values are rounded down to the nearest kobo.",
        ],
    };
}



// ==========================================
// SALES BY CATEGORY
// ==========================================

export async function getSalesByCategory(
    businessId: string,
    query: ReportDateQueryInput,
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

    const period = getReportDateRange(
        business.timezone,
        query,
    );

    const sales = await prisma.sale.findMany({
        where: {
            businessId,
            status: "COMPLETED",
            createdAt: {
                gte: period.start,
                lte: period.end,
            },
        },
        select: {
            id: true,
            totalKobo: true,
            items: {
                select: {
                    id: true,
                    productNameSnapshot: true,
                    subtotalKobo: true,
                    unitCostKobo: true,
                    quantity: true,
                    product: {
                        select: {
                            category: {
                                select: {
                                    id: true,
                                    name: true,
                                },
                            },
                        },
                    },
                },
            },
        },
    });

    type CategoryTotal = {
        categoryId: string;
        categoryName: string;
        saleIds: Set<string>;
        itemCount: number;
        unitsSold: number;
        revenueKobo: bigint;
        costOfGoodsSoldKobo: bigint;
        itemsWithMissingCost: number;
        quantityWithMissingCost: number;
    };

    const categoryTotals = new Map<
        string,
        CategoryTotal
    >();

    let totalRevenueKobo = 0n;
    let totalCostOfGoodsSoldKobo = 0n;
    let totalSaleItems = 0;
    let totalUnitsSold = 0;
    let itemsWithMissingCost = 0;
    let quantityWithMissingCost = 0;

    let unallocatedSalesCount = 0;
    let unallocatedRevenueKobo = 0n;

    for (const sale of sales) {
        totalRevenueKobo += sale.totalKobo;

        if (sale.items.length === 0) {
            unallocatedSalesCount += 1;
            unallocatedRevenueKobo += sale.totalKobo;
            continue;
        }

        const subtotalBasis = sale.items.reduce(
            (total, item) => total + item.subtotalKobo,
            0n,
        );

        if (subtotalBasis <= 0n) {
            unallocatedSalesCount += 1;
            unallocatedRevenueKobo += sale.totalKobo;
            continue;
        }

        // Allocate the final sale total proportionally
        // across its line items using integer kobo.
        const allocations = sale.items.map((item) => {
            const numerator =
                sale.totalKobo * item.subtotalKobo;

            return {
                item,
                allocatedRevenueKobo:
                    numerator / subtotalBasis,
                remainder:
                    numerator % subtotalBasis,
            };
        });

        const allocatedTotal = allocations.reduce(
            (total, entry) =>
                total + entry.allocatedRevenueKobo,
            0n,
        );

        // Distribute any remaining kobo to the items
        // with the largest fractional remainders.
        let remainingKobo =
            sale.totalKobo - allocatedTotal;

        const remainderOrder = [...allocations].sort(
            (a, b) => {
                if (a.remainder > b.remainder) return -1;
                if (a.remainder < b.remainder) return 1;

                return a.item.id.localeCompare(b.item.id);
            },
        );

        for (let i = 0; i < remainderOrder.length; i++) {
            if (remainingKobo <= 0n) break;

            remainderOrder[i].allocatedRevenueKobo += 1n;
            remainingKobo -= 1n;
        }

        for (const allocation of allocations) {
            const item = allocation.item;
            const category = item.product.category;

            const entry = categoryTotals.get(category.id) ?? {
                categoryId: category.id,
                categoryName: category.name,
                saleIds: new Set<string>(),
                itemCount: 0,
                unitsSold: 0,
                revenueKobo: 0n,
                costOfGoodsSoldKobo: 0n,
                itemsWithMissingCost: 0,
                quantityWithMissingCost: 0,
            };

            entry.saleIds.add(sale.id);
            entry.itemCount += 1;
            entry.unitsSold += item.quantity;
            entry.revenueKobo +=
                allocation.allocatedRevenueKobo;

            totalSaleItems += 1;
            totalUnitsSold += item.quantity;

            if (item.unitCostKobo === null) {
                entry.itemsWithMissingCost += 1;
                entry.quantityWithMissingCost += item.quantity;

                itemsWithMissingCost += 1;
                quantityWithMissingCost += item.quantity;
            } else {
                const itemCostKobo =
                    item.unitCostKobo *
                    BigInt(item.quantity);

                entry.costOfGoodsSoldKobo += itemCostKobo;
                totalCostOfGoodsSoldKobo += itemCostKobo;
            }

            categoryTotals.set(category.id, entry);
        }
    }

    const grossProfitKobo =
        totalRevenueKobo - totalCostOfGoodsSoldKobo;

    return {
        period: {
            startDate: period.start,
            endDate: period.end,
            timezone: period.timeZone,
        },

        summary: {
            totalSales: sales.length,
            totalRevenue: fromKobo(totalRevenueKobo),
            totalSaleItems,
            totalUnitsSold,
            categoriesCount: categoryTotals.size,
            costOfGoodsSold: fromKobo(
                totalCostOfGoodsSoldKobo,
            ),
            grossProfit: fromKobo(grossProfitKobo),
            itemsWithMissingCost,
            quantityWithMissingCost,
            cogsComplete: itemsWithMissingCost === 0,
        },

        categories: Array.from(categoryTotals.values())
            .map((entry) => {
                const categoryGrossProfitKobo =
                    entry.revenueKobo -
                    entry.costOfGoodsSoldKobo;

                const grossProfitMargin =
                    entry.revenueKobo > 0n
                        ? Number(
                            (
                                categoryGrossProfitKobo * 10000n +
                                entry.revenueKobo / 2n
                            ) / entry.revenueKobo,
                        ) / 100
                        : 0;

                return {
                    categoryId: entry.categoryId,
                    categoryName: entry.categoryName,
                    salesCount: entry.saleIds.size,
                    itemCount: entry.itemCount,
                    unitsSold: entry.unitsSold,
                    totalRevenue: fromKobo(
                        entry.revenueKobo,
                    ),
                    costOfGoodsSold: fromKobo(
                        entry.costOfGoodsSoldKobo,
                    ),
                    grossProfit: fromKobo(
                        categoryGrossProfitKobo,
                    ),
                    grossProfitMargin,
                    itemsWithMissingCost:
                        entry.itemsWithMissingCost,
                    quantityWithMissingCost:
                        entry.quantityWithMissingCost,
                };
            })
            .sort(
                (a, b) => b.totalRevenue - a.totalRevenue,
            ),

        dataQuality: {
            totalSaleItems,
            itemsWithMissingCost,
            quantityWithMissingCost,
            cogsComplete: itemsWithMissingCost === 0,
            unallocatedSalesCount,
            unallocatedRevenue: fromKobo(
                unallocatedRevenueKobo,
            ),
        },

        notes: [
            "Only completed sales within the selected date range are included.",
            "Category revenue is allocated proportionally from each sale's final total, including discounts and taxes.",
            "Revenue allocation is performed in whole kobo to preserve the exact total sale revenue.",
            "Historical cost of goods sold uses each sale item's recorded unit cost multiplied by quantity.",
            "Items without historical cost snapshots are excluded from cost of goods sold and flagged in dataQuality.",
            "A product's current category is used because category information is not snapshotted when a sale is made.",
            "Changing a product's category can therefore change how its historical sales are classified.",
            "Sales without items or with a zero or negative item subtotal basis are flagged as unallocated.",
            "Voided, returned and partially returned sales are excluded.",
            "Gross profit is incomplete when historical item costs are missing.",
        ],
    };
}


