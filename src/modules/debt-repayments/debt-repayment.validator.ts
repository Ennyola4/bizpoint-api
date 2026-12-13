
import { z } from "zod";

// ==========================================
// REPAYMENT PAYMENT COMPONENT
// ==========================================

const repaymentPaymentSchema = z.object({
  paymentMethod: z.enum([
    "CASH",
    "TRANSFER",
    "POS",
    "OTHER",
  ]),

  amount: z
    .number()
    .finite("Payment amount must be a valid number")
    .positive("Payment amount must be greater than zero")
    .refine(
      (value) =>
        Math.abs(value * 100 - Math.round(value * 100)) < 0.000001,
      "Payment amount cannot have more than 2 decimal places",
    ),
});

// ==========================================
// CREATE DEBT REPAYMENT
// ==========================================

export const createDebtRepaymentSchema = z.object({
  payments: z
    .array(repaymentPaymentSchema)
    .min(1, "At least one payment component is required"),
}).superRefine((data, ctx) => {
  const totalKobo = data.payments.reduce(
    (total, payment) =>
      total + Math.round(payment.amount * 100),
    0,
  );

  if (!Number.isSafeInteger(totalKobo) || totalKobo <= 0) {
    ctx.addIssue({
      code: "custom",
      path: ["payments"],
      message: "Total repayment amount is invalid or too large",
    });
  }
});

// ==========================================
// TYPESCRIPT TYPES
// ==========================================

export type CreateDebtRepaymentInput = z.infer<
  typeof createDebtRepaymentSchema
>;
