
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
