
import { randomBytes } from "node:crypto";
import prisma from "../../config/prisma.js";
import type {
    CreateSaleInput,
    GetSalesQueryInput,
} from "./sales.validator.js";

// ==========================================
// CONSTANTS
// ==========================================

const MAX_STOCK_QUANTITY = 2_147_483_647;

// ==========================================
// ERRORS
// ==========================================

export class SaleProductNotFoundError extends Error {
    constructor() {
        super("One or more products were not found or are inactive");
        this.name = "SaleProductNotFoundError";
    }
}

export class InsufficientSaleStockError extends Error {
    constructor(
        public readonly productName: string,
        public readonly available: number,
        public readonly requested: number,
    ) {
        super(
            `Insufficient stock for ${productName}. Available: ${available}, requested: ${requested}`,
        );
        this.name = "InsufficientSaleStockError";
    }
}

export class SaleNotFoundError extends Error {
    constructor() {
        super("Sale not found");
        this.name = "SaleNotFoundError";
    }
}

// ==========================================
// HELPERS
// ==========================================

function koboToNaira(amount: bigint | null): number | null {
    return amount !== null ? Number(amount) / 100 : null;
}

function generateReceiptNumber(): string {
    const date = new Date();
    const datePart = [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0"),
    ].join("");

    const randomPart = randomBytes(4)
        .toString("hex")
        .toUpperCase();

    return `BIZ-${datePart}-${randomPart}`;
}


function formatSale<T extends {
    subtotalKobo: bigint;
    discountKobo: bigint;
    taxKobo: bigint;
    totalKobo: bigint;
    amountPaidKobo: bigint;
    balanceDueKobo: bigint;
    items?: Array<{
        unitPriceKobo: bigint;
        unitCostKobo: bigint | null;
        subtotalKobo: bigint;
    }>;
}>(sale: T) {
    const {
        subtotalKobo,
        discountKobo,
        taxKobo,
        totalKobo,
        amountPaidKobo,
        balanceDueKobo,
        items,
        ...saleData
    } = sale;

    return {
        ...saleData,
        subtotal: koboToNaira(subtotalKobo),
        discount: koboToNaira(discountKobo),
        tax: koboToNaira(taxKobo),
        total: koboToNaira(totalKobo),
        amountPaid: koboToNaira(amountPaidKobo),
        balanceDue: koboToNaira(balanceDueKobo),

        ...(items
            ? {
                items: items.map((item) => {
                    const {
                        unitPriceKobo,
                        unitCostKobo,
                        subtotalKobo: itemSubtotalKobo,
                        ...itemData
                    } = item;

                    return {
                        ...itemData,
                        unitPrice: koboToNaira(unitPriceKobo),
                        unitCost: koboToNaira(unitCostKobo),
                        subtotal: koboToNaira(itemSubtotalKobo),
                    };
                }),
            }
            : {}),
    };
}


// ==========================================
// CREATE SALE
// ==========================================

