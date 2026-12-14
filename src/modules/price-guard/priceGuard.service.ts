
import prisma from "../../config/prisma.js";
import type {
    RecordSupplierCostInput,
    UpdatePriceGuardSettingsInput,
    UpdateProductSellingPriceInput,
} from "./priceGuard.validator.js";

// ==========================================
// CUSTOM ERRORS
// ==========================================

export class PriceGuardProductNotFoundError extends Error {
    constructor() {
        super("Product not found");
        this.name = "PriceGuardProductNotFoundError";
    }
}

export class InvalidPriceGuardOperationError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "InvalidPriceGuardOperationError";
    }
}

export class PriceGuardSettingsNotFoundError extends Error {
    constructor() {
        super("Business settings not found");
        this.name = "PriceGuardSettingsNotFoundError";
    }
}

// ==========================================
// MONEY HELPERS
// ==========================================

const FIFTY_NAIRA_IN_KOBO = 5_000n;

function toKobo(amount: number): bigint {
    if (
        !Number.isFinite(amount) ||
        !Number.isSafeInteger(amount * 100) ||
        amount <= 0
    ) {
        throw new InvalidPriceGuardOperationError(
            "Invalid monetary amount",
        );
    }

    return BigInt(Math.round(amount * 100));
}

function fromKobo(amount: bigint): number {
    return Number(amount) / 100;
}

// ==========================================
// PRICE GUARD CALCULATIONS
// ==========================================

function calculateMargin(
    sellingPriceKobo: bigint,
    costPriceKobo: bigint,
): number {
    if (sellingPriceKobo <= 0n) {
        return 0;
    }

    return (
        (Number(sellingPriceKobo - costPriceKobo) /
            Number(sellingPriceKobo)) *
        100
    );
}

function calculateSuggestedPrice(
    costPriceKobo: bigint,
    targetMargin: number,
): bigint {
    const divisor = 100 - targetMargin;

    if (divisor <= 0) {
        throw new InvalidPriceGuardOperationError(
            "Target margin must be below 100%",
        );
    }

    // Required selling price = cost / (1 - target margin).
    // Round upward to the nearest NGN 50 (5,000 kobo).
    const numerator = costPriceKobo * 100n;
    const denominator = BigInt(divisor);

    const requiredPrice =
        (numerator + denominator - 1n) / denominator;

    return (
        (requiredPrice + FIFTY_NAIRA_IN_KOBO - 1n) /
        FIFTY_NAIRA_IN_KOBO
    ) * FIFTY_NAIRA_IN_KOBO;
}

type GuardStatus = "loss" | "thin" | "ok";

function calculateStatus(
    margin: number,
    targetMargin: number,
): GuardStatus {
    if (margin < 0) {
        return "loss";
    }

    if (margin < targetMargin) {
        return "thin";
    }

    return "ok";
}




// ==========================================
// BUSINESS TIMEZONE DATE HELPERS
// ==========================================

function getDateParts(
    date: Date,
    timeZone: string,
) {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(date);

    const values = Object.fromEntries(
        parts.map((part) => [part.type, part.value]),
    );

    return {
        year: Number(values.year),
        month: Number(values.month),
        day: Number(values.day),
    };
}

function getUtcOffset(
    date: Date,
    timeZone: string,
): number {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
    }).formatToParts(date);

    const values = Object.fromEntries(
        parts.map((part) => [part.type, part.value]),
    );

    const localAsUtc = Date.UTC(
        Number(values.year),
        Number(values.month) - 1,
        Number(values.day),
        Number(values.hour),
        Number(values.minute),
        Number(values.second),
    );

    return localAsUtc - date.getTime();
}

function localMidnightToUtc(
    year: number,
    month: number,
    timeZone: string,
): Date {
    const targetUtc = Date.UTC(year, month - 1, 1);
    let result = targetUtc;

    // Recalculate the offset until the UTC boundary stabilizes.
    for (let i = 0; i < 3; i++) {
        const offset = getUtcOffset(
            new Date(result),
            timeZone,
        );

        const adjusted = targetUtc - offset;

        if (adjusted === result) {
            break;
        }

        result = adjusted;
    }

    return new Date(result);
}

function getPreviousCalendarMonthRange(
    timeZone: string,
    now = new Date(),
) {
    // Validate the timezone before calculating boundaries.
    try {
        new Intl.DateTimeFormat("en-US", { timeZone });
    } catch {
        throw new InvalidPriceGuardOperationError(
            "The business timezone is invalid",
        );
    }

    const current = getDateParts(now, timeZone);

    const previousMonthDate = new Date(
        Date.UTC(current.year, current.month - 2, 1),
    );

    const previousYear = previousMonthDate.getUTCFullYear();
    const previousMonth = previousMonthDate.getUTCMonth() + 1;

    const start = localMidnightToUtc(
        previousYear,
        previousMonth,
        timeZone,
    );

    const end = localMidnightToUtc(
        current.year,
        current.month,
        timeZone,
    );

    return {
        start,
        end,
        year: previousYear,
        month: previousMonth,
    };
}



