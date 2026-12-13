
import prisma from "../../config/prisma.js";
import type { CreateDebtRepaymentInput } from "./debt-repayment.validator.js";

// ==========================================
// CUSTOM ERRORS
// ==========================================

export class DebtRepaymentCustomerNotFoundError extends Error {
    constructor() {
        super("Customer not found");
        this.name = "DebtRepaymentCustomerNotFoundError";
    }
}

export class NoOutstandingDebtError extends Error {
    constructor() {
        super("This customer has no outstanding debt");
        this.name = "NoOutstandingDebtError";
    }
}

export class DebtRepaymentAmountInvalidError extends Error {
    constructor() {
        super("Repayment amount is invalid");
        this.name = "DebtRepaymentAmountInvalidError";
    }
}

export class DebtRepaymentAlreadyReversedError extends Error {
    constructor() {
        super("This debt repayment has already been reversed");
        this.name = "DebtRepaymentAlreadyReversedError";
    }
}

export class DebtRepaymentReversalNotAllowedError extends Error {
    constructor(message = "This debt repayment cannot be reversed") {
        super(message);
        this.name = "DebtRepaymentReversalNotAllowedError";
    }
}

export class DebtRepaymentExcessCreditAlreadySpentError extends Error {
    constructor() {
        super(
            "This repayment created customer account credit that has already been spent. The repayment cannot be reversed.",
        );
        this.name = "DebtRepaymentExcessCreditAlreadySpentError";
    }
}

// ==========================================
// HELPERS
// ==========================================

function toKobo(amount: number): bigint {
    const kobo = Math.round(amount * 100);

    if (!Number.isSafeInteger(kobo) || kobo <= 0) {
        throw new DebtRepaymentAmountInvalidError();
    }

    return BigInt(kobo);
}

function koboToNaira(amount: bigint): number {
    return Number(amount) / 100;
}

// ==========================================
// RECORD DEBT REPAYMENT
// ==========================================

