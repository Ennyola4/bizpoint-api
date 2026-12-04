
import prisma from "../../config/prisma.js";
import type {
    CreateTransactionInput,
    GetTransactionsQuery,
    CreateTransactionCategoryInput,
    UpdateTransactionCategoryInput,
} from "./transaction.validator.js";

// ==========================================
// CUSTOM ERRORS
// ==========================================

export class TransactionCategoryConflictError extends Error {
    constructor() {
        super("A transaction category with this name and type already exists");
        this.name = "TransactionCategoryConflictError";
    }
}

export class InvalidTransactionCategoryError extends Error {
    constructor() {
        super(
            "Transaction category not found, inactive, or does not match transaction type",
        );
        this.name = "InvalidTransactionCategoryError";
    }
}

export class TransactionAlreadyReversedError extends Error {
    constructor() {
        super("This transaction has already been reversed");
        this.name = "TransactionAlreadyReversedError";
    }
}

export class TransactionReversalNotAllowedError extends Error {
    constructor(message = "This transaction cannot be reversed") {
        super(message);
        this.name = "TransactionReversalNotAllowedError";
    }
}

// ==========================================
// HELPERS
// ==========================================

function toKobo(amount: number): bigint {
    const kobo = Math.round(amount * 100);

    if (!Number.isSafeInteger(kobo) || kobo <= 0) {
        throw new Error("Invalid transaction amount");
    }

    return BigInt(kobo);
}

function formatTransaction<
    T extends {
        amountKobo: bigint;
        reversal?: { amountKobo: bigint } | null;
    },
>(transaction: T) {
    const { amountKobo, reversal, ...rest } = transaction;

    return {
        ...rest,

        ...(reversal !== undefined && {
            reversal: reversal
                ? {
                    ...reversal,
                    amount: Number(reversal.amountKobo) / 100,
                    amountKobo: reversal.amountKobo.toString(),
                }
                : null,
        }),

        amount: Number(amountKobo) / 100,
        amountKobo: amountKobo.toString(),
    };
}

function isPrismaError(error: unknown, code: string): boolean {
    return (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === code
    );
}

function getReversalType(
    type: string,
): "INCOME" | "EXPENSE" | "SALE_PAYMENT" | "REFUND" | null {
    switch (type) {
        case "INCOME":
            return "EXPENSE";

        case "EXPENSE":
            return "INCOME";

        case "SALE_PAYMENT":
            return "REFUND";

        case "REFUND":
            return "SALE_PAYMENT";

        case "DEBT_REPAYMENT":
            return null;

        default:
            return null;
    }
}

// ==========================================
// CREATE MANUAL TRANSACTION
// ==========================================

export async function createTransaction(
    businessId: string,
    actorUserId: string,
    input: CreateTransactionInput,
) {
    const amountKobo = toKobo(input.amount);

    if (input.categoryId) {
        const category = await prisma.transactionCategory.findFirst({
            where: {
                id: input.categoryId,
                businessId,
                type: input.type,
                isActive: true,
            },
        });

        if (!category) {
            throw new InvalidTransactionCategoryError();
        }
    }

    const transaction = await prisma.transaction.create({
        data: {
            businessId,
            actorUserId,
            categoryId: input.categoryId,
            type: input.type,
            paymentMethod: input.paymentMethod,
            amountKobo,
            description: input.description,
            reference: input.reference,
            transactionDate: input.transactionDate
                ? new Date(input.transactionDate)
                : new Date(),
        },
        include: {
            category: {
                select: {
                    id: true,
                    name: true,
                    type: true,
                },
            },
        },
    });

    return formatTransaction(transaction);
}

// ==========================================
// GET ALL TRANSACTIONS
// ==========================================

