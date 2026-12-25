import type { RequestHandler } from "express";
import { verifyPaystackWebhookSignature } from "./paystack.service.js";
import {
    initializeCheckoutSchema,
    verifyPaymentSchema,
} from "./billing.validator.js";

import {
    getSubscriptionPlans,
    getAccountSubscription,
    BillingAccountNotFoundError,
    BillingRequestError,
    initializeSubscriptionCheckout,
    verifySubscriptionPayment,
    processSubscriptionPayment,
    disableSubscriptionAutoRenew,
    cancelSubscriptionAtPeriodEnd,
} from "./billing.service.js";

// ==========================================
// GET SUBSCRIPTION PLANS
// ==========================================

export const getSubscriptionPlansController: RequestHandler = async (
    _req,
    res,
    next,
) => {
    try {
        const result = await getSubscriptionPlans();

        return res.status(200).json({
            success: true,
            message: "Subscription plans retrieved successfully",
            data: result,
        });
    } catch (error) {
        return next(error);
    }
};

// ==========================================
// GET ACCOUNT SUBSCRIPTION AND USAGE
// ==========================================

export const getAccountSubscriptionController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const userId = req.authUser!.id;

        const result = await getAccountSubscription(userId);

        return res.status(200).json({
            success: true,
            message: "Account subscription retrieved successfully",
            data: result,
        });
    } catch (error) {
        if (error instanceof BillingAccountNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        return next(error);
    }
};


// ==========================================
// INITIALIZE SUBSCRIPTION CHECKOUT
// ==========================================

export const initializeSubscriptionCheckoutController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const validation = initializeCheckoutSchema.safeParse(req.body);

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: validation.error.issues[0]?.message ??
                    "Invalid checkout request.",
            });
        }

        const result = await initializeSubscriptionCheckout(
            req.authUser!.id,
            validation.data.planId,
            validation.data.autoRenewEnabled,
        );

        return res.status(200).json({
            success: true,
            message: result.type === "CHECKOUT"
                ? "Subscription checkout initialized successfully."
                : "Subscription downgrade scheduled successfully.",
            data: result,
        });
    } catch (error) {
        if (error instanceof BillingRequestError) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof BillingAccountNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        return next(error);
    }
};

// ==========================================
// VERIFY SUBSCRIPTION PAYMENT
// ==========================================

export const verifySubscriptionPaymentController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const validation = verifyPaymentSchema.safeParse(req.body);

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: validation.error.issues[0]?.message ??
                    "Invalid payment verification request.",
            });
        }

        const result = await verifySubscriptionPayment(
            req.authUser!.id,
            validation.data.reference,
        );

        return res.status(200).json({
            success: true,
            message: result.message,
            data: result,
        });
    } catch (error) {
        if (error instanceof BillingRequestError) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        return next(error);
    }
};


// ==========================================
// DISABLE AUTOMATIC SUBSCRIPTION RENEWAL
// ==========================================

export const disableSubscriptionAutoRenewController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const result = await disableSubscriptionAutoRenew(
            req.authUser!.id,
        );

        return res.status(200).json({
            success: true,
            message: result.message,
            data: result,
        });
    } catch (error) {
        if (error instanceof BillingAccountNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof BillingRequestError) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        return next(error);
    }
};


// ==========================================
// SCHEDULE SUBSCRIPTION CANCELLATION
// ==========================================

export const cancelSubscriptionAtPeriodEndController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const result = await cancelSubscriptionAtPeriodEnd(
            req.authUser!.id,
        );

        return res.status(200).json({
            success: true,
            message: result.message,
            data: result,
        });
    } catch (error) {
        if (error instanceof BillingAccountNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof BillingRequestError) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        return next(error);
    }
};


// ==========================================
// PAYSTACK WEBHOOK
// ==========================================

export const paystackWebhookController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const rawBody = req.body;
        const signature = req.headers["x-paystack-signature"];

        if (!Buffer.isBuffer(rawBody)) {
            return res.status(400).json({
                success: false,
                message: "Invalid webhook request body.",
            });
        }

        const signatureValue = Array.isArray(signature)
            ? signature[0]
            : signature;

        if (!verifyPaystackWebhookSignature(rawBody, signatureValue)) {
            return res.status(401).json({
                success: false,
                message: "Invalid Paystack webhook signature.",
            });
        }

        let event: {
            event?: string;
            data?: {
                reference?: string;
            };
        };

        try {
            event = JSON.parse(rawBody.toString("utf8"));
        } catch {
            return res.status(400).json({
                success: false,
                message: "Invalid webhook JSON payload.",
            });
        }

        if (
            event.event !== "charge.success" &&
            event.event !== "charge.failed"
        ) {
            return res.status(200).json({
                success: true,
                message: "Webhook event acknowledged.",
            });
        }

        const reference = event.data?.reference;

        if (!reference || typeof reference !== "string") {
            return res.status(200).json({
                success: true,
                message: "Webhook event has no payment reference. Ignored.",
            });
        }

        if (event.event === "charge.failed") {
            console.warn(
                `[BILLING WEBHOOK] Charge failed event received for ${reference}. Payment remains pending until server-side verification confirms its final outcome.`,
            );

            return res.status(200).json({
                success: true,
                message: "Failed payment event acknowledged. Payment queued for reconciliation.",
            });
        }

        try {
            const result = await processSubscriptionPayment(reference);

            return res.status(200).json({
                success: true,
                message: result.message,
            });
        } catch (error) {
            if (error instanceof BillingRequestError) {
                return res.status(200).json({
                    success: true,
                    message: "Webhook acknowledged. Payment was not processed.",
                });
            }

            throw error;
        }
    } catch (error) {
        return next(error);
    }
};