// ==========================================
// PREVIOUS MONTH SALES UNITS
// ==========================================

async function getPreviousMonthUnitsSold(
    businessId: string,
    timeZone: string,
) {
    const range = getPreviousCalendarMonthRange(timeZone);

    const salesByProduct = await prisma.saleItem.groupBy({
        by: ["productId"],
        where: {
            businessId,
            sale: {
                is: {
                    status: "COMPLETED",
                    createdAt: {
                        gte: range.start,
                        lt: range.end,
                    },
                },
            },
        },
        _sum: {
            quantity: true,
        },
    });

    const unitsByProduct = new Map<string, number>();

    for (const item of salesByProduct) {
        unitsByProduct.set(
            item.productId,
            item._sum.quantity ?? 0,
        );
    }

    return {
        unitsByProduct,
        period: {
            year: range.year,
            month: range.month,
            start: range.start,
            end: range.end,
        },
    };
}




// ==========================================
// GET PRICE GUARD DASHBOARD
// ==========================================

export async function getPriceGuard(businessId: string) {
    const business = await prisma.business.findUnique({
        where: { id: businessId },
        select: {
            id: true,
            priceGuardTargetMargin: true,
            timezone: true,
        },
    });

    if (!business) {
        throw new PriceGuardSettingsNotFoundError();
    }

    const products = await prisma.product.findMany({
        where: {
            businessId,
            costPriceKobo: {
                gt: 0n,
            },
        },
        select: {
            id: true,
            name: true,
            sku: true,
            status: true,
            costPriceKobo: true,
            sellingPriceKobo: true,
        },
        orderBy: {
            name: "asc",
        },
    });

    const { unitsByProduct, period } =
        await getPreviousMonthUnitsSold(
            businessId,
            business.timezone,
        );

    const rows = products.map((product) => {
        const cost = product.costPriceKobo!;
        const sellingPrice = product.sellingPriceKobo;

        const margin = calculateMargin(
            sellingPrice,
            cost,
        );

        const status = calculateStatus(
            margin,
            business.priceGuardTargetMargin,
        );

        const suggestedPrice = calculateSuggestedPrice(
            cost,
            business.priceGuardTargetMargin,
        );

        const unitsSoldPreviousMonth =
            unitsByProduct.get(product.id) ?? 0;

        const estimatedMonthlyLeak =
            status === "ok"
                ? 0n
                : (suggestedPrice - sellingPrice) *
                BigInt(unitsSoldPreviousMonth);

        return {
            productId: product.id,
            name: product.name,
            sku: product.sku,
            productStatus: product.status,

            cost: fromKobo(cost),
            sellingPrice: fromKobo(sellingPrice),

            margin: Number(margin.toFixed(2)),
            status,

            suggestedPrice: fromKobo(suggestedPrice),

            unitsSoldPreviousMonth,

            estimatedMonthlyLeak:
                fromKobo(estimatedMonthlyLeak),
        };
    });

    const needsAttention = rows.filter(
        (row) => row.status !== "ok",
    );

    const losingMoney = rows.filter(
        (row) => row.status === "loss",
    );

    const totalEstimatedMonthlyLeak =
        needsAttention.reduce(
            (total, row) => total + row.estimatedMonthlyLeak,
            0,
        );

    return {
        targetMargin: business.priceGuardTargetMargin,

        previousMonth: {
            year: period.year,
            month: period.month,
        },

        summary: {
            trackedProducts: rows.length,
            needsAttention: needsAttention.length,
            losingMoney: losingMoney.length,
            estimatedMonthlyLeak:
                Number(totalEstimatedMonthlyLeak.toFixed(2)),
        },

        products: rows,
    };
}



// ==========================================
// UPDATE PRICE GUARD TARGET MARGIN
// ==========================================

export async function updatePriceGuardSettings(
    businessId: string,
    actorUserId: string,
    input: UpdatePriceGuardSettingsInput,
) {
    return prisma.$transaction(async (tx) => {
        const business = await tx.business.findUnique({
            where: { id: businessId },
            select: {
                priceGuardTargetMargin: true,
            },
        });

        if (!business) {
            throw new PriceGuardSettingsNotFoundError();
        }

        const updatedBusiness = await tx.business.update({
            where: { id: businessId },
            data: {
                priceGuardTargetMargin: input.targetMargin,
            },
            select: {
                priceGuardTargetMargin: true,
            },
        });

        await tx.auditLog.create({
            data: {
                businessId,
                actorUserId,
                action: "PRICE_GUARD_TARGET_MARGIN_UPDATED",
                entityType: "Business",
                entityId: businessId,
                beforeJson: {
                    targetMargin: business.priceGuardTargetMargin,
                },
                afterJson: {
                    targetMargin: updatedBusiness.priceGuardTargetMargin,
                },
            },
        });

        return {
            targetMargin: updatedBusiness.priceGuardTargetMargin,
        };
    });
}



