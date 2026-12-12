
import { z } from "zod";
import { normalizeNigerianPhone } from "../../utils/phone.js";

// ==========================================
// PHONE VALIDATION
// ==========================================

const customerPhoneSchema = z
  .string()
  .trim()
  .min(1, "Phone number is required")
  .transform((value, ctx) => {
    try {
      return normalizeNigerianPhone(value);
    } catch {
      ctx.addIssue({
        code: "custom",
        message: "Please provide a valid Nigerian phone number",
      });

      return z.NEVER;
    }
  });

// ==========================================
// CREATE CUSTOMER
// ==========================================

export const createCustomerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Customer name must be at least 2 characters")
    .max(100, "Customer name cannot exceed 100 characters"),

  phone: customerPhoneSchema,

  email: z
    .string()
    .trim()
    .email("Please provide a valid email address")
    .max(254, "Email address is too long")
    .optional(),

  address: z
    .string()
    .trim()
    .max(250, "Address cannot exceed 250 characters")
    .optional(),
});

// ==========================================
// UPDATE CUSTOMER
// ==========================================

export const updateCustomerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Customer name must be at least 2 characters")
      .max(100, "Customer name cannot exceed 100 characters")
      .optional(),

    phone: customerPhoneSchema.optional(),

    email: z
      .string()
      .trim()
      .email("Please provide a valid email address")
      .max(254, "Email address is too long")
      .nullable()
      .optional(),

    address: z
      .string()
      .trim()
      .max(250, "Address cannot exceed 250 characters")
      .nullable()
      .optional(),
  })
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one field must be provided for an update",
  );

// ==========================================
// TYPESCRIPT TYPES
// ==========================================

export type CreateCustomerInput = z.infer<
  typeof createCustomerSchema
>;

export type UpdateCustomerInput = z.infer<
  typeof updateCustomerSchema
>;


export const updateCustomerCreditLimitSchema = z.object({
  creditLimit: z.number()
    .finite("Credit limit must be a valid number")
    .min(0, "Credit limit cannot be negative")
    .max(100_000_000, "Credit limit is too large"),
});

export type UpdateCustomerCreditLimitInput = z.infer<
  typeof updateCustomerCreditLimitSchema
>;