import { Router } from "express";

import { requireAuth } from "../../middleware/auth.middleware.js";

import {
    getSubscriptionPlansController,
    getAccountSubscriptionController,
    initializeSubscriptionCheckoutController,
    verifySubscriptionPaymentController,
    disableSubscriptionAutoRenewController,
    cancelSubscriptionAtPeriodEndController,
} from "./billing.controller.js";


const router = Router();

router.use(requireAuth);

/**
 * @swagger
 * tags:
 *   name: Billing
 *   description: Account-level subscription plans, billing and usage
 */

/**
 * @swagger
 * /api/billing/plans:
 *   get:
 *     summary: Get available subscription plans
 *     tags: [Billing]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Subscription plans retrieved successfully
 *       401:
 *         description: Authentication required
 */
/**
 * @swagger
 * /api/billing/webhook:
 *   post:
 *     summary: Receive Paystack payment notifications
 *     description: Public Paystack webhook endpoint. Validates the x-paystack-signature header and independently verifies successful transactions with Paystack.
 *     tags: [Billing]
 *     parameters:
 *       - in: header
 *         name: x-paystack-signature
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *     responses:
 *       200:
 *         description: Webhook acknowledged
 *       401:
 *         description: Invalid webhook signature
 *       400:
 *         description: Invalid webhook payload
 */
router.get("/plans", getSubscriptionPlansController);

/**
 * @swagger
 * /api/billing/subscription:
 *   get:
 *     summary: Get account subscription and resource usage
 *     description: Only the original Account Owner can access account-level subscription information.
 *     tags: [Billing]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Account subscription and usage retrieved successfully
 *       401:
 *         description: Authentication required
 *       404:
 *         description: Billing account not found
 */
router.get("/subscription", getAccountSubscriptionController);

/**
 * @swagger
 * /api/billing/checkout:
 *   post:
 *     summary: Initialize subscription checkout or schedule a downgrade
 *     description: Only the original Account Owner can initiate subscription changes.
 *     tags: [Billing]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - planId
 *             properties:
 *               planId:
 *                 type: string
 *                 format: uuid
 *     responses:
 *       200:
 *         description: Checkout initialized or downgrade scheduled
 *       400:
 *         description: Invalid request or subscription change
 *       401:
 *         description: Authentication required
 *       404:
 *         description: Billing account not found
 */
router.post("/checkout", initializeSubscriptionCheckoutController);

/**
 * @swagger
 * /api/billing/verify:
 *   post:
 *     summary: Verify a subscription payment
 *     description: Verifies the transaction directly with Paystack before activating the subscription.
 *     tags: [Billing]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - reference
 *             properties:
 *               reference:
 *                 type: string
 *     responses:
 *       200:
 *         description: Payment verified and subscription updated
 *       400:
 *         description: Invalid or unsuccessful payment
 *       401:
 *         description: Authentication required
 */
router.post("/verify", verifySubscriptionPaymentController);



/**
 * @swagger
 * /api/billing/auto-renew:
 *   patch:
 *     summary: Disable automatic subscription renewal
 *     description: Only the original Account Owner can disable automatic renewal. The current subscription remains active until its billing period ends.
 *     tags: [Billing]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Automatic renewal disabled successfully
 *       400:
 *         description: No saved payment method available
 *       401:
 *         description: Authentication required
 *       404:
 *         description: Billing account not found
 */
router.patch(
    "/auto-renew",
    disableSubscriptionAutoRenewController,
);


/**
 * @swagger
 * /api/billing/cancel:
 *   post:
 *     summary: Schedule subscription cancellation at period end
 *     description: Only the original Account Owner can schedule cancellation. The subscription remains active until the current billing period ends.
 *     tags: [Billing]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Subscription cancellation scheduled successfully
 *       400:
 *         description: Invalid subscription cancellation request
 *       401:
 *         description: Authentication required
 *       404:
 *         description: Billing account not found
 */
router.post(
    "/cancel",
    cancelSubscriptionAtPeriodEndController,
);

export default router;
