import { randomBytes } from "node:crypto";
import prisma from "../../config/prisma.js";
import { initializePaystackTransaction, verifyPaystackTransaction } from "./paystack.service.js";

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
// INITIALIZE SUBSCRIPTION CHECKOUT
// ==========================================

export class BillingRequestError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "BillingRequestError";
    }
}

export async function initializeSubscriptionCheckout(
    userId: string,
    planId: string,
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

    // Schedule downgrades for the end of the current paid period.
    if (targetPrice < currentPrice) {
        const now = new Date();
        const periodEnd = subscription.currentPeriodEnd;

        if (!periodEnd || periodEnd <= now) {
            throw new BillingRequestError(
                "A downgrade can only be scheduled during an active paid period.",
            );
        }

        await prisma.subscription.update({
            where: {
                id: subscription.id,
            },
            data: {
                pendingPlanId: targetPlan.id,
                pendingPlanEffectiveAt: periodEnd,
            },
        });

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

    const reference = `bizpoint_${randomBytes(16).toString("hex")}`;

    // Create the pending payment before contacting Paystack.
    const payment = await prisma.subscriptionPayment.create({
        data: {
            subscriptionId: subscription.id,
            targetPlanId: targetPlan.id,
            reference,
            amountKobo: targetPrice,
            currency: "NGN",
            status: "PENDING",
        },
    });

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
        await prisma.subscriptionPayment.update({
            where: {
                id: payment.id,
            },
            data: {
                status: "FAILED",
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

// ==========================================
// VERIFY AND ACTIVATE SUBSCRIPTION PAYMENT
// ==========================================

export async function processSubscriptionPayment(reference: string) {
    const payment = await prisma.subscriptionPayment.findUnique({
        where: {
            reference,
        },
        include: {
            targetPlan: true,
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

    // Always verify directly with Paystack.
    const verified = await verifyPaystackTransaction(reference);

    if (verified.reference !== payment.reference) {
        throw new BillingRequestError(
            "The payment reference does not match.",
        );
    }

    if (verified.status !== "success") {
        if (
            verified.status === "failed" ||
            verified.status === "abandoned"
        ) {
            await prisma.subscriptionPayment.updateMany({
                where: {
                    id: payment.id,
                    status: "PENDING",
                },
                data: {
                    status: "FAILED",
                },
            });
        }

        throw new BillingRequestError(
            `Paystack payment is not successful. Current status: ${verified.status}.`,
        );
    }

    if (
        BigInt(verified.amount) !== payment.amountKobo ||
        verified.currency !== "NGN"
    ) {
        await prisma.subscriptionPayment.updateMany({
            where: {
                id: payment.id,
                status: "PENDING",
            },
            data: {
                status: "FAILED",
            },
        });

        throw new BillingRequestError(
            "The payment amount or currency does not match the expected subscription payment.",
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
                gatewayResponse: JSON.parse(
                    JSON.stringify(verified),
                ),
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

        await tx.subscription.update({
            where: {
                id: payment.subscriptionId,
            },
            data: {
                planId: targetPlan.id,
                status: "ACTIVE",
                currentPeriodStart: paidAt,
                currentPeriodEnd: periodEnd,
                gracePeriodEndsAt: null,
                cancelAtPeriodEnd: false,
                pendingPlanId: null,
                pendingPlanEffectiveAt: null,
            },
        });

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

