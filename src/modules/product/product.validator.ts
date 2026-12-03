
import { z } from "zod";

export const createProductSchema = z.object({
    name: z
        .string()
        .trim()
        .min(2, "Product name must be at least 2 characters")
        .max(150, "Product name cannot exceed 150 characters"),

    sku: z
        .string()
        .trim()
        .max(50, "SKU cannot exceed 50 characters")
        .optional()
        .transform((value) => value || undefined),

    categoryId: z
        .string()
        .uuid("Please select a valid category"),

    sellingPrice: z
        .number()
        .positive("Selling price must be greater than zero"),

    costPrice: z
        .number()
        .min(0, "Cost price cannot be negative")
        .optional(),

    openingStock: z
        .number()
        .int("Opening stock must be a whole number")
        .min(0, "Opening stock cannot be negative"),

    lowStockLevel: z
        .number()
        .int("Low-stock level must be a whole number")
        .min(0, "Low-stock level cannot be negative")
        .default(10),
});

export const updateProductSchema = z.object({
    name: z
        .string()
        .trim()
        .min(2, "Product name must be at least 2 characters")
        .max(150, "Product name cannot exceed 150 characters")
        .optional(),

    sku: z
        .string()
        .trim()
        .max(50, "SKU cannot exceed 50 characters")
        .optional()
        .transform((value) => value || undefined),

    categoryId: z
        .string()
        .uuid("Please select a valid category")
        .optional(),

    sellingPrice: z
        .number()
        .positive("Selling price must be greater than zero")
        .optional(),

    costPrice: z
        .number()
        .min(0, "Cost price cannot be negative")
        .nullable()
        .optional(),

    lowStockLevel: z
        .number()
        .int("Low-stock level must be a whole number")
        .min(0, "Low-stock level cannot be negative")
        .optional(),
}).refine(
    (data) => Object.keys(data).length > 0,
    { message: "At least one field must be provided for update" },
);

export type UpdateProductInput = z.infer<typeof updateProductSchema>;


export const getProductsQuerySchema = z.object({
    search: z.string().trim().optional(),

    categoryId: z.string().uuid().optional(),

    status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),

    page: z.coerce.number().int().min(1).default(1),

    limit: z.coerce.number().int().min(1).max(100).default(10),
});


export const adjustProductStockSchema = z.object({
    operation: z.enum(["ADD", "REMOVE", "SET"]),

    quantity: z
        .number()
        .int("Stock quantity must be a whole number")
        .min(0, "Stock quantity cannot be negative")
        .max(2_147_483_647, "Stock quantity is too large"),

    reason: z
        .string()
        .trim()
        .max(250, "Reason cannot exceed 250 characters")
        .optional(),
}).superRefine(({ operation, quantity }, context) => {
    if (operation !== "SET" && quantity === 0) {
        context.addIssue({
            code: "custom",
            path: ["quantity"],
            message: "Add and remove quantities must be greater than zero",
        });
    }
});


export const productIdSchema = z.string().uuid("Invalid product ID");

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type AdjustProductStockInput = z.infer<typeof adjustProductStockSchema>;
