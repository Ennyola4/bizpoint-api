import { randomBytes } from "node:crypto";
import prisma from "../../config/prisma.js";
import {
    chargePaystackAuthorization,
    initializePaystackTransaction,
    verifyPaystackTransaction,
    PaystackTransportError,
} from "./paystack.service.js";

import {
    decryptAuthorizationCode,
    encryptAuthorizationCode,
} from "./payment-method-encryption.js";

// ==========================================
// CUSTOM ERRORS
// ==========================================

export class BillingAccountNotFoundError extends Error {
    constructor() {
        super("Billing account not found");
        this.name = "BillingAccountNotFoundError";
    }
}

// ==========================================
// LIST ACTIVE SUBSCRIPTION PLANS
// ==========================================

export async function getSubscriptionPlans() {
    const plans = await prisma.plan.findMany({
        where: {
            isActive: true,
        },
        orderBy: {
            monthlyPriceKobo: "asc",
        },
        select: {
            id: true,
            code: true,
            name: true,
            monthlyPriceKobo: true,
            productLimit: true,
            staffLimit: true,
            locationLimit: true,
            priceGuardEnabled: true,
            customerCreditEnabled: true,
            reportExportEnabled: true,
            advancedReportsEnabled: true,
            earlyAccessEnabled: true,
        },
    });

    return plans.map((plan) => ({
        ...plan,
        monthlyPriceKobo: Number(plan.monthlyPriceKobo),
    }));
}

// ==========================================
// GET ACCOUNT SUBSCRIPTION AND USAGE
// ==========================================

export async function getAccountSubscription(userId: string) {
    // Only the original Account Owner can access account billing.
    const account = await prisma.account.findUnique({
        where: {
            ownerUserId: userId,
        },
        select: {
            id: true,
            ownerUserId: true,
            subscription: {
                include: {
                    plan: true,
                },
            },
            paymentMethod: {
                select: {
                    autoRenewEnabled: true,
                },
            },
        },
    });

    if (!account) {
        throw new BillingAccountNotFoundError();
    }

    // Retrieve product and staff usage separately for each business.
    // Locations remain account-wide.
    const businesses = await prisma.business.findMany({
        where: {
            accountId: account.id,
        },
        orderBy: {
            name: "asc",
        },
        select: {
            id: true,
            name: true,
            _count: {
                select: {
                    products: {
                        where: {
                            status: "ACTIVE",
                        },
                    },
                    memberships: {
                        where: {
                            status: "ACTIVE",
                        },
                    },
                },
            },
        },
    });

    const locationCount = businesses.length;

    const subscription = account.subscription;

    return {
        accountId: account.id,

        subscription: subscription
            ? {
                id: subscription.id,
                status: subscription.status,
                currentPeriodStart: subscription.currentPeriodStart,
                currentPeriodEnd: subscription.currentPeriodEnd,
                gracePeriodEndsAt: subscription.gracePeriodEndsAt,
                cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
                autoRenewEnabled: account.paymentMethod?.autoRenewEnabled ?? false,
                pendingPlanId: subscription.pendingPlanId,
                pendingPlanEffectiveAt: subscription.pendingPlanEffectiveAt,

                plan: {
                    id: subscription.plan.id,
                    code: subscription.plan.code,
                    name: subscription.plan.name,
                    monthlyPriceKobo: Number(
                        subscription.plan.monthlyPriceKobo,
                    ),
                    productLimit: subscription.plan.productLimit,
                    staffLimit: subscription.plan.staffLimit,
                    locationLimit: subscription.plan.locationLimit,
                    priceGuardEnabled: subscription.plan.priceGuardEnabled,
                    customerCreditEnabled: subscription.plan.customerCreditEnabled,
                    reportExportEnabled: subscription.plan.reportExportEnabled,
                    advancedReportsEnabled: subscription.plan.advancedReportsEnabled,
                    earlyAccessEnabled: subscription.plan.earlyAccessEnabled,
                },
            }
            : null,

        usage: {
            businesses: businesses.map((business) => ({
                id: business.id,
                name: business.name,
                products: {
                    used: business._count.products,
                    limit: subscription?.plan.productLimit ?? null,
                },
                staff: {
                    used: business._count.memberships,
                    limit: subscription?.plan.staffLimit ?? null,
                },
            })),

            locations: {
                used: locationCount,
                limit: subscription?.plan.locationLimit ?? null,
            },
        },
    };
}

// ==========================================
// DISABLE AUTOMATIC SUBSCRIPTION RENEWAL
// ==========================================

export async function disableSubscriptionAutoRenew(userId: string) {
    const account = await prisma.account.findUnique({
        where: {
            ownerUserId: userId,
        },
        select: {
            id: true,
            paymentMethod: {
                select: {
                    id: true,
                    reusable: true,
                    autoRenewEnabled: true,
                },
            },
        },
    });

    if (!account) {
        throw new BillingAccountNotFoundError();
    }

    const paymentMethod = account.paymentMethod;

    if (!paymentMethod) {
        throw new BillingRequestError(
            "No saved payment method is available.",
        );
    }

    if (!paymentMethod.autoRenewEnabled) {
        return {
            autoRenewEnabled: false,
            message: "Automatic renewal is already disabled.",
        };
    }

    await prisma.subscriptionPaymentMethod.update({
        where: {
            accountId: account.id,
        },
        data: {
            autoRenewEnabled: false,
            consentGrantedAt: null,
        },
    });

    return {
        autoRenewEnabled: false,
        message: "Automatic subscription renewal has been disabled successfully.",
    };
}