export async function getTransactions(
    businessId: string,
    query: GetTransactionsQuery,
) {
    const {
        type,
        paymentMethod,
        categoryId,
        startDate,
        endDate,
        page,
        limit,
    } = query;

    if (
        startDate &&
        endDate &&
        new Date(startDate).getTime() > new Date(endDate).getTime()
    ) {
        throw new Error("Start date cannot be later than end date");
    }

    const where = {
        businessId,
        ...(type && { type }),
        ...(paymentMethod && { paymentMethod }),
        ...(categoryId && { categoryId }),
        ...(startDate || endDate
            ? {
                transactionDate: {
                    ...(startDate && { gte: new Date(startDate) }),
                    ...(endDate && { lte: new Date(endDate) }),
                },
            }
            : {}),
    };

    const [transactions, total] = await prisma.$transaction([
        prisma.transaction.findMany({
            where,
            include: {
                category: {
                    select: {
                        id: true,
                        name: true,
                        type: true,
                    },
                },
            },
            orderBy: {
                transactionDate: "desc",
            },
            skip: (page - 1) * limit,
            take: limit,
        }),

        prisma.transaction.count({
            where,
        }),
    ]);

    return {
        transactions: transactions.map(formatTransaction),
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
}

// ==========================================
// GET ONE TRANSACTION
// ==========================================

export async function getTransactionById(
    businessId: string,
    transactionId: string,
) {
    const transaction = await prisma.transaction.findFirst({
        where: {
            id: transactionId,
            businessId,
        },
        include: {
            category: {
                select: {
                    id: true,
                    name: true,
                    type: true,
                },
            },
            reversal: {
                select: {
                    id: true,
                    type: true,
                    amountKobo: true,
                    transactionDate: true,
                },
            },
            reversalOf: {
                select: {
                    id: true,
                    type: true,
                    reversedAt: true,
                },
            },
        },
    });

    if (!transaction) {
        return null;
    }

    return formatTransaction(transaction);
}

// ==========================================
// REVERSE TRANSACTION
// ==========================================

export async function reverseTransaction(
    businessId: string,
    transactionId: string,
    actorUserId: string,
) {
    try {
        return await prisma.$transaction(async (tx) => {
            // Find the original transaction within this business.
            const original = await tx.transaction.findFirst({
                where: {
                    id: transactionId,
                    businessId,
                },
            });

            if (!original) {
                return null;
            }

            // Prevent reversal chains.
            if (original.reversalOfId) {
                throw new TransactionReversalNotAllowedError(
                    "A reversal transaction cannot itself be reversed",
                );
            }

            // Prevent reversing an already reversed transaction.
            if (original.reversedAt) {
                throw new TransactionAlreadyReversedError();
            }

            // Determine the opposite transaction type.
            const reversalType = getReversalType(original.type);

            if (!reversalType) {
                throw new TransactionReversalNotAllowedError(
                    "Debt repayment transactions cannot be reversed yet",
                );
            }

            // Atomically mark the original transaction as reversed.
            // The condition also protects against concurrent reversal requests.
            const updateResult = await tx.transaction.updateMany({
                where: {
                    id: original.id,
                    businessId,
                    reversedAt: null,
                    reversalOfId: null,
                },
                data: {
                    reversedAt: new Date(),
                },
            });

            if (updateResult.count === 0) {
                throw new TransactionAlreadyReversedError();
            }

            // Create the compensating transaction.
            const reversal = await tx.transaction.create({
                data: {
                    businessId,
                    actorUserId,
                    saleId: original.saleId,
                    reversalOfId: original.id,
                    type: reversalType,
                    paymentMethod: original.paymentMethod,
                    amountKobo: original.amountKobo,
                    description: `Reversal of transaction ${original.id}`,
                    reference: `REV-${original.id}`,
                    transactionDate: new Date(),
                },
                include: {
                    category: {
                        select: {
                            id: true,
                            name: true,
                            type: true,
                        },
                    },
                    reversalOf: {
                        select: {
                            id: true,
                            type: true,
                            reversedAt: true,
                        },
                    },
                },
            });

            return formatTransaction(reversal);
        });
    } catch (error) {
        // The unique database constraint protects against concurrent reversals.
        if (isPrismaError(error, "P2002")) {
            throw new TransactionAlreadyReversedError();
        }

        throw error;
    }
}

// ==========================================
// CREATE TRANSACTION CATEGORY
// ==========================================

export async function createTransactionCategory(
    businessId: string,
    input: CreateTransactionCategoryInput,
) {
    try {
        return await prisma.transactionCategory.create({
            data: {
                businessId,
                name: input.name,
                type: input.type,
            },
        });
    } catch (error) {
        if (isPrismaError(error, "P2002")) {
            throw new TransactionCategoryConflictError();
        }

        throw error;
    }
}

// ==========================================
// GET TRANSACTION CATEGORIES
// ==========================================

export async function getTransactionCategories(
    businessId: string,
) {
    return prisma.transactionCategory.findMany({
        where: {
            businessId,
        },
        orderBy: [
            {
                type: "asc",
            },
            {
                name: "asc",
            },
        ],
        include: {
            _count: {
                select: {
                    transactions: true,
                },
            },
        },
    });
}

// ==========================================
// GET ONE TRANSACTION CATEGORY
// ==========================================

export async function getTransactionCategoryById(
    businessId: string,
    categoryId: string,
) {
    return prisma.transactionCategory.findFirst({
        where: {
            id: categoryId,
            businessId,
        },
        include: {
            _count: {
                select: {
                    transactions: true,
                },
            },
        },
    });
}

// ==========================================
// UPDATE TRANSACTION CATEGORY
// ==========================================

export async function updateTransactionCategory(
    businessId: string,
    categoryId: string,
    input: UpdateTransactionCategoryInput,
) {
    try {
        const result = await prisma.transactionCategory.updateMany({
            where: {
                id: categoryId,
                businessId,
            },
            data: input,
        });

        if (result.count === 0) {
            return null;
        }

        return getTransactionCategoryById(businessId, categoryId);
    } catch (error) {
        if (isPrismaError(error, "P2002")) {
            throw new TransactionCategoryConflictError();
        }

        throw error;
    }
}

// ==========================================
// DEACTIVATE TRANSACTION CATEGORY
// ==========================================

export async function deactivateTransactionCategory(
    businessId: string,
    categoryId: string,
) {
    const result = await prisma.transactionCategory.updateMany({
        where: {
            id: categoryId,
            businessId,
        },
        data: {
            isActive: false,
        },
    });

    if (result.count === 0) {
        return null;
    }

    return getTransactionCategoryById(businessId, categoryId);
}
