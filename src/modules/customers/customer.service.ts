
import prisma from "../../config/prisma.js";
import type {
    CreateCustomerInput,
    UpdateCustomerInput,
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

    return customers.map(formatCustomer);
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

    return customer ? formatCustomer(customer) : null;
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