export async function createDebtRepayment(
    businessId: string,
    customerId: string,
    actorUserId: string,
    input: CreateDebtRepaymentInput,
) {
    const paymentComponents = input.payments.map((payment) => ({
        paymentMethod: payment.paymentMethod,
        amountKobo: toKobo(payment.amount),
    }));

    const totalKobo = paymentComponents.reduce(
        (total, payment) => total + payment.amountKobo,
        BigInt(0),
    );

    if (totalKobo <= BigInt(0)) {
        throw new DebtRepaymentAmountInvalidError();
    }

    return prisma.$transaction(async (tx) => {
        // ------------------------------------------
        // 1. LOCK CUSTOMER ROW
        // ------------------------------------------

        const lockedCustomers = await tx.$queryRaw<
            Array<{ id: string }>
        >`
            SELECT id
            FROM customers
            WHERE "businessId" = ${businessId}::uuid
              AND id = ${customerId}::uuid
            FOR UPDATE
        `;

        if (lockedCustomers.length === 0) {
            throw new DebtRepaymentCustomerNotFoundError();
        }

        const customer = await tx.customer.findFirst({
            where: {
                id: customerId,
                businessId,
            },
            select: {
                id: true,
                name: true,
                accountBalanceKobo: true,
            },
        });

        if (!customer) {
            throw new DebtRepaymentCustomerNotFoundError();
        }

        // ------------------------------------------
        // 2. FETCH OUTSTANDING SALES (FIFO)
        // ------------------------------------------

        const outstandingSales = await tx.sale.findMany({
            where: {
                businessId,
                customerId,
                status: "COMPLETED",
                balanceDueKobo: {
                    gt: BigInt(0),
                },
            },
            orderBy: [
                { createdAt: "asc" },
                { id: "asc" },
            ],
            select: {
                id: true,
                receiptNumber: true,
                totalKobo: true,
                amountPaidKobo: true,
                balanceDueKobo: true,
            },
        });

        // ------------------------------------------
        // 3. CREATE FINANCIAL TRANSACTION
        // ------------------------------------------

        const paymentMethod =
            paymentComponents.length === 1
                ? paymentComponents[0].paymentMethod
                : "OTHER";

        const transaction = await tx.transaction.create({
            data: {
                businessId,
                actorUserId,
                type: "DEBT_REPAYMENT",
                paymentMethod,
                amountKobo: totalKobo,
                description: `Debt repayment from ${customer.name}`,
            },
        });

        // ------------------------------------------
        // 4. CREATE REPAYMENT RECORD
        // ------------------------------------------

        const repayment = await tx.debtRepayment.create({
            data: {
                businessId,
                customerId,
                actorUserId,
                transactionId: transaction.id,
                amountKobo: totalKobo,
                status: "COMPLETED",
            },
        });

        // ------------------------------------------
        // 5. RECORD PAYMENT COMPONENTS
        // ------------------------------------------

        await tx.debtRepaymentPayment.createMany({
            data: paymentComponents.map((payment) => ({
                businessId,
                repaymentId: repayment.id,
                paymentMethod: payment.paymentMethod,
                amountKobo: payment.amountKobo,
            })),
        });

        // ------------------------------------------
        // 6. ALLOCATE REPAYMENT USING FIFO
        // ------------------------------------------

        let remainingKobo = totalKobo;

        const allocations: Array<{
            saleId: string;
            receiptNumber: string;
            amountKobo: bigint;
            newAmountPaidKobo: bigint;
            newBalanceDueKobo: bigint;
            paymentStatus: "PAID" | "PARTIALLY_PAID" | "UNPAID";
        }> = [];

        for (const sale of outstandingSales) {
            if (remainingKobo <= BigInt(0)) {
                break;
            }

            const allocatedKobo =
                remainingKobo < sale.balanceDueKobo
                    ? remainingKobo
                    : sale.balanceDueKobo;

            const newAmountPaidKobo =
                sale.amountPaidKobo + allocatedKobo;

            const newBalanceDueKobo =
                sale.balanceDueKobo - allocatedKobo;

            const paymentStatus =
                newBalanceDueKobo === BigInt(0)
                    ? "PAID"
                    : newAmountPaidKobo === BigInt(0)
                        ? "UNPAID"
                        : "PARTIALLY_PAID";

            const updated = await tx.sale.updateMany({
                where: {
                    id: sale.id,
                    businessId,
                    customerId,
                    status: "COMPLETED",
                    balanceDueKobo: {
                        gte: allocatedKobo,
                    },
                },
                data: {
                    amountPaidKobo: {
                        increment: allocatedKobo,
                    },
                    balanceDueKobo: {
                        decrement: allocatedKobo,
                    },
                    paymentStatus,
                },
            });

            if (updated.count !== 1) {
                throw new Error(
                    "Sale balance changed during repayment. Please retry.",
                );
            }

            await tx.debtRepaymentAllocation.create({
                data: {
                    businessId,
                    repaymentId: repayment.id,
                    saleId: sale.id,
                    amountKobo: allocatedKobo,
                },
            });

            allocations.push({
                saleId: sale.id,
                receiptNumber: sale.receiptNumber,
                amountKobo: allocatedKobo,
                newAmountPaidKobo,
                newBalanceDueKobo,
                paymentStatus,
            });

            remainingKobo -= allocatedKobo;
        }

        // ------------------------------------------
        // 7. STORE EXCESS AS CUSTOMER ACCOUNT CREDIT
        // ------------------------------------------

        let excessCreditKobo = BigInt(0);

        if (remainingKobo > BigInt(0)) {
            excessCreditKobo = remainingKobo;

            const previousBalanceKobo =
                customer.accountBalanceKobo;

            const newBalanceKobo =
                previousBalanceKobo + excessCreditKobo;

            await tx.customer.update({
                where: {
                    id: customerId,
                    businessId,
                },
                data: {
                    accountBalanceKobo: newBalanceKobo,
                },
            });

            await tx.customerAccountMovement.create({
                data: {
                    businessId,
                    customerId,
                    actorUserId,
                    type: "EXCESS_REPAYMENT",
                    amountKobo: excessCreditKobo,
                    previousBalanceKobo,
                    newBalanceKobo,
                    reason: "Excess debt repayment retained as customer account credit",
                    debtRepaymentId: repayment.id,
                },
            });
        }

        // ------------------------------------------
        // 8. RETURN REPAYMENT SUMMARY
        // ------------------------------------------

        return {
            id: repayment.id,
            businessId,
            customerId,
            customerName: customer.name,
            transactionId: transaction.id,
            amount: koboToNaira(totalKobo),
            amountKobo: totalKobo.toString(),
            status: repayment.status,

            payments: paymentComponents.map((payment) => ({
                paymentMethod: payment.paymentMethod,
                amount: koboToNaira(payment.amountKobo),
                amountKobo: payment.amountKobo.toString(),
            })),

            allocations: allocations.map((allocation) => ({
                saleId: allocation.saleId,
                receiptNumber: allocation.receiptNumber,
                amount: koboToNaira(allocation.amountKobo),
                amountKobo: allocation.amountKobo.toString(),
                newAmountPaid: koboToNaira(
                    allocation.newAmountPaidKobo,
                ),
                newBalanceDue: koboToNaira(
                    allocation.newBalanceDueKobo,
                ),
                paymentStatus: allocation.paymentStatus,
            })),

            excessCredit: koboToNaira(excessCreditKobo),
            excessCreditKobo: excessCreditKobo.toString(),
        };
    });
}