// ==========================================
// RECORD SUPPLIER COST CHANGE
// ==========================================

export async function recordSupplierCost(
    businessId: string,
    productId: string,
    actorUserId: string,
    input: RecordSupplierCostInput,
) {
    const newCostKobo = toKobo(input.cost);

    return prisma.$transaction(async (tx) => {
        const product = await tx.product.findFirst({
            where: {
                id: productId,
                businessId,
            },
            select: {
                id: true,
                name: true,
                costPriceKobo: true,
                sellingPriceKobo: true,
            },
        });

        if (!product) {
            throw new PriceGuardProductNotFoundError();
        }

        const previousCostKobo = product.costPriceKobo;

        if (previousCostKobo === newCostKobo) {
            throw new InvalidPriceGuardOperationError(
                "The new cost is the same as the current cost",
            );
        }

        const updateResult = await tx.product.updateMany({
            where: {
                id: product.id,
                businessId,
                costPriceKobo: previousCostKobo,
            },
            data: {
                costPriceKobo: newCostKobo,
            },
        });

        if (updateResult.count !== 1) {
            throw new InvalidPriceGuardOperationError(
                "The product cost changed while you were recording it. Refresh and try again.",
            );
        }

        const costHistory = await tx.productCostHistory.create({
            data: {
                businessId,
                productId: product.id,
                actorUserId,
                previousCostKobo,
                newCostKobo,
                supplierName: input.supplierName ?? null,
            },
        });

        await tx.auditLog.create({
            data: {
                businessId,
                actorUserId,
                action: "PRODUCT_SUPPLIER_COST_UPDATED",
                entityType: "Product",
                entityId: product.id,
                beforeJson: {
                    cost: previousCostKobo === null
                        ? null
                        : fromKobo(previousCostKobo),
                },
                afterJson: {
                    cost: fromKobo(newCostKobo),
                    supplierName: input.supplierName ?? null,
                },
            },
        });

        const margin = calculateMargin(
            product.sellingPriceKobo,
            newCostKobo,
        );

        return {
            productId: product.id,
            previousCost: previousCostKobo === null
                ? null
                : fromKobo(previousCostKobo),
            cost: fromKobo(newCostKobo),
            sellingPrice: fromKobo(product.sellingPriceKobo),
            margin: Number(margin.toFixed(2)),
            historyId: costHistory.id,
        };
    });
}



// ==========================================
// GET PRODUCT SUPPLIER COST HISTORY
// ==========================================

export async function getProductCostHistory(
    businessId: string,
    productId: string,
) {
    const product = await prisma.product.findFirst({
        where: {
            id: productId,
            businessId,
        },
        select: {
            id: true,
            name: true,
        },
    });

    if (!product) {
        throw new PriceGuardProductNotFoundError();
    }

    const history = await prisma.productCostHistory.findMany({
        where: {
            businessId,
            productId,
        },
        include: {
            actor: {
                select: {
                    id: true,
                    fullName: true,
                },
            },
        },
        orderBy: {
            createdAt: "desc",
        },
    });

    return {
        product: {
            id: product.id,
            name: product.name,
        },

        history: history.map((entry) => ({
            id: entry.id,
            previousCost: entry.previousCostKobo === null
                ? null
                : fromKobo(entry.previousCostKobo),
            newCost: fromKobo(entry.newCostKobo),
            supplierName: entry.supplierName,
            recordedBy: {
                id: entry.actor.id,
                name: entry.actor.fullName,
            },
            recordedAt: entry.createdAt,
        })),
    };
}




// ==========================================
// UPDATE PRODUCT SELLING PRICE
// ==========================================