// ==========================================
// INITIALIZE SUBSCRIPTION CHECKOUT
// ==========================================

export class BillingRequestError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "BillingRequestError";
    }
}

// ==========================================
// SCHEDULE SUBSCRIPTION CANCELLATION
// ==========================================

export async function cancelSubscriptionAtPeriodEnd(userId: string) {
    const account = await prisma.account.findUnique({
        where: {
            ownerUserId: userId,
        },
        select: {
            id: true,
            subscription: {
                include: {
                    plan: true,
                },
            },
            paymentMethod: {
                select: {
                    autoRenewEnabled: true,
                },
            },
        },
    });

    if (!account) {
        throw new BillingAccountNotFoundError();
    }

    const subscription = account.subscription;
    const now = new Date();

    if (!subscription) {
        throw new BillingRequestError(
            "No subscription was found for this account.",
        );
    }

    if (subscription.status !== "ACTIVE") {
        throw new BillingRequestError(
            "Only active subscriptions can be cancelled.",
        );
    }

    if (Number(subscription.plan.monthlyPriceKobo) <= 0) {
        throw new BillingRequestError(
            "The Free plan cannot be cancelled.",
        );
    }

    if (
        !subscription.currentPeriodEnd ||
        subscription.currentPeriodEnd <= now
    ) {
        throw new BillingRequestError(
            "The subscription has no valid future billing period.",
        );
    }

    if (subscription.cancelAtPeriodEnd) {
        return {
            cancelAtPeriodEnd: true,
            currentPeriodEnd: subscription.currentPeriodEnd,
            message: "Subscription cancellation is already scheduled.",
        };
    }

    if (subscription.pendingPlanId) {
        throw new BillingRequestError(
            "Cancel or resolve the pending plan change before scheduling cancellation.",
        );
    }

    await prisma.$transaction(async (tx) => {
        const result = await tx.subscription.updateMany({
            where: {
                id: subscription.id,
                status: "ACTIVE",
                cancelAtPeriodEnd: false,
                pendingPlanId: null,
                renewalProcessingAt: null,
                currentPeriodEnd: {
                    gt: now,
                },
            },
            data: {
                cancelAtPeriodEnd: true,
            },
        });

        if (result.count === 0) {
            throw new BillingRequestError(
                "The subscription changed while cancellation was being scheduled. Please refresh and try again.",
            );
        }

        await tx.subscriptionPaymentMethod.updateMany({
            where: {
                accountId: account.id,
            },
            data: {
                autoRenewEnabled: false,
                consentGrantedAt: null,
            },
        });
    });

    return {
        cancelAtPeriodEnd: true,
        currentPeriodEnd: subscription.currentPeriodEnd,
        message: "Subscription cancellation has been scheduled successfully.",
    };
}