// ==========================================
// GET CUSTOMER DEBT REPAYMENT HISTORY
// ==========================================

export async function getCustomerDebtRepayments(
    businessId: string,
    customerId: string,
) {
    const customer = await prisma.customer.findFirst({
        where: {
            id: customerId,
            businessId,
        },
        select: {
            id: true,
        },
    });

    if (!customer) {
        throw new DebtRepaymentCustomerNotFoundError();
    }

    const repayments = await prisma.debtRepayment.findMany({
        where: {
            businessId,
            customerId,
        },
        orderBy: [
            { createdAt: "desc" },
            { id: "desc" },
        ],
        include: {
            payments: {
                orderBy: {
                    createdAt: "asc",
                },
            },
            allocations: {
                include: {
                    sale: {
                        select: {
                            id: true,
                            receiptNumber: true,
                            totalKobo: true,
                        },
                    },
                },
                orderBy: {
                    createdAt: "asc",
                },
            },
            transaction: {
                select: {
                    id: true,
                    type: true,
                    paymentMethod: true,
                    amountKobo: true,
                    description: true,
                    transactionDate: true,
                    reversedAt: true,
                    reversal: {
                        select: {
                            id: true,
                            type: true,
                            amountKobo: true,
                            description: true,
                            transactionDate: true,
                        },
                    },
                },
            },
            accountMovements: {
                where: {
                    type: "EXCESS_REPAYMENT",
                },
                select: {
                    id: true,
                    amountKobo: true,
                    previousBalanceKobo: true,
                    newBalanceKobo: true,
                    createdAt: true,
                },
            },
        },
    });

    return repayments.map((repayment) => ({
        id: repayment.id,
        businessId: repayment.businessId,
        customerId: repayment.customerId,

        transactionId: repayment.transactionId,

        amount: koboToNaira(repayment.amountKobo),
        amountKobo: repayment.amountKobo.toString(),

        status: repayment.status,
        createdAt: repayment.createdAt,

        payments: repayment.payments.map((payment) => ({
            id: payment.id,
            paymentMethod: payment.paymentMethod,
            amount: koboToNaira(payment.amountKobo),
            amountKobo: payment.amountKobo.toString(),
        })),

        allocations: repayment.allocations.map((allocation) => ({
            saleId: allocation.sale.id,
            receiptNumber: allocation.sale.receiptNumber,
            saleTotal: koboToNaira(allocation.sale.totalKobo),
            amount: koboToNaira(allocation.amountKobo),
            amountKobo: allocation.amountKobo.toString(),
        })),

        excessCredit: repayment.accountMovements.reduce(
            (total, movement) => total + movement.amountKobo,
            BigInt(0),
        ).toString(),

        excessCreditAmount: koboToNaira(
            repayment.accountMovements.reduce(
                (total, movement) => total + movement.amountKobo,
                BigInt(0),
            ),
        ),

        excessCreditMovements: repayment.accountMovements.map(
            (movement) => ({
                id: movement.id,
                amount: koboToNaira(movement.amountKobo),
                amountKobo: movement.amountKobo.toString(),
                previousBalance: koboToNaira(
                    movement.previousBalanceKobo,
                ),
                newBalance: koboToNaira(
                    movement.newBalanceKobo,
                ),
                createdAt: movement.createdAt,
            }),
        ),

        transaction: {
            id: repayment.transaction.id,
            type: repayment.transaction.type,
            paymentMethod: repayment.transaction.paymentMethod,
            description: repayment.transaction.description,
            transactionDate: repayment.transaction.transactionDate,

            amount: koboToNaira(
                repayment.transaction.amountKobo,
            ),
            amountKobo: repayment.transaction.amountKobo.toString(),

            reversedAt: repayment.transaction.reversedAt,

            reversal: repayment.transaction.reversal
                ? {
                    id: repayment.transaction.reversal.id,
                    type: repayment.transaction.reversal.type,
                    description: repayment.transaction.reversal.description,
                    transactionDate:
                        repayment.transaction.reversal.transactionDate,
                    amount: koboToNaira(
                        repayment.transaction.reversal.amountKobo,
                    ),
                    amountKobo:
                        repayment.transaction.reversal.amountKobo.toString(),
                }
                : null,
        },
    }));
}


