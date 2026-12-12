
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

export class SaleCustomerNotFoundError extends Error {
    constructor() {
        super("Customer not found");
        this.name = "SaleCustomerNotFoundError";
    }
}

export class SaleCustomerInactiveError extends Error {
    constructor() {
        super("This customer is inactive and cannot make new purchases");
        this.name = "SaleCustomerInactiveError";
    }
}

export class SaleCreditLimitExceededError extends Error {
    constructor(
        public readonly availableCreditKobo: bigint,
        public readonly requestedCreditKobo: bigint,
    ) {
        super("This sale exceeds the customer's available credit limit");
        this.name = "SaleCreditLimitExceededError";
    }
}

export class SaleDueDateRequiredError extends Error {
    constructor() {
        super("A due date is required for credit sales");
        this.name = "SaleDueDateRequiredError";
    }
}

export class WalkInCreditNotAllowedError extends Error {
    constructor() {
        super("A customer must be selected for an unpaid or partially paid sale");
        this.name = "WalkInCreditNotAllowedError";
    }
}

export class SalePaymentAmountExceededError extends Error {
    constructor() {
        super("Immediate payment cannot exceed the remaining sale amount after account balance application");
        this.name = "SalePaymentAmountExceededError";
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
        // ------------------------------------------
        // 1. LOCK AND VALIDATE CUSTOMER
        // ------------------------------------------

        let customer: {
            id: string;
            isActive: boolean;
            creditLimitKobo: bigint;
            accountBalanceKobo: bigint;
        } | null = null;

        if (input.customerId) {
            // Lock this customer's database row.
            // Other sale operations for this customer must wait
            // until this transaction finishes.
            const lockedCustomers = await tx.$queryRaw<
                Array<{ id: string }>
            >`
                SELECT id
                FROM customers
                WHERE "businessId" = ${businessId}::uuid
                  AND id = ${input.customerId}::uuid
                FOR UPDATE
            `;

            if (lockedCustomers.length === 0) {
                throw new SaleCustomerNotFoundError();
            }

            customer = await tx.customer.findFirst({
                where: {
                    id: input.customerId,
                    businessId,
                },
                select: {
                    id: true,
                    isActive: true,
                    creditLimitKobo: true,
                    accountBalanceKobo: true,
                },
            });

            if (!customer) {
                throw new SaleCustomerNotFoundError();
            }

            if (!customer.isActive) {
                throw new SaleCustomerInactiveError();
            }
        }

        // ------------------------------------------
        // 2. RETRIEVE PRODUCTS
        // ------------------------------------------

        const productIds = Array.from(quantities.keys());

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

        // ------------------------------------------
        // 3. CALCULATE SALE TOTAL
        // ------------------------------------------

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

        const discountKobo = BigInt(0);
        const taxKobo = BigInt(0);

        const totalKobo =
            subtotalKobo - discountKobo + taxKobo;

        // ------------------------------------------
        // 4. APPLY CUSTOMER ACCOUNT BALANCE
        // ------------------------------------------

        let accountBalanceAppliedKobo = BigInt(0);

        if (customer) {
            accountBalanceAppliedKobo =
                customer.accountBalanceKobo < totalKobo
                    ? customer.accountBalanceKobo
                    : totalKobo;
        }

        const remainingAfterAccountKobo =
            totalKobo - accountBalanceAppliedKobo;

        // ------------------------------------------
        // 5. VALIDATE IMMEDIATE PAYMENT
        // ------------------------------------------

        const immediatePaymentKobo =
            input.paymentAmount !== undefined
                ? BigInt(Math.round(input.paymentAmount * 100))
                : BigInt(0);

        if (immediatePaymentKobo > remainingAfterAccountKobo) {
            throw new SalePaymentAmountExceededError();
        }

        const amountPaidKobo =
            accountBalanceAppliedKobo + immediatePaymentKobo;

        const balanceDueKobo =
            totalKobo - amountPaidKobo;

        // ------------------------------------------
        // 6. VALIDATE CREDIT AND DUE DATE
        // ------------------------------------------

        if (balanceDueKobo > BigInt(0)) {
            if (!customer) {
                throw new WalkInCreditNotAllowedError();
            }

            if (!input.dueDate) {
                throw new SaleDueDateRequiredError();
            }

            // Include existing outstanding credit sales.
            const existingDebt = await tx.sale.aggregate({
                where: {
                    businessId,
                    customerId: customer.id,
                    balanceDueKobo: {
                        gt: BigInt(0),
                    },
                    status: "COMPLETED",
                },
                _sum: {
                    balanceDueKobo: true,
                },
            });

            const existingDebtKobo =
                existingDebt._sum.balanceDueKobo ?? BigInt(0);

            const availableCreditKobo =
                customer.creditLimitKobo > existingDebtKobo
                    ? customer.creditLimitKobo - existingDebtKobo
                    : BigInt(0);

            if (balanceDueKobo > availableCreditKobo) {
                throw new SaleCreditLimitExceededError(
                    availableCreditKobo,
                    balanceDueKobo,
                );
            }
        }

        // ------------------------------------------
        // 7. DETERMINE PAYMENT STATUS
        // ------------------------------------------

        const paymentStatus =
            balanceDueKobo === BigInt(0)
                ? "PAID"
                : amountPaidKobo === BigInt(0)
                    ? "UNPAID"
                    : "PARTIALLY_PAID";

        const dueDate =
            balanceDueKobo > BigInt(0) && input.dueDate
                ? new Date(input.dueDate)
                : null;

        const receiptNumber = generateReceiptNumber();

        // ------------------------------------------
        // 8. CREATE SALE
        // ------------------------------------------

        const sale = await tx.sale.create({
            data: {
                businessId,
                cashierId,
                customerId: customer?.id ?? null,
                receiptNumber,

                paymentMethod:
                    immediatePaymentKobo > BigInt(0)
                        ? input.paymentMethod!
                        : null,

                status: "COMPLETED",
                paymentStatus,
                dueDate,

                subtotalKobo,
                discountKobo,
                taxKobo,
                totalKobo,

                amountPaidKobo,
                balanceDueKobo,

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

        // ------------------------------------------
        // 9. RECORD ACCOUNT BALANCE APPLICATION
        // ------------------------------------------

        if (
            customer &&
            accountBalanceAppliedKobo > BigInt(0)
        ) {
            const updateResult = await tx.customer.updateMany({
                where: {
                    id: customer.id,
                    businessId,
                    accountBalanceKobo: {
                        gte: accountBalanceAppliedKobo,
                    },
                },
                data: {
                    accountBalanceKobo: {
                        decrement: accountBalanceAppliedKobo,
                    },
                },
            });

            if (updateResult.count !== 1) {
                throw new Error(
                    "Customer account balance changed unexpectedly. Please retry the sale.",
                );
            }

            const newBalanceKobo =
                customer.accountBalanceKobo -
                accountBalanceAppliedKobo;

            await tx.customerAccountMovement.create({
                data: {
                    businessId,
                    customerId: customer.id,
                    actorUserId: cashierId,

                    type: "SALE_APPLICATION",
                    amountKobo: accountBalanceAppliedKobo,

                    previousBalanceKobo:
                        customer.accountBalanceKobo,

                    newBalanceKobo,

                    reason: `Applied to sale ${receiptNumber}`,
                    saleId: sale.id,
                },
            });
        }

        // ------------------------------------------
        // 10. RECORD IMMEDIATE PAYMENT
        // ------------------------------------------

        if (immediatePaymentKobo > BigInt(0)) {
            await tx.transaction.create({
                data: {
                    businessId,
                    actorUserId: cashierId,
                    saleId: sale.id,

                    type: "SALE_PAYMENT",
                    paymentMethod: input.paymentMethod!,

                    amountKobo: immediatePaymentKobo,

                    description: `Sale ${receiptNumber}`,
                    reference: receiptNumber,
                },
            });
        }

        // ------------------------------------------
        // 11. DEDUCT STOCK AND RECORD MOVEMENTS
        // ------------------------------------------

        for (const product of products) {
            const quantity = quantities.get(product.id)!;
            const previousStock = product.stockQuantity;
            const newStock = previousStock - quantity;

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