export async function initializeSubscriptionCheckout(
    userId: string,
    planId: string,
    autoRenewEnabled: boolean,
) {
    const account = await prisma.account.findUnique({
        where: {
            ownerUserId: userId,
        },
        select: {
            id: true,
            owner: {
                select: {
                    email: true,
                },
            },
            subscription: {
                include: {
                    plan: true,
                },
            },
            paymentMethod: {
                select: {
                    autoRenewEnabled: true,
                },
            },
        },
    });

    if (!account) {
        throw new BillingAccountNotFoundError();
    }

    if (!account.subscription) {
        throw new BillingRequestError(
            "No subscription was found for this account.",
        );
    }

    const subscription = account.subscription;

    const targetPlan = await prisma.plan.findFirst({
        where: {
            id: planId,
            isActive: true,
        },
    });

    if (!targetPlan) {
        throw new BillingRequestError(
            "The selected subscription plan is unavailable.",
        );
    }

    if (targetPlan.id === subscription.planId) {
        throw new BillingRequestError(
            "You are already subscribed to this plan.",
        );
    }

    const currentPrice = subscription.plan.monthlyPriceKobo;
    const targetPrice = targetPlan.monthlyPriceKobo;


    // Only Free downgrades can be scheduled until paid renewals are implemented.
    if (targetPrice < currentPrice && targetPlan.code !== "FREE") {
        throw new BillingRequestError(
            "Downgrades to another paid plan are not yet supported.",
        );
    }

    // Schedule Free downgrades for the end of the current paid period.
    if (targetPrice < currentPrice) {
        const now = new Date();
        const periodEnd = subscription.currentPeriodEnd;

        if (!periodEnd || periodEnd <= now) {
            throw new BillingRequestError(
                "A downgrade can only be scheduled during an active paid period.",
            );
        }

        const scheduled = await prisma.subscription.updateMany({
            where: {
                id: subscription.id,
                planId: subscription.planId,
                status: "ACTIVE",
                currentPeriodEnd: periodEnd,
                pendingPlanId: null,
                renewalProcessingAt: null,
            },
            data: {
                pendingPlanId: targetPlan.id,
                pendingPlanEffectiveAt: periodEnd,
            },
        });

        if (scheduled.count === 0) {
            throw new BillingRequestError(
                "The subscription is being renewed or has changed. Please refresh and try again.",
            );
        }

        return {
            type: "DOWNGRADE_SCHEDULED" as const,
            planName: targetPlan.name,
            effectiveAt: periodEnd,
        };
    }


    // Upgrades require immediate payment of the full monthly price.
    const amountKobo = Number(targetPrice);

    if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) {
        throw new BillingRequestError(
            "The selected plan has an invalid payment amount.",
        );
    }

    // Atomically claim the subscription before starting checkout.
    const claimed = await prisma.subscription.updateMany({
        where: {
            id: subscription.id,
            planId: subscription.planId,
            status: subscription.status,
            currentPeriodStart: subscription.currentPeriodStart,
            currentPeriodEnd: subscription.currentPeriodEnd,
            cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
            pendingPlanId: subscription.pendingPlanId,
            pendingPlanEffectiveAt: subscription.pendingPlanEffectiveAt,
            renewalProcessingAt: null,
        },
        data: {
            renewalProcessingAt: new Date(),
        },
    });

    if (claimed.count === 0) {
        throw new BillingRequestError(
            "The subscription is being renewed or has changed. Please refresh and try again.",
        );
    }

    const reference = `bizpoint_${randomBytes(16).toString("hex")}`;

    // Create the pending payment before contacting Paystack.
    let payment;

    try {
        payment = await prisma.subscriptionPayment.create({
            data: {
                subscriptionId: subscription.id,
                targetPlanId: targetPlan.id,
                reference,
                amountKobo: targetPrice,
                currency: "NGN",
                status: "PENDING",
                autoRenewRequested: autoRenewEnabled,
            },
        });
    } catch (error) {
        await prisma.subscription.updateMany({
            where: {
                id: subscription.id,
                planId: subscription.planId,
                currentPeriodStart: subscription.currentPeriodStart,
                currentPeriodEnd: subscription.currentPeriodEnd,
                renewalProcessingAt: {
                    not: null,
                },
            },
            data: {
                renewalProcessingAt: null,
            },
        });

        throw error;
    }

    try {
        const frontendUrl = process.env.FRONTEND_URL?.replace(/\/+$/, "");

        if (!frontendUrl) {
            throw new BillingRequestError(
                "The frontend callback URL is not configured.",
            );
        }

        const transaction = await initializePaystackTransaction({
            email: account.owner.email,
            amountKobo,
            reference,
            callbackUrl: `${frontendUrl}/billing`,
            metadata: {
                accountId: account.id,
                subscriptionId: subscription.id,
                paymentId: payment.id,
                targetPlanId: targetPlan.id,
            },
        });

        return {
            type: "CHECKOUT" as const,
            authorizationUrl: transaction.authorization_url,
            reference: transaction.reference,
        };
    } catch (error) {
        if (error instanceof PaystackTransportError) {
            // Paystack may have accepted the transaction even though
            // BizPoint did not receive a valid response.
            // Keep the payment PENDING and retain the subscription lock
            // so reconciliation can verify the same reference.

            console.error(
                `Paystack checkout initialization outcome is uncertain for ${reference}:`,
                error,
            );

            throw new BillingRequestError(
                "We could not confirm the checkout initialization. Your payment is being checked. Please do not initiate another payment.",
            );
        }

        // Definitive initialization/configuration errors:
        // mark the payment FAILED and release the subscription lock.
        await prisma.subscriptionPayment.update({
            where: {
                id: payment.id,
            },
            data: {
                status: "FAILED",
            },
        });

        await prisma.subscription.updateMany({
            where: {
                id: subscription.id,
                planId: subscription.planId,
                currentPeriodStart: subscription.currentPeriodStart,
                currentPeriodEnd: subscription.currentPeriodEnd,
                renewalProcessingAt: {
                    not: null,
                },
            },
            data: {
                renewalProcessingAt: null,
            },
        });

        throw error;
    }
}


// ==========================================
// BILLING PERIOD DATE HELPER
// ==========================================

function addOneCalendarMonth(date: Date): Date {
    const year = date.getFullYear();
    const month = date.getMonth();
    const day = date.getDate();

    const firstDayOfNextMonth = new Date(
        year,
        month + 1,
        1,
        date.getHours(),
        date.getMinutes(),
        date.getSeconds(),
        date.getMilliseconds(),
    );

    const lastDayOfNextMonth = new Date(
        year,
        month + 2,
        0,
    ).getDate();

    firstDayOfNextMonth.setDate(
        Math.min(day, lastDayOfNextMonth),
    );

    return firstDayOfNextMonth;
}

