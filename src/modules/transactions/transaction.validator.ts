
import { z } from "zod";

// ==========================================
// CREATE MANUAL TRANSACTION
// ==========================================

export const createTransactionSchema = z.object({
    type: z.enum(["INCOME", "EXPENSE"], {
        message: "Transaction type must be INCOME or EXPENSE",
    }),

    paymentMethod: z.enum(["CASH", "TRANSFER", "POS", "OTHER"], {
        message: "Invalid payment method",
    }),

    amount: z
        .number()
        .positive("Amount must be greater than zero")
        .finite("Amount must be a valid number")
        .max(
            2_147_483_647,
            "Amount exceeds the maximum supported value",
        )
        .refine(
            (value) => Number.isInteger(value * 100),
            "Amount cannot have more than two decimal places",
        ),

    categoryId: z
        .string()
        .uuid("Invalid category ID")
        .optional(),

    description: z
        .string()
        .trim()
        .max(500, "Description cannot exceed 500 characters")
        .optional(),

    reference: z
        .string()
        .trim()
        .max(100, "Reference cannot exceed 100 characters")
        .optional(),

    transactionDate: z
        .string()
        .datetime({
            message: "Transaction date must be a valid ISO datetime",
        })
        .optional(),
});

// ==========================================
// GET TRANSACTIONS QUERY
// ==========================================


export const getTransactionsQuerySchema = z
    .object({
        type: z
            .enum([
                "INCOME",
                "EXPENSE",
                "SALE_PAYMENT",
                "REFUND",
                "DEBT_REPAYMENT",
            ])
            .optional(),

        paymentMethod: z
            .enum(["CASH", "TRANSFER", "POS", "OTHER"])
            .optional(),

        categoryId: z
            .string()
            .uuid("Invalid category ID")
            .optional(),

        startDate: z
            .string()
            .datetime()
            .optional(),

        endDate: z
            .string()
            .datetime()
            .optional(),

        page: z.coerce.number().int().min(1).default(1),

        limit: z.coerce.number().int().min(1).max(100).default(20),
    })
    .refine(
        (data) =>
            !data.startDate ||
            !data.endDate ||
            new Date(data.startDate).getTime() <=
            new Date(data.endDate).getTime(),
        {
            message: "Start date cannot be later than end date",
            path: ["endDate"],
        },
    );


// ==========================================
// CREATE TRANSACTION CATEGORY
// ==========================================

export const createTransactionCategorySchema = z.object({
    name: z
        .string()
        .trim()
        .min(2, "Category name must be at least 2 characters")
        .max(100, "Category name cannot exceed 100 characters"),

    type: z.enum(["INCOME", "EXPENSE"], {
        message: "Category type must be INCOME or EXPENSE",
    }),
});

// ==========================================
// UPDATE TRANSACTION CATEGORY
// ==========================================

export const updateTransactionCategorySchema = z
    .object({
        name: z
            .string()
            .trim()
            .min(2, "Category name must be at least 2 characters")
            .max(100, "Category name cannot exceed 100 characters")
            .optional(),

        isActive: z.boolean().optional(),
    })
    .refine(
        (data) => Object.keys(data).length > 0,
        "At least one field must be provided for an update",
    );

// ==========================================
// PARAMETER VALIDATION
// ==========================================

export const transactionIdSchema = z.object({
    transactionId: z.string().uuid("Invalid transaction ID"),
});

export const transactionCategoryIdSchema = z.object({
    categoryId: z.string().uuid("Invalid category ID"),
});

// ==========================================
// TYPESCRIPT TYPES
// ==========================================

export type CreateTransactionInput = z.infer<
    typeof createTransactionSchema
>;

export type GetTransactionsQuery = z.infer<
    typeof getTransactionsQuerySchema
>;

export type CreateTransactionCategoryInput = z.infer<
    typeof createTransactionCategorySchema
>;

export type UpdateTransactionCategoryInput = z.infer<
    typeof updateTransactionCategorySchema
>;
