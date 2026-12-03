
import { z } from "zod";

// ==========================================
// CREATE SALE
// ==========================================

export const createSaleSchema = z.object({
    paymentMethod: z.enum(
        ["CASH", "TRANSFER", "POS"],
        {
            message: "Please select a valid payment method",
        },
    ),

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
});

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