export async function processFailedRenewalPayment(reference: string) {
    const payment = await prisma.subscriptionPayment.findUnique({
        where: { reference },
        include: {
            subscription: {
                select: {
                    planId: true,
                    status: true,
                    currentPeriodStart: true,
                    currentPeriodEnd: true,
                    cancelAtPeriodEnd: true,
                    pendingPlanId: true,
                },
            },
        },
    });

    if (
        !payment ||
        payment.type !== "RENEWAL" ||
        payment.status !== "PENDING" ||
        !payment.renewalPeriodStart
    ) {
        return false;
    }

    const now = new Date();
    const gracePeriodEndsAt = new Date(
        now.getTime() + 7 * 24 * 60 * 60 * 1000,
    );

    return prisma.$transaction(async (tx) => {
        const failedPayment = await tx.subscriptionPayment.updateMany({
            where: {
                id: payment.id,
                type: "RENEWAL",
                status: "PENDING",
            },
            data: {
                status: "FAILED",
            },
        });

        if (failedPayment.count === 0) {
            return false;
        }

        const updatedSubscription = await tx.subscription.updateMany({
            where: {
                id: payment.subscriptionId,
                planId: payment.subscription.planId,
                status: {
                    in: ["ACTIVE", "PAST_DUE"],
                },
                currentPeriodStart: payment.renewalPeriodStart,
                currentPeriodEnd: {
                    lte: now,
                },
                cancelAtPeriodEnd: false,
                pendingPlanId: null,
            },
            data: {
                status: "PAST_DUE",
                gracePeriodEndsAt,
                renewalProcessingAt: null,
            },
        });

        if (updatedSubscription.count === 0) {
            await tx.subscription.updateMany({
                where: {
                    id: payment.subscriptionId,
                    currentPeriodStart: payment.renewalPeriodStart,
                    renewalProcessingAt: {
                        not: null,
                    },
                },
                data: {
                    renewalProcessingAt: null,
                },
            });
        }

        return updatedSubscription.count > 0;
    });
}

export async function processFailedSubscriptionPayment(reference: string) {
    const payment = await prisma.subscriptionPayment.findUnique({
        where: { reference },
        select: { type: true },
    });

    if (!payment) {
        return false;
    }

    if (payment.type === "CHECKOUT") {
        return processFailedCheckoutPayment(reference);
    }

    if (payment.type === "RENEWAL") {
        return processFailedRenewalPayment(reference);
    }

    return false;
}
export async function processFailedCheckoutPayment(reference: string) {
    const payment = await prisma.subscriptionPayment.findUnique({
        where: { reference },
        include: {
            subscription: {
                select: {
                    planId: true,
                    currentPeriodStart: true,
                    currentPeriodEnd: true,
                },
            },
        },
    });

    if (
        !payment ||
        payment.type !== "CHECKOUT" ||
        payment.status !== "PENDING"
    ) {
        return false;
    }

    return prisma.$transaction(async (tx) => {
        const failedPayment = await tx.subscriptionPayment.updateMany({
            where: {
                id: payment.id,
                type: "CHECKOUT",
                status: "PENDING",
            },
            data: {
                status: "FAILED",
            },
        });

        if (failedPayment.count === 0) {
            return false;
        }

        await tx.subscription.updateMany({
            where: {
                id: payment.subscriptionId,
                planId: payment.subscription.planId,
                currentPeriodStart: payment.subscription.currentPeriodStart,
                currentPeriodEnd: payment.subscription.currentPeriodEnd,
                renewalProcessingAt: {
                    not: null,
                },
            },
            data: {
                renewalProcessingAt: null,
            },
        });

        return true;
    });
}


// ==========================================
// PROCESS DUE SUBSCRIPTION RENEWALS
// ==========================================

