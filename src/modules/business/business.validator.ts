
import { z } from "zod";

export const registerBusinessSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(100),

  email: z
    .string()
    .trim()
    .email("Please provide a valid email address")
    .transform((value) => value.toLowerCase()),

  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password is too long"),

  phone: z
    .string()
    .trim()
    .min(7)
    .max(20)
    .optional(),

  businessName: z
    .string()
    .trim()
    .min(2, "Business name must be at least 2 characters")
    .max(150),

  businessType: z
    .string()
    .trim()
    .max(100)
    .optional(),

  businessPhone: z
    .string()
    .trim()
    .min(7)
    .max(20)
    .optional(),

  address: z
    .string()
    .trim()
    .max(250)
    .optional(),

  state: z
    .string()
    .trim()
    .max(100)
    .optional(),
});

export type RegisterBusinessInput = z.infer<
  typeof registerBusinessSchema
>;

export const createAdditionalBusinessSchema = z.object({
  businessName: z
    .string()
    .trim()
    .min(2, "Business name must be at least 2 characters")
    .max(150),

  businessType: z
    .string()
    .trim()
    .max(100)
    .optional(),

  businessPhone: z
    .string()
    .trim()
    .min(7)
    .max(20)
    .optional(),

  address: z
    .string()
    .trim()
    .max(250)
    .optional(),

  state: z
    .string()
    .trim()
    .max(100)
    .optional(),
});

export type CreateAdditionalBusinessInput = z.infer<
  typeof createAdditionalBusinessSchema
>;

export const updateBusinessSettingsSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Business name must be at least 2 characters")
      .max(150)
      .optional(),

    phone: z
      .string()
      .trim()
      .max(20)
      .optional()
      .nullable(),

    address: z
      .string()
      .trim()
      .max(250)
      .optional()
      .nullable(),

    receiptFooter: z
      .string()
      .trim()
      .max(250, "Receipt footer cannot exceed 250 characters")
      .optional(),

    defaultLowStockLevel: z
      .number()
      .int("Low-stock level must be a whole number")
      .min(0, "Low-stock level cannot be negative")
      .max(2147483647)
      .optional(),

    allowSalesWhenStockIsZero: z.boolean().optional(),

    dailySummaryEnabled: z.boolean().optional(),

    lowStockAlertsEnabled: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one setting must be provided",
  );

export type UpdateBusinessSettingsInput = z.infer<
  typeof updateBusinessSettingsSchema
>;