export async function updateProductSellingPrice(
    businessId: string,
    productId: string,
    actorUserId: string,
    input: UpdateProductSellingPriceInput,
) {
    const newSellingPriceKobo = toKobo(input.sellingPrice);

    return prisma.$transaction(async (tx) => {
        const product = await tx.product.findFirst({
            where: {
                id: productId,
                businessId,
            },
            select: {
                id: true,
                name: true,
                costPriceKobo: true,
                sellingPriceKobo: true,
            },
        });

        if (!product) {
            throw new PriceGuardProductNotFoundError();
        }

        const previousSellingPriceKobo =
            product.sellingPriceKobo;

        const updateResult = await tx.product.updateMany({
            where: {
                id: product.id,
                businessId,
                sellingPriceKobo: previousSellingPriceKobo,
            },
            data: {
                sellingPriceKobo: newSellingPriceKobo,
            },
        });

        if (updateResult.count !== 1) {
            throw new InvalidPriceGuardOperationError(
                "The product selling price changed while you were updating it. Refresh and try again.",
            );
        }

        const updatedProduct = {
            id: product.id,
            sellingPriceKobo: newSellingPriceKobo,
            costPriceKobo: product.costPriceKobo,
        };

        await tx.auditLog.create({
            data: {
                businessId,
                actorUserId,
                action: "PRODUCT_SELLING_PRICE_UPDATED",
                entityType: "Product",
                entityId: product.id,
                beforeJson: {
                    sellingPrice: fromKobo(
                        previousSellingPriceKobo,
                    ),
                },
                afterJson: {
                    sellingPrice: fromKobo(
                        newSellingPriceKobo,
                    ),
                },
            },
        });

        const margin = updatedProduct.costPriceKobo === null
            ? null
            : calculateMargin(
                updatedProduct.sellingPriceKobo,
                updatedProduct.costPriceKobo,
            );

        const business = await tx.business.findUnique({
            where: { id: businessId },
            select: {
                priceGuardTargetMargin: true,
            },
        });

        if (!business) {
            throw new PriceGuardSettingsNotFoundError();
        }

        return {
            productId: updatedProduct.id,
            previousSellingPrice: fromKobo(
                previousSellingPriceKobo,
            ),
            sellingPrice: fromKobo(
                updatedProduct.sellingPriceKobo,
            ),
            margin: margin === null
                ? null
                : Number(margin.toFixed(2)),
            status: margin === null
                ? null
                : calculateStatus(
                    margin,
                    business.priceGuardTargetMargin,
                ),
        };
    });
}



// ==========================================
// APPLY ALL PRICE SUGGESTIONS
// ==========================================

export async function applyAllPriceSuggestions(
    businessId: string,
    actorUserId: string,
) {
    return prisma.$transaction(async (tx) => {
        const business = await tx.business.findUnique({
            where: { id: businessId },
            select: {
                priceGuardTargetMargin: true,
            },
        });

        if (!business) {
            throw new PriceGuardSettingsNotFoundError();
        }

        const products = await tx.product.findMany({
            where: {
                businessId,
                status: "ACTIVE",
                costPriceKobo: {
                    gt: 0n,
                },
            },
            select: {
                id: true,
                name: true,
                costPriceKobo: true,
                sellingPriceKobo: true,
            },
        });

        const updatedProducts = [];

        for (const product of products) {
            const cost = product.costPriceKobo!;

            const margin = calculateMargin(
                product.sellingPriceKobo,
                cost,
            );

            const status = calculateStatus(
                margin,
                business.priceGuardTargetMargin,
            );

            if (status === "ok") {
                continue;
            }

            const suggestedPrice = calculateSuggestedPrice(
                cost,
                business.priceGuardTargetMargin,
            );

            // Skip products whose suggested price is unchanged.
            if (suggestedPrice === product.sellingPriceKobo) {
                continue;
            }

            const updateResult = await tx.product.updateMany({
                where: {
                    id: product.id,
                    businessId,
                    status: "ACTIVE",
                    sellingPriceKobo: product.sellingPriceKobo,
                },
                data: {
                    sellingPriceKobo: suggestedPrice,
                },
            });

            if (updateResult.count !== 1) {
                throw new InvalidPriceGuardOperationError(
                    "A product selling price changed while bulk updates were being applied. No bulk changes were saved. Refresh and try again.",
                );
            }

            const updatedProduct = {
                id: product.id,
                name: product.name,
                sellingPriceKobo: suggestedPrice,
            };

            await tx.auditLog.create({
                data: {
                    businessId,
                    actorUserId,
                    action: "PRODUCT_SELLING_PRICE_UPDATED",
                    entityType: "Product",
                    entityId: product.id,
                    beforeJson: {
                        sellingPrice: fromKobo(
                            product.sellingPriceKobo,
                        ),
                        source: "PRICE_GUARD_BULK",
                    },
                    afterJson: {
                        sellingPrice: fromKobo(
                            suggestedPrice,
                        ),
                        source: "PRICE_GUARD_BULK",
                    },
                },
            });

            updatedProducts.push({
                productId: updatedProduct.id,
                name: updatedProduct.name,
                previousSellingPrice: fromKobo(
                    product.sellingPriceKobo,
                ),
                sellingPrice: fromKobo(
                    updatedProduct.sellingPriceKobo,
                ),
            });
        }

        return {
            targetMargin: business.priceGuardTargetMargin,
            updatedCount: updatedProducts.length,
            products: updatedProducts,
        };
    });
}