export async function processDueSubscriptionRenewals(
    accountId?: string,
    chargeFn: typeof chargePaystackAuthorization =
        chargePaystackAuthorization,
) {
    const now = new Date();

    const gracePeriodEndsAt = new Date(
        now.getTime() + 7 * 24 * 60 * 60 * 1000,
    );

    const dueSubscriptions = await prisma.subscription.findMany({
        where: {
            ...(accountId ? { accountId } : {}),
            status: "ACTIVE",
            currentPeriodStart: {
                not: null,
            },
            currentPeriodEnd: {
                lte: now,
            },
            cancelAtPeriodEnd: false,
            pendingPlanId: null,
            plan: {
                monthlyPriceKobo: {
                    gt: 0n,
                },
            },
        },
        select: {
            id: true,
            accountId: true,
            planId: true,
            currentPeriodStart: true,
            currentPeriodEnd: true,
            cancelAtPeriodEnd: true,
            pendingPlanId: true,
            plan: {
                select: {
                    monthlyPriceKobo: true,
                },
            },
            account: {
                select: {
                    owner: {
                        select: {
                            email: true,
                        },
                    },
                    paymentMethod: {
                        select: {
                            authorizationCodeEncrypted: true,
                            authorizationCodeIv: true,
                            authorizationCodeTag: true,
                            reusable: true,
                            autoRenewEnabled: true,
                            consentGrantedAt: true,
                        },
                    },
                },
            },
        },
    });

    let pastDueCount = 0;
    let createdCount = 0;
    let successfulCount = 0;
    let failedCount = 0;
    let pendingCount = 0;
    let reviewRequiredCount = 0;

    for (const subscription of dueSubscriptions) {
        const periodStart = subscription.currentPeriodStart;

        if (!periodStart || !subscription.currentPeriodEnd) {
            continue;
        }

        const paymentMethod = subscription.account.paymentMethod;
        const email = subscription.account.owner.email;

        // No automatic charge without explicit consent and
        // a reusable saved authorization.
        if (
            !paymentMethod ||
            !paymentMethod.reusable ||
            !paymentMethod.autoRenewEnabled ||
            !paymentMethod.consentGrantedAt ||
            !email
        ) {
            const updated = await prisma.subscription.updateMany({
                where: {
                    id: subscription.id,
                    planId: subscription.planId,
                    status: "ACTIVE",
                    currentPeriodStart: periodStart,
                    currentPeriodEnd: {
                        lte: now,
                    },
                    cancelAtPeriodEnd: false,
                    pendingPlanId: null,
                    renewalProcessingAt: null,
                },
                data: {
                    status: "PAST_DUE",
                    gracePeriodEndsAt,
                    renewalProcessingAt: null,
                },
            });

            pastDueCount += updated.count;
            continue;
        }

        const amountKobo = Number(subscription.plan.monthlyPriceKobo);

        if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) {
            throw new Error(
                `Invalid renewal amount for subscription ${subscription.id}.`,
            );
        }

        // Stable reference prevents another charge for this period.
        const reference =
            `bizpoint_renewal_${subscription.id}_${periodStart.getTime()}`;

        // Atomically claim this subscription before creating a payment
        // or contacting Paystack. This prevents a concurrent downgrade.
        const claimed = await prisma.subscription.updateMany({
            where: {
                id: subscription.id,
                planId: subscription.planId,
                status: "ACTIVE",
                currentPeriodStart: periodStart,
                currentPeriodEnd: {
                    lte: now,
                },
                cancelAtPeriodEnd: false,
                pendingPlanId: null,
                renewalProcessingAt: null,
            },
            data: {
                renewalProcessingAt: new Date(),
            },
        });

        if (claimed.count === 0) {
            continue;
        }

        // Create the payment record before contacting Paystack.
        try {
            await prisma.subscriptionPayment.create({
                data: {
                    subscriptionId: subscription.id,
                    targetPlanId: subscription.planId,
                    reference,
                    amountKobo: subscription.plan.monthlyPriceKobo,
                    currency: "NGN",
                    type: "RENEWAL",
                    renewalPeriodStart: periodStart,
                    autoRenewRequested: false,
                    status: "PENDING",
                },
            });
        } catch (error) {
            // Another scheduler instance may already have
            // created the payment for this billing period.
            if (isPrismaError(error, "P2002")) {
                const existingPayment =
                    await prisma.subscriptionPayment.findUnique({
                        where: { reference },
                        select: { status: true },
                    });

                if (
                    existingPayment &&
                    existingPayment.status !== "PENDING"
                ) {
                    await prisma.subscription.updateMany({
                        where: {
                            id: subscription.id,
                            currentPeriodStart: periodStart,
                            renewalProcessingAt: {
                                not: null,
                            },
                        },
                        data: {
                            renewalProcessingAt: null,
                        },
                    });
                }

                continue;
            }

            throw error;
        }

        createdCount++;

        let authorizationCode: string;

        try {
            authorizationCode = decryptAuthorizationCode({
                encrypted: paymentMethod.authorizationCodeEncrypted,
                iv: paymentMethod.authorizationCodeIv,
                tag: paymentMethod.authorizationCodeTag,
            });
        } catch (error) {
            reviewRequiredCount++;
            console.error(
                `[BILLING REVIEW REQUIRED] Unable to decrypt saved payment authorization for ${reference}:`,
                error,
            );

            continue;
        }

        // If Paystack returns an ambiguous error, leave the
        // payment PENDING. Never automatically charge it again.
        let charge: Awaited<ReturnType<typeof chargePaystackAuthorization>>;

        try {
            charge = await chargeFn({
                authorizationCode,
                email,
                amountKobo,
                reference,
            });
        } catch (error) {
            // The charge outcome is uncertain. Keep the payment PENDING
            // so reconciliation can verify it without risking another charge.
            pendingCount++;
            console.error(
                `Paystack renewal charge could not be confirmed for ${reference}:`,
                error,
            );
            continue;
        }

        // Validate the response before interpreting its status.
        if (
            charge.reference !== reference ||
            charge.amount !== amountKobo ||
            charge.currency !== "NGN"
        ) {
            console.error(
                `[BILLING REVIEW REQUIRED] Invalid Paystack renewal response for ${reference}.`,
                {
                    expectedReference: reference,
                    receivedReference: charge.reference,
                    expectedAmount: amountKobo,
                    receivedAmount: charge.amount,
                    expectedCurrency: "NGN",
                    receivedCurrency: charge.currency,
                },
            );

            reviewRequiredCount++;
            continue;
        }

        const chargeStatus = charge.status.toLowerCase();

        if (chargeStatus === "success") {
            try {
                await processSubscriptionPayment(reference);

                const confirmedPayment =
                    await prisma.subscriptionPayment.findUnique({
                        where: { reference },
                        select: {
                            status: true,
                            gatewayResponse: true,
                        },
                    });

                if (confirmedPayment?.status === "SUCCESSFUL") {
                    const gatewayResponse =
                        confirmedPayment.gatewayResponse as
                        | { renewalApplication?: string }
                        | null;

                    if (
                        gatewayResponse?.renewalApplication ===
                        "REQUIRES_REVIEW"
                    ) {
                        reviewRequiredCount++;
                        console.warn(
                            `[BILLING REVIEW REQUIRED] Payment confirmed but renewal not applied: ${reference}`,
                        );
                    } else {
                        successfulCount++;
                    }
                } else {
                    pendingCount++;
                }
            } catch (error) {
                pendingCount++;
                console.error(
                    `[BILLING RENEWAL] Payment requires reconciliation: ${reference}`,
                    error,
                );
            }
        } else if (
            chargeStatus === "failed" ||
            chargeStatus === "abandoned"
        ) {
            try {
                const processed =
                    await processFailedRenewalPayment(reference);

                if (processed) {
                    failedCount++;

                    console.warn(
                        `[BILLING RENEWAL] Confirmed failed payment: ${reference}. Subscription moved to PAST_DUE with a 7-day grace period.`,
                    );
                } else {
                    reviewRequiredCount++;

                    console.warn(
                        `[BILLING REVIEW REQUIRED] Could not apply failed renewal state safely: ${reference}`,
                    );
                }
            } catch (error) {
                pendingCount++;

                console.error(
                    `[BILLING RENEWAL] Failed payment requires reconciliation: ${reference}`,
                    error,
                );
            }
        } else {
            // Unknown statuses remain pending for reconciliation.
            pendingCount++;

            console.warn(
                `[BILLING RENEWAL] Payment remains pending: ${reference}. Paystack status: ${chargeStatus}`,
            );
        }
    }

    return {
        pastDueCount,
        createdCount,
        successfulCount,
        failedCount,
        pendingCount,
        reviewRequiredCount,
    };
}
// ==========================================
// VERIFY AND ACTIVATE SUBSCRIPTION PAYMENT
// ==========================================

