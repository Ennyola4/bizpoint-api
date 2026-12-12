
import { z } from "zod";

// ==========================================
// CREATE SALE
// ==========================================

export const createSaleSchema = z.object({
    customerId: z
        .string()
        .uuid("Invalid customer ID")
        .optional(),

    paymentAmount: z
        .number()
        .positive("Payment amount must be greater than zero")
        .max(
            Number.MAX_SAFE_INTEGER / 100,
            "Payment amount is too large",
        )
        .refine(
            (amount) =>
                Math.abs(amount * 100 - Math.round(amount * 100)) < 0.000001,
            "Payment amount cannot have more than two decimal places",
        )
        .optional(),

    paymentMethod: z
        .enum(["CASH", "TRANSFER", "POS"], {
            message: "Please select a valid payment method",
        })
        .optional(),

    dueDate: z
        .string()
        .datetime({ message: "Invalid due date" })
        .optional(),

    items: z
        .array(
            z.object({
                productId: z
                    .string()
                    .uuid("Invalid product ID"),

                quantity: z
                    .number()
                    .int("Quantity must be a whole number")
                    .min(1, "Quantity must be at least 1")
                    .max(2_147_483_647, "Quantity is too large"),
            }),
        )
        .min(1, "A sale must contain at least one product")
        .max(100, "A sale cannot contain more than 100 different items"),
}).refine(
    (data) =>
        (data.paymentAmount !== undefined) ===
        (data.paymentMethod !== undefined),
    {
        message: "Payment amount and payment method must be provided together",
        path: ["paymentMethod"],
    },
);

// ==========================================
// GET SALES QUERY
// ==========================================

export const getSalesQuerySchema = z.object({
    search: z
        .string()
        .trim()
        .optional(),

    paymentMethod: z
        .enum(["CASH", "TRANSFER", "POS"])
        .optional(),

    status: z
        .enum([
            "COMPLETED",
            "VOIDED",
            "PARTIALLY_RETURNED",
            "RETURNED",
        ])
        .optional(),

    startDate: z
        .string()
        .datetime({ message: "Invalid start date" })
        .optional(),

    endDate: z
        .string()
        .datetime({ message: "Invalid end date" })
        .optional(),

    page: z
        .coerce
        .number()
        .int()
        .min(1)
        .default(1),

    limit: z
        .coerce
        .number()
        .int()
        .min(1)
        .max(100)
        .default(10),
}).refine(
    (data) => {
        if (data.startDate && data.endDate) {
            return new Date(data.startDate) <= new Date(data.endDate);
        }

        return true;
    },
    {
        message: "Start date cannot be later than end date",
        path: ["startDate"],
    },
);

// ==========================================
// SALE ID
// ==========================================

export const saleIdSchema = z.string().uuid("Invalid sale ID");

// ==========================================
// TYPES
// ==========================================

export type CreateSaleInput = z.infer<typeof createSaleSchema>;

export type GetSalesQueryInput = z.infer<typeof getSalesQuerySchema>;
