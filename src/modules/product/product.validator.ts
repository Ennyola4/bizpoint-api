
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

export type CreateProductInput = z.infer<typeof createProductSchema>;