// ==========================================
// RECONCILE PENDING RENEWAL PAYMENTS
// ==========================================

export async function reconcilePendingRenewalPayments(
    options?: {
        reference?: string;
        verifyFn?: typeof verifyPaystackTransaction;
    },
) {
    const pendingPayments = await prisma.subscriptionPayment.findMany({
        where: {
            ...(options?.reference
                ? { reference: options.reference }
                : {}),
            type: {
                in: ["RENEWAL", "CHECKOUT"],
            },
            status: "PENDING",
        },
        select: {
            reference: true,
            type: true,
            createdAt: true,
        },
        orderBy: {
            createdAt: "asc",
        },
    });

    let successfulCount = 0;
    let failedCount = 0;
    let pendingCount = 0;
    let errorCount = 0;
    let reviewCount = 0;
    const reviewThresholdMs = 30 * 60 * 1000;
    const now = new Date();

    for (const payment of pendingPayments) {
        const paymentAgeMs =
            now.getTime() - payment.createdAt.getTime();

        const requiresReview = paymentAgeMs >= reviewThresholdMs;

        if (requiresReview) {
            reviewCount++;

            console.warn(
                `[BILLING REVIEW REQUIRED] Payment has remained pending for at least 30 minutes: ${payment.reference}`,
            );
        }
        try {
            const verifyFn =
                options?.verifyFn ?? verifyPaystackTransaction;

            const verified = await verifyFn(payment.reference);

            console.info("[BILLING RECONCILIATION]", {
                reference: payment.reference,
                type: payment.type,
                verifiedReference: verified.reference,
                status: verified.status,
                amount: verified.amount,
                currency: verified.currency,
            });

            if (verified.reference !== payment.reference) {
                errorCount++;
                continue;
            }

            if (verified.status === "success") {
                await processSubscriptionPayment(payment.reference, verifyFn);
                successfulCount++;
            } else {
                // A negative or unknown verification response is not
                // sufficient to permanently fail a payment.
                // Keep it pending for another reconciliation check.
                pendingCount++;

                console.warn(
                    `[BILLING RECONCILIATION] Payment remains pending: ${payment.reference}. Paystack status: ${verified.status}`,
                );
            }
        } catch (error) {
            // An unavailable or ambiguous Paystack response must
            // not trigger another charge.
            errorCount++;
            console.error(
                `Renewal reconciliation failed for ${payment.reference}:`,
                error,
            );
        }
    }

    return {
        checkedCount: pendingPayments.length,
        successfulCount,
        failedCount,
        pendingCount,
        reviewCount,
        errorCount,
    };
}
export async function processSubscriptionPayment(
    reference: string,
    verifyFn: typeof verifyPaystackTransaction = verifyPaystackTransaction,
) {
    const payment = await prisma.subscriptionPayment.findUnique({
        where: {
            reference,
        },
        include: {
            targetPlan: true,
            subscription: {
                select: {
                    accountId: true,
                    planId: true,
                    status: true,
                    currentPeriodStart: true,
                    currentPeriodEnd: true,
                    cancelAtPeriodEnd: true,
                    pendingPlanId: true,
                    pendingPlanEffectiveAt: true,
                },
            },
        },
    });

    if (!payment) {
        throw new BillingRequestError(
            "Payment reference was not found.",
        );
    }

    if (payment.status === "SUCCESSFUL") {
        return {
            status: "SUCCESSFUL" as const,
            message: "This payment has already been verified.",
        };
    }

    if (payment.status !== "PENDING") {
        throw new BillingRequestError(
            "This payment is no longer pending.",
        );
    }

    if (!payment.targetPlan) {
        throw new BillingRequestError(
            "The payment does not have a valid target plan.",
        );
    }

    const targetPlan = payment.targetPlan;

    // Always verify directly with Paystack before applying a renewal.
    const verified = await verifyFn(reference);

    if (verified.reference !== payment.reference) {
        throw new BillingRequestError(
            "The payment reference does not match.",
        );
    }
    if (verified.status !== "success") {
        // A single negative verification response is not enough
        // to permanently fail a checkout or renewal here.
        // Keep the payment PENDING for reconciliation.

        throw new BillingRequestError(
            `Paystack payment is not yet confirmed. Current status: ${verified.status}. Please wait while we verify your payment.`,
        );
    }

    if (
        BigInt(verified.amount) !== payment.amountKobo ||
        verified.currency !== "NGN"
    ) {
        console.error("[BILLING PAYMENT REVIEW REQUIRED]", {
            reference,
            expectedAmount: payment.amountKobo.toString(),
            receivedAmount: verified.amount,
            expectedCurrency: "NGN",
            receivedCurrency: verified.currency,
        });

        throw new BillingRequestError(
            "Your payment requires manual verification because the amount or currency does not match. Your payment has not been activated.",
        );
    }

    const paidAt = verified.paid_at
        ? new Date(verified.paid_at)
        : new Date();

    if (Number.isNaN(paidAt.getTime())) {
        throw new BillingRequestError(
            "Paystack returned an invalid payment date.",
        );
    }

    const periodEnd = addOneCalendarMonth(paidAt);

    const safeGatewayResponse = {
        id: verified.id,
        status: verified.status,
        reference: verified.reference,
        amount: verified.amount,
        currency: verified.currency,
        channel: verified.channel,
        paid_at: verified.paid_at,
        gateway_response: verified.gateway_response,
        authorization: verified.authorization
            ? {
                reusable: verified.authorization.reusable,
                channel: verified.authorization.channel,
                card_type: verified.authorization.card_type,
                bank: verified.authorization.bank,
                last4: verified.authorization.last4,
                exp_month: verified.authorization.exp_month,
                exp_year: verified.authorization.exp_year,
            }
            : null,
    };

    return prisma.$transaction(async (tx) => {
        // Atomically claim the pending payment to prevent duplicate activation.
        const claimedPayment = await tx.subscriptionPayment.updateMany({
            where: {
                id: payment.id,
                status: "PENDING",
            },
            data: {
                status: "SUCCESSFUL",
                paidAt,
                periodStart: paidAt,
                periodEnd,
                channel: verified.channel,
                gatewayResponse: safeGatewayResponse,
            },
        });

        if (claimedPayment.count === 0) {
            const currentPayment =
                await tx.subscriptionPayment.findUnique({
                    where: {
                        id: payment.id,
                    },
                    select: {
                        status: true,
                    },
                });

            if (currentPayment?.status === "SUCCESSFUL") {
                return {
                    status: "SUCCESSFUL" as const,
                    message: "This payment has already been verified.",
                };
            }

            throw new BillingRequestError(
                "This payment has already been processed or is no longer pending.",
            );
        }


        if (payment.type === "RENEWAL") {
            const renewedSubscription = await tx.subscription.updateMany({
                where: {
                    id: payment.subscriptionId,
                    planId: targetPlan.id,
                    status: {
                        in: ["ACTIVE", "PAST_DUE"],
                    },
                    currentPeriodStart: payment.renewalPeriodStart!,
                    currentPeriodEnd: {
                        lte: paidAt,
                    },
                    cancelAtPeriodEnd: false,
                    pendingPlanId: null,
                },
                data: {
                    status: "ACTIVE",
                    currentPeriodStart: paidAt,
                    currentPeriodEnd: periodEnd,
                    gracePeriodEndsAt: null,
                    renewalProcessingAt: null,
                },
            });

            if (renewedSubscription.count === 0) {
                await tx.subscription.updateMany({
                    where: {
                        id: payment.subscriptionId,
                        currentPeriodStart: payment.renewalPeriodStart!,
                        renewalProcessingAt: {
                            not: null,
                        },
                    },
                    data: {
                        renewalProcessingAt: null,
                    },
                });

                await tx.subscriptionPayment.update({
                    where: {
                        id: payment.id,
                    },
                    data: {
                        gatewayResponse: {
                            ...safeGatewayResponse,
                            renewalApplication: "REQUIRES_REVIEW",
                        },
                    },
                });

                return {
                    status: "SUCCESSFUL" as const,
                    message: "Payment was received, but the subscription changed before renewal could be applied. The payment requires review.",
                    planName: targetPlan.name,
                };
            }
        } else {
            const upgradedSubscription = await tx.subscription.updateMany({
                where: {
                    id: payment.subscriptionId,
                    planId: payment.subscription.planId,
                    status: payment.subscription.status,
                    currentPeriodStart: payment.subscription.currentPeriodStart,
                    currentPeriodEnd: payment.subscription.currentPeriodEnd,
                    cancelAtPeriodEnd: payment.subscription.cancelAtPeriodEnd,
                    pendingPlanId: payment.subscription.pendingPlanId,
                    pendingPlanEffectiveAt: payment.subscription.pendingPlanEffectiveAt,
                    renewalProcessingAt: {
                        not: null,
                    },
                },
                data: {
                    planId: targetPlan.id,
                    status: "ACTIVE",
                    currentPeriodStart: paidAt,
                    currentPeriodEnd: periodEnd,
                    gracePeriodEndsAt: null,
                    renewalProcessingAt: null,
                    cancelAtPeriodEnd: false,
                    pendingPlanId: null,
                    pendingPlanEffectiveAt: null,
                },
            });

            if (upgradedSubscription.count === 0) {
                await tx.subscriptionPayment.update({
                    where: {
                        id: payment.id,
                    },
                    data: {
                        gatewayResponse: {
                            ...safeGatewayResponse,
                            checkoutApplication: "REQUIRES_REVIEW",
                        },
                    },
                });

                return {
                    status: "SUCCESSFUL" as const,
                    message: "Payment was received, but the subscription changed before the upgrade could be applied. The payment requires review.",
                    planName: targetPlan.name,
                };
            }
        }


        if (
            payment.type === "CHECKOUT" &&
            payment.autoRenewRequested &&
            verified.authorization?.reusable &&
            verified.authorization.authorization_code
        ) {
            const encryptedAuthorization = encryptAuthorizationCode(
                verified.authorization.authorization_code,
            );

            await tx.subscriptionPaymentMethod.upsert({
                where: {
                    accountId: payment.subscription.accountId,
                },
                create: {
                    accountId: payment.subscription.accountId,
                    authorizationCodeEncrypted: encryptedAuthorization.encrypted,
                    authorizationCodeIv: encryptedAuthorization.iv,
                    authorizationCodeTag: encryptedAuthorization.tag,
                    reusable: true,
                    autoRenewEnabled: true,
                    consentGrantedAt: paidAt,
                    channel: verified.authorization.channel,
                    cardType: verified.authorization.card_type,
                    bank: verified.authorization.bank,
                    last4: verified.authorization.last4,
                    expMonth: verified.authorization.exp_month,
                    expYear: verified.authorization.exp_year,
                },
                update: {
                    authorizationCodeEncrypted: encryptedAuthorization.encrypted,
                    authorizationCodeIv: encryptedAuthorization.iv,
                    authorizationCodeTag: encryptedAuthorization.tag,
                    reusable: true,
                    autoRenewEnabled: true,
                    consentGrantedAt: paidAt,
                    channel: verified.authorization.channel,
                    cardType: verified.authorization.card_type,
                    bank: verified.authorization.bank,
                    last4: verified.authorization.last4,
                    expMonth: verified.authorization.exp_month,
                    expYear: verified.authorization.exp_year,
                },
            });
        }


        return {
            status: "SUCCESSFUL" as const,
            message: "Payment verified and subscription upgraded successfully.",
            planName: targetPlan.name,
            currentPeriodStart: paidAt,
            currentPeriodEnd: periodEnd,
        };
    });
}

