
import prisma from "../../config/prisma.js";
import type {
    CreateCustomerInput,
    UpdateCustomerInput,
    UpdateCustomerCreditLimitInput,
} from "./customer.validator.js";



// ==========================================
// CUSTOM ERRORS
// ==========================================

export class CustomerConflictError extends Error {
    constructor() {
        super("A customer with this phone number already exists");
        this.name = "CustomerConflictError";
    }
}

export class CustomerNotFoundError extends Error {
    constructor() {
        super("Customer not found");
        this.name = "CustomerNotFoundError";
    }
}

export class CustomerCreditLimitBelowDebtError extends Error {
    constructor(
        public readonly outstandingDebtKobo: bigint,
    ) {
        super("Credit limit cannot be lower than the customer's outstanding debt");
        this.name = "CustomerCreditLimitBelowDebtError";
    }
}

// ==========================================
// FORMAT CUSTOMER
// ==========================================

function formatCustomer<
    T extends {
        creditLimitKobo: bigint;
        accountBalanceKobo: bigint;
    },
>(customer: T) {
    const {
        creditLimitKobo,
        accountBalanceKobo,
        ...rest
    } = customer;

    return {
        ...rest,
        creditLimit: Number(creditLimitKobo) / 100,
        creditLimitKobo: creditLimitKobo.toString(),
        accountBalance: Number(accountBalanceKobo) / 100,
        accountBalanceKobo: accountBalanceKobo.toString(),
    };
}

// ==========================================
// CUSTOMER FINANCIAL SUMMARIES
// ==========================================

async function getCustomerFinancialSummaries(
    businessId: string,
    customerIds: string[],
) {
    const summaries = new Map<
        string,
        {
            outstandingDebtKobo: bigint;
            overdueDebtKobo: bigint;
        }
    >();

    if (customerIds.length === 0) {
        return summaries;
    }

    const now = new Date();

    const [outstandingDebts, overdueDebts] = await Promise.all([
        prisma.sale.groupBy({
            by: ["customerId"],
            where: {
                businessId,
                customerId: { in: customerIds },
                status: "COMPLETED",
                balanceDueKobo: { gt: BigInt(0) },
            },
            _sum: {
                balanceDueKobo: true,
            },
        }),

        prisma.sale.groupBy({
            by: ["customerId"],
            where: {
                businessId,
                customerId: { in: customerIds },
                status: "COMPLETED",
                balanceDueKobo: { gt: BigInt(0) },
                dueDate: { lt: now },
            },
            _sum: {
                balanceDueKobo: true,
            },
        }),
    ]);

    for (const customerId of customerIds) {
        summaries.set(customerId, {
            outstandingDebtKobo: BigInt(0),
            overdueDebtKobo: BigInt(0),
        });
    }

    for (const debt of outstandingDebts) {
        if (!debt.customerId) continue;

        const summary = summaries.get(debt.customerId);

        if (summary) {
            summary.outstandingDebtKobo =
                debt._sum.balanceDueKobo ?? BigInt(0);
        }
    }

    for (const debt of overdueDebts) {
        if (!debt.customerId) continue;

        const summary = summaries.get(debt.customerId);

        if (summary) {
            summary.overdueDebtKobo =
                debt._sum.balanceDueKobo ?? BigInt(0);
        }
    }

    return summaries;
}

// ==========================================
// CREATE CUSTOMER
// ==========================================

export async function createCustomer(
    businessId: string,
    input: CreateCustomerInput,
) {
    try {
        const customer = await prisma.customer.create({
            data: {
                businessId,
                name: input.name,
                phone: input.phone,
                email: input.email,
                address: input.address,
            },
        });

        return formatCustomer(customer);
    } catch (error) {
        if (
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === "P2002"
        ) {
            throw new CustomerConflictError();
        }

        throw error;
    }
}

// ==========================================
// GET ALL CUSTOMERS
// ==========================================

export async function getCustomers(businessId: string) {
    const customers = await prisma.customer.findMany({
        where: {
            businessId,
        },
        orderBy: {
            name: "asc",
        },
    });

    const summaries = await getCustomerFinancialSummaries(
        businessId,
        customers.map((customer) => customer.id),
    );

    return customers.map((customer) => {
        const formatted = formatCustomer(customer);

        const summary = summaries.get(customer.id);

        const outstandingDebtKobo =
            summary?.outstandingDebtKobo ?? BigInt(0);

        const overdueDebtKobo =
            summary?.overdueDebtKobo ?? BigInt(0);

        const availableCreditKobo =
            customer.creditLimitKobo > outstandingDebtKobo
                ? customer.creditLimitKobo - outstandingDebtKobo
                : BigInt(0);

        return {
            ...formatted,
            outstandingDebt: Number(outstandingDebtKobo) / 100,
            outstandingDebtKobo: outstandingDebtKobo.toString(),
            overdueDebt: Number(overdueDebtKobo) / 100,
            overdueDebtKobo: overdueDebtKobo.toString(),
            availableCredit: Number(availableCreditKobo) / 100,
            availableCreditKobo: availableCreditKobo.toString(),
        };
    });
}