// ==========================================
// REVERSE DEBT REPAYMENT
// ==========================================

export async function reverseDebtRepayment(
    businessId: string,
    customerId: string,
    repaymentId: string,
    actorUserId: string,
) {
    return prisma.$transaction(async (tx) => {
        // 1. Lock customer row to prevent concurrent financial changes
        const lockedCustomers = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id
            FROM customers
            WHERE "businessId" = ${businessId}::uuid
              AND id = ${customerId}::uuid
            FOR UPDATE
        `;

        if (lockedCustomers.length === 0) {
            throw new DebtRepaymentCustomerNotFoundError();
        }

        const customer = await tx.customer.findFirst({
            where: { id: customerId, businessId },
            select: {
                id: true,
                accountBalanceKobo: true,
            },
        });

        if (!customer) {
            throw new DebtRepaymentCustomerNotFoundError();
        }

        // 2. Retrieve repayment and its financial records
        const repayment = await tx.debtRepayment.findFirst({
            where: {
                id: repaymentId,
                businessId,
                customerId,
            },
            include: {
                transaction: true,
                allocations: true,
                accountMovements: {
                    where: { type: "EXCESS_REPAYMENT" },
                },
            },
        });

        if (!repayment) {
            throw new DebtRepaymentCustomerNotFoundError();
        }

        if (repayment.status === "REVERSED") {
            throw new DebtRepaymentAlreadyReversedError();
        }

        if (
            repayment.status !== "COMPLETED" ||
            repayment.transaction.type !== "DEBT_REPAYMENT" ||
            repayment.transaction.reversedAt !== null ||
            repayment.transaction.reversalOfId !== null
        ) {
            throw new DebtRepaymentReversalNotAllowedError();
        }

        // 3. Restore the outstanding balances on the original sales
        const restoredSales: Array<{
            saleId: string;
            receiptNumber: string;
            restoredAmount: number;
            newAmountPaid: number;
            newBalanceDue: number;
            paymentStatus: string;
        }> = [];

        for (const allocation of repayment.allocations) {
            const sale = await tx.sale.findFirst({
                where: {
                    id: allocation.saleId,
                    businessId,
                    customerId,
                    status: "COMPLETED",
                },
                select: {
                    id: true,
                    receiptNumber: true,
                    totalKobo: true,
                    amountPaidKobo: true,
                    balanceDueKobo: true,
                },
            });

            if (!sale) {
                throw new DebtRepaymentReversalNotAllowedError(
                    "An allocated sale could not be found. Repayment reversal is blocked.",
                );
            }

            const newAmountPaidKobo =
                sale.amountPaidKobo - allocation.amountKobo;

            const newBalanceDueKobo =
                sale.balanceDueKobo + allocation.amountKobo;

            if (
                newAmountPaidKobo < BigInt(0) ||
                newBalanceDueKobo > sale.totalKobo
            ) {
                throw new DebtRepaymentReversalNotAllowedError(
                    "The sale balance is inconsistent. Repayment reversal is blocked.",
                );
            }

            const paymentStatus =
                newBalanceDueKobo === BigInt(0)
                    ? "PAID"
                    : newAmountPaidKobo === BigInt(0)
                        ? "UNPAID"
                        : "PARTIALLY_PAID";

            const updated = await tx.sale.updateMany({
                where: {
                    id: sale.id,
                    businessId,
                    customerId,
                    status: "COMPLETED",
                    amountPaidKobo: { gte: allocation.amountKobo },
                    balanceDueKobo: {
                        lte: sale.totalKobo - allocation.amountKobo,
                    },
                },
                data: {
                    amountPaidKobo: newAmountPaidKobo,
                    balanceDueKobo: newBalanceDueKobo,
                    paymentStatus,
                },
            });

            if (updated.count !== 1) {
                throw new DebtRepaymentReversalNotAllowedError(
                    "The sale balance changed during reversal. Please retry.",
                );
            }

            restoredSales.push({
                saleId: sale.id,
                receiptNumber: sale.receiptNumber,
                restoredAmount: koboToNaira(allocation.amountKobo),
                newAmountPaid: koboToNaira(newAmountPaidKobo),
                newBalanceDue: koboToNaira(newBalanceDueKobo),
                paymentStatus,
            });
        }

        // 4. Check whether any excess repayment credit has already been spent
        const excessMovements = repayment.accountMovements;

        if (excessMovements.length > 0) {
            const allCustomerMovements =
                await tx.customerAccountMovement.findMany({
                    where: {
                        businessId,
                        customerId,
                    },
                    orderBy: [
                        { createdAt: "asc" },
                        { id: "asc" },
                    ],
                    select: {
                        id: true,
                        amountKobo: true,
                        previousBalanceKobo: true,
                        newBalanceKobo: true,
                        createdAt: true,
                        reversalOfId: true,
                    },
                });

            for (const targetMovement of excessMovements) {
                if (targetMovement.customerId !== customerId) {
                    throw new DebtRepaymentReversalNotAllowedError(
                        "The excess credit belongs to another customer. Reversal is blocked.",
                    );
                }

                const alreadyReversed =
                    await tx.customerAccountMovement.findFirst({
                        where: {
                            businessId,
                            reversalOfId: targetMovement.id,
                        },
                        select: { id: true },
                    });

                if (alreadyReversed) {
                    throw new DebtRepaymentAlreadyReversedError();
                }

                const targetIndex = allCustomerMovements.findIndex(
                    (movement) => movement.id === targetMovement.id,
                );

                if (targetIndex === -1) {
                    throw new DebtRepaymentReversalNotAllowedError(
                        "The excess credit movement could not be found. Reversal is blocked.",
                    );
                }

                // Treat the previous balance as older credit.
                // Later debits consume older credit before newer credit.
                const creditLots: Array<{
                    id: string;
                    remainingKobo: bigint;
                    isTarget: boolean;
                }> = [];

                if (targetMovement.previousBalanceKobo > BigInt(0)) {
                    creditLots.push({
                        id: "previous-balance",
                        remainingKobo: targetMovement.previousBalanceKobo,
                        isTarget: false,
                    });
                }

                creditLots.push({
                    id: targetMovement.id,
                    remainingKobo: targetMovement.amountKobo,
                    isTarget: true,
                });

                for (
                    let i = targetIndex + 1;
                    i < allCustomerMovements.length;
                    i++
                ) {
                    const movement = allCustomerMovements[i];

                    const deltaKobo =
                        movement.newBalanceKobo -
                        movement.previousBalanceKobo;

                    // A later credit adds a new credit lot.
                    if (deltaKobo > BigInt(0)) {
                        creditLots.push({
                            id: movement.id,
                            remainingKobo: deltaKobo,
                            isTarget: false,
                        });

                        continue;
                    }

                    // A later debit consumes credit FIFO.
                    if (deltaKobo < BigInt(0)) {
                        let debitRemaining = -deltaKobo;

                        for (const lot of creditLots) {
                            if (debitRemaining <= BigInt(0)) {
                                break;
                            }

                            const consumed =
                                lot.remainingKobo < debitRemaining
                                    ? lot.remainingKobo
                                    : debitRemaining;

                            lot.remainingKobo -= consumed;
                            debitRemaining -= consumed;

                            if (lot.isTarget && consumed > BigInt(0)) {
                                throw new DebtRepaymentExcessCreditAlreadySpentError();
                            }
                        }

                        if (debitRemaining > BigInt(0)) {
                            throw new DebtRepaymentReversalNotAllowedError(
                                "Customer account movement history is inconsistent. Reversal is blocked.",
                            );
                        }
                    }
                }

                const targetLot = creditLots.find(
                    (lot) => lot.isTarget,
                );

                if (
                    !targetLot ||
                    targetLot.remainingKobo !== targetMovement.amountKobo
                ) {
                    throw new DebtRepaymentExcessCreditAlreadySpentError();
                }
            }

            const totalExcessCreditKobo = excessMovements.reduce(
                (total, movement) => total + movement.amountKobo,
                BigInt(0),
            );

            if (customer.accountBalanceKobo < totalExcessCreditKobo) {
                throw new DebtRepaymentExcessCreditAlreadySpentError();
            }

            const newAccountBalanceKobo =
                customer.accountBalanceKobo - totalExcessCreditKobo;

            const updatedCustomer = await tx.customer.updateMany({
                where: {
                    id: customerId,
                    businessId,
                    accountBalanceKobo: {
                        gte: totalExcessCreditKobo,
                    },
                },
                data: {
                    accountBalanceKobo: newAccountBalanceKobo,
                },
            });

            if (updatedCustomer.count !== 1) {
                throw new DebtRepaymentExcessCreditAlreadySpentError();
            }

            // Record a permanent compensating movement for each excess credit.
            let previousBalanceKobo = customer.accountBalanceKobo;

            for (const movement of excessMovements) {
                const newBalanceKobo =
                    previousBalanceKobo - movement.amountKobo;

                await tx.customerAccountMovement.create({
                    data: {
                        businessId,
                        customerId,
                        actorUserId,
                        type: "REPAYMENT_REVERSAL",
                        amountKobo: movement.amountKobo,
                        previousBalanceKobo,
                        newBalanceKobo,
                        reason: `Reversal of excess credit from debt repayment ${repayment.id}`,
                        debtRepaymentId: repayment.id,
                        reversalOfId: movement.id,
                    },
                });

                previousBalanceKobo = newBalanceKobo;
            }
        }

        // 5. Mark the original transaction as reversed
        const markedTransaction = await tx.transaction.updateMany({
            where: {
                id: repayment.transactionId,
                businessId,
                type: "DEBT_REPAYMENT",
                reversedAt: null,
                reversalOfId: null,
            },
            data: {
                reversedAt: new Date(),
            },
        });

        if (markedTransaction.count !== 1) {
            throw new DebtRepaymentAlreadyReversedError();
        }

        // 6. Create the compensating REFUND transaction
        const reversalTransaction = await tx.transaction.create({
            data: {
                businessId,
                actorUserId,
                type: "REFUND",
                paymentMethod: repayment.transaction.paymentMethod,
                amountKobo: repayment.amountKobo,
                description: `Reversal of debt repayment ${repayment.id}`,
                reversalOfId: repayment.transaction.id,
            },
        });

        // 7. Mark the repayment as reversed
        const updatedRepayment = await tx.debtRepayment.updateMany({
            where: {
                id: repayment.id,
                businessId,
                customerId,
                status: "COMPLETED",
            },
            data: {
                status: "REVERSED",
            },
        });

        if (updatedRepayment.count !== 1) {
            throw new DebtRepaymentAlreadyReversedError();
        }

        // 8. Return reversal summary
        const reversedExcessCreditKobo = excessMovements.reduce(
            (total, movement) => total + movement.amountKobo,
            BigInt(0),
        );

        return {
            repaymentId: repayment.id,
            customerId,
            originalTransactionId: repayment.transactionId,
            reversalTransactionId: reversalTransaction.id,
            amount: koboToNaira(repayment.amountKobo),
            amountKobo: repayment.amountKobo.toString(),
            status: "REVERSED",
            restoredSales,
            reversedExcessCredit: koboToNaira(
                reversedExcessCreditKobo,
            ),
            reversedExcessCreditKobo:
                reversedExcessCreditKobo.toString(),
        };
    });
}