export async function createSale(
    businessId: string,
    cashierId: string,
    input: CreateSaleInput,
) {
    // Combine repeated product IDs into one sale item.
    const quantities = new Map<string, number>();

    for (const item of input.items) {
        const currentQuantity = quantities.get(item.productId) ?? 0;
        const newQuantity = currentQuantity + item.quantity;

        if (newQuantity > MAX_STOCK_QUANTITY) {
            throw new Error("Requested product quantity is too large");
        }

        quantities.set(item.productId, newQuantity);
    }

    return prisma.$transaction(async (tx) => {
        const productIds = Array.from(quantities.keys());

        // Retrieve all requested products belonging to this business.
        const products = await tx.product.findMany({
            where: {
                businessId,
                id: {
                    in: productIds,
                },
                status: "ACTIVE",
            },
        });

        if (products.length !== productIds.length) {
            throw new SaleProductNotFoundError();
        }

        // Prepare sale items using database prices.
        let subtotalKobo = BigInt(0);

        const saleItems = products.map((product) => {
            const quantity = quantities.get(product.id)!;

            const itemSubtotal =
                product.sellingPriceKobo * BigInt(quantity);

            subtotalKobo += itemSubtotal;

            return {
                productNameSnapshot: product.name,
                skuSnapshot: product.sku,
                unitPriceKobo: product.sellingPriceKobo,
                unitCostKobo: product.costPriceKobo,
                quantity,
                subtotalKobo: itemSubtotal,

                product: {
                    connect: {
                        businessId_id: {
                            businessId,
                            id: product.id,
                        },
                    },
                },
            };
        });

        // Initial version supports fully paid sales only.
        const discountKobo = BigInt(0);
        const taxKobo = BigInt(0);

        const totalKobo =
            subtotalKobo - discountKobo + taxKobo;

        const receiptNumber = generateReceiptNumber();

        // Create the sale and its historical item snapshots.
        const sale = await tx.sale.create({
            data: {
                businessId,
                cashierId,
                receiptNumber,
                paymentMethod: input.paymentMethod,
                status: "COMPLETED",

                subtotalKobo,
                discountKobo,
                taxKobo,
                totalKobo,

                amountPaidKobo: totalKobo,
                balanceDueKobo: BigInt(0),

                items: {
                    create: saleItems,
                },
            },
            include: {
                items: true,
                cashier: {
                    select: {
                        id: true,
                        fullName: true,
                        email: true,
                    },
                },
            },
        });

        await tx.transaction.create({
            data: {
                businessId,
                actorUserId: cashierId,
                saleId: sale.id,
                type: "SALE_PAYMENT",
                paymentMethod: input.paymentMethod,
                amountKobo: totalKobo,
                description: `Sale ${receiptNumber}`,
                reference: receiptNumber,
            },
        });

        // Deduct stock and record movements.
        // Any failure rolls back the entire sale transaction.
        for (const product of products) {
            const quantity = quantities.get(product.id)!;
            const previousStock = product.stockQuantity;
            const newStock = previousStock - quantity;

            // Atomically deduct stock only if sufficient stock remains.
            const updateResult = await tx.product.updateMany({
                where: {
                    id: product.id,
                    businessId,
                    status: "ACTIVE",
                    stockQuantity: {
                        gte: quantity,
                    },
                },
                data: {
                    stockQuantity: {
                        decrement: quantity,
                    },
                },
            });

            if (updateResult.count === 0) {
                const currentProduct = await tx.product.findFirst({
                    where: {
                        id: product.id,
                        businessId,
                    },
                    select: {
                        stockQuantity: true,
                    },
                });

                throw new InsufficientSaleStockError(
                    product.name,
                    currentProduct?.stockQuantity ?? 0,
                    quantity,
                );
            }

            await tx.stockMovement.create({
                data: {
                    businessId,
                    productId: product.id,
                    actorUserId: cashierId,
                    saleId: sale.id,

                    type: "REMOVE",
                    previousStock,
                    quantity,
                    newStock,

                    reason: `Sale ${receiptNumber}`,
                },
            });
        }

        return formatSale(sale);
    });
}

// ==========================================
// GET SALES
// ==========================================

export async function getSales(
    businessId: string,
    query: GetSalesQueryInput,
) {
    const {
        search,
        paymentMethod,
        status,
        startDate,
        endDate,
        page,
        limit,
    } = query;

    const where = {
        businessId,

        ...(paymentMethod ? { paymentMethod } : {}),
        ...(status ? { status } : {}),

        ...(search
            ? {
                receiptNumber: {
                    contains: search,
                    mode: "insensitive" as const,
                },
            }
            : {}),

        ...(startDate || endDate
            ? {
                createdAt: {
                    ...(startDate
                        ? { gte: new Date(startDate) }
                        : {}),
                    ...(endDate
                        ? { lte: new Date(endDate) }
                        : {}),
                },
            }
            : {}),
    };

    const [sales, total] = await prisma.$transaction([
        prisma.sale.findMany({
            where,
            include: {
                items: true,
                cashier: {
                    select: {
                        id: true,
                        fullName: true,
                    },
                },
            },
            orderBy: {
                createdAt: "desc",
            },
            skip: (page - 1) * limit,
            take: limit,
        }),

        prisma.sale.count({ where }),
    ]);

    return {
        sales: sales.map((sale) => formatSale(sale)),

        pagination: {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        },
    };
}

// ==========================================
// GET SALE BY ID
// ==========================================

export async function getSaleById(
    businessId: string,
    saleId: string,
) {
    const sale = await prisma.sale.findFirst({
        where: {
            id: saleId,
            businessId,
        },
        include: {
            items: true,
            cashier: {
                select: {
                    id: true,
                    fullName: true,
                    email: true,
                },
            },
            stockMovements: {
                orderBy: {
                    createdAt: "desc",
                },
            },
        },
    });

    if (!sale) {
        throw new SaleNotFoundError();
    }

    return formatSale(sale);
}