// ==========================================
// GET ONE CUSTOMER
// ==========================================

export async function getCustomerById(
    businessId: string,
    customerId: string,
) {
    const customer = await prisma.customer.findFirst({
        where: {
            id: customerId,
            businessId,
        },
    });

    if (!customer) {
        return null;
    }

    const summaries = await getCustomerFinancialSummaries(
        businessId,
        [customerId],
    );

    const formatted = formatCustomer(customer);
    const summary = summaries.get(customerId);

    const outstandingDebtKobo =
        summary?.outstandingDebtKobo ?? BigInt(0);

    const overdueDebtKobo =
        summary?.overdueDebtKobo ?? BigInt(0);

    const availableCreditKobo =
        customer.creditLimitKobo > outstandingDebtKobo
            ? customer.creditLimitKobo - outstandingDebtKobo
            : BigInt(0);

    return {
        ...formatted,
        outstandingDebt: Number(outstandingDebtKobo) / 100,
        outstandingDebtKobo: outstandingDebtKobo.toString(),
        overdueDebt: Number(overdueDebtKobo) / 100,
        overdueDebtKobo: overdueDebtKobo.toString(),
        availableCredit: Number(availableCreditKobo) / 100,
        availableCreditKobo: availableCreditKobo.toString(),
    };
}

// ==========================================
// UPDATE CUSTOMER DETAILS
// ==========================================

export async function updateCustomer(
    businessId: string,
    customerId: string,
    input: UpdateCustomerInput,
) {
    try {
        const result = await prisma.customer.updateMany({
            where: {
                id: customerId,
                businessId,
            },
            data: input,
        });

        if (result.count === 0) {
            return null;
        }

        return await getCustomerById(businessId, customerId);
    } catch (error) {
        if (
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === "P2002"
        ) {
            throw new CustomerConflictError();
        }

        throw error;
    }
}

// ==========================================
// DEACTIVATE CUSTOMER
// ==========================================

export async function deactivateCustomer(
    businessId: string,
    customerId: string,
) {
    const result = await prisma.customer.updateMany({
        where: {
            id: customerId,
            businessId,
            isActive: true,
        },
        data: {
            isActive: false,
        },
    });

    if (result.count === 0) {
        return null;
    }

    return getCustomerById(businessId, customerId);
}

// ==========================================
// REACTIVATE CUSTOMER
// ==========================================

export async function reactivateCustomer(
    businessId: string,
    customerId: string,
) {
    const result = await prisma.customer.updateMany({
        where: {
            id: customerId,
            businessId,
            isActive: false,
        },
        data: {
            isActive: true,
        },
    });

    if (result.count === 0) {
        return null;
    }

    return getCustomerById(businessId, customerId);
}

// ==========================================
// UPDATE CUSTOMER CREDIT LIMIT
// ==========================================

export async function updateCustomerCreditLimit(
    businessId: string,
    customerId: string,
    input: UpdateCustomerCreditLimitInput,
) {
    return prisma.$transaction(async (tx) => {
        // Lock the customer row to prevent concurrent
        // credit-limit updates and credit sales.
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
            throw new CustomerNotFoundError();
        }

        const customer = await tx.customer.findFirst({
            where: {
                id: customerId,
                businessId,
            },
        });

        if (!customer) {
            throw new CustomerNotFoundError();
        }

        const outstandingDebt = await tx.sale.aggregate({
            where: {
                businessId,
                customerId,
                status: "COMPLETED",
                balanceDueKobo: {
                    gt: BigInt(0),
                },
            },
            _sum: {
                balanceDueKobo: true,
            },
        });

        const outstandingDebtKobo =
            outstandingDebt._sum.balanceDueKobo ?? BigInt(0);

        const newCreditLimitKobo = BigInt(
            Math.round(input.creditLimit * 100),
        );

        if (newCreditLimitKobo < outstandingDebtKobo) {
            throw new CustomerCreditLimitBelowDebtError(
                outstandingDebtKobo,
            );
        }

        const updatedCustomer = await tx.customer.update({
            where: {
                businessId_id: {
                    businessId,
                    id: customerId,
                },
            },
            data: {
                creditLimitKobo: newCreditLimitKobo,
            },
        });

        return formatCustomer(updatedCustomer);
    });
}
