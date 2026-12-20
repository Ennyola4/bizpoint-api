
import { z } from "zod";

export const initializeCheckoutSchema = z.object({
  planId: z.string().uuid("A valid subscription plan ID is required"),
  autoRenewEnabled: z.boolean().default(false),
});

export const verifyPaymentSchema = z.object({
  reference: z
    .string()
    .trim()
    .min(1, "Payment reference is required")
    .max(100, "Payment reference is too long"),
});

export type InitializeCheckoutInput = z.infer<
  typeof initializeCheckoutSchema
>;

export type VerifyPaymentInput = z.infer<
  typeof verifyPaymentSchema
>;
