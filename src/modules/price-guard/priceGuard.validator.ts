
import { z } from "zod";

// ==========================================
// UPDATE TARGET MARGIN
// ==========================================

export const updatePriceGuardSettingsSchema = z.object({
    targetMargin: z
        .number()
        .int("Target margin must be a whole number")
        .min(1, "Target margin must be at least 1%")
        .max(60, "Target margin cannot exceed 60%"),
});

// ==========================================
// RECORD SUPPLIER COST CHANGE
// ==========================================

export const recordSupplierCostSchema = z.object({
    cost: z
        .number()
        .positive("Cost must be greater than zero")
        .finite("Cost must be a valid number")
        .max(
            2_147_483_647,
            "Cost exceeds the maximum supported value",
        )
        .refine(
            (value) => Number.isInteger(value * 100),
            "Cost cannot have more than two decimal places",
        ),

    supplierName: z
        .string()
        .trim()
        .min(1, "Supplier name cannot be empty")
        .max(60, "Supplier name cannot exceed 60 characters")
        .optional(),
});

// ==========================================
// UPDATE PRODUCT SELLING PRICE
// ==========================================

export const updateProductSellingPriceSchema = z.object({
    sellingPrice: z
        .number()
        .positive("Selling price must be greater than zero")
        .finite("Selling price must be a valid number")
        .max(
            2_147_483_647,
            "Selling price exceeds the maximum supported value",
        )
        .refine(
            (value) => Number.isInteger(value * 100),
            "Selling price cannot have more than two decimal places",
        ),
});

// ==========================================
// PARAMETER VALIDATION
// ==========================================

export const priceGuardProductIdSchema = z.object({
    productId: z.string().uuid("Invalid product ID"),
});

// ==========================================
// TYPESCRIPT TYPES
// ==========================================

export type UpdatePriceGuardSettingsInput = z.infer<
    typeof updatePriceGuardSettingsSchema
>;

export type RecordSupplierCostInput = z.infer<
    typeof recordSupplierCostSchema
>;

export type UpdateProductSellingPriceInput = z.infer<
    typeof updateProductSellingPriceSchema
>;