export async function verifySubscriptionPayment(
    userId: string,
    reference: string,
) {
    const payment = await prisma.subscriptionPayment.findUnique({
        where: {
            reference,
        },
        select: {
            subscription: {
                select: {
                    account: {
                        select: {
                            ownerUserId: true,
                        },
                    },
                },
            },
        },
    });

    if (!payment) {
        throw new BillingRequestError(
            "Payment reference was not found.",
        );
    }

    // Only the original Account Owner can verify account payments.
    if (payment.subscription.account.ownerUserId !== userId) {
        throw new BillingRequestError(
            "You are not authorized to verify this payment.",
        );
    }

    return processSubscriptionPayment(reference);
}


export async function processScheduledFreeDowngrades() {
    const now = new Date();

    const dueSubscriptions = await prisma.subscription.findMany({
        where: {
            pendingPlanEffectiveAt: {
                lte: now,
            },
        },
        select: {
            id: true,
            pendingPlanId: true,
            pendingPlan: {
                select: {
                    code: true,
                },
            },
        },
    });

    let processedCount = 0;

    for (const subscription of dueSubscriptions) {
        if (
            !subscription.pendingPlanId ||
            subscription.pendingPlan?.code !== "FREE"
        ) {
            continue;
        }

        const result = await prisma.subscription.updateMany({
            where: {
                id: subscription.id,
                pendingPlanId: subscription.pendingPlanId,
                pendingPlanEffectiveAt: {
                    lte: now,
                },
                renewalProcessingAt: null,
            },
            data: {
                planId: subscription.pendingPlanId,
                status: "ACTIVE",
                currentPeriodStart: null,
                currentPeriodEnd: null,
                gracePeriodEndsAt: null,
                cancelAtPeriodEnd: false,
                pendingPlanId: null,
                pendingPlanEffectiveAt: null,
            },
        });

        processedCount += result.count;
    }

    return {
        processedCount,
    };
}



export async function processExpiredSubscriptions(subscriptionId?: string) {
    const now = new Date();

    const [cancellationResult, expiryResult] = await Promise.all([
        prisma.subscription.updateMany({
            where: {
                ...(subscriptionId ? { id: subscriptionId } : {}),
                status: "ACTIVE",
                cancelAtPeriodEnd: true,
                currentPeriodEnd: {
                    lte: now,
                },
                renewalProcessingAt: null,
                pendingPlanId: null,
            },
            data: {
                status: "CANCELLED",
                cancelAtPeriodEnd: false,
            },
        }),

        prisma.subscription.updateMany({
            where: {
                ...(subscriptionId ? { id: subscriptionId } : {}),
                status: "PAST_DUE",
                gracePeriodEndsAt: {
                    lte: now,
                },
            },
            data: {
                status: "EXPIRED",
            },
        }),
    ]);

    return {
        processedCount:
            cancellationResult.count + expiryResult.count,
        cancelledCount: cancellationResult.count,
        expiredCount: expiryResult.count,
    };
}

function isPrismaError(error: unknown, code: string): boolean {
    return (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === code
    );
}












