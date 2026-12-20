import "dotenv/config";
import prisma from "../src/config/prisma.js";
import { verifyPaystackTransaction } from "../src/modules/billing/paystack.service.js";
import { encryptAuthorizationCode } from "../src/modules/billing/payment-method-encryption.js";

const EXPECTED = {
    reference: "bizpoint_e5e5db290c3427b848e4fa5a231fd464",
    paymentId: "84e392dc-093e-4f8b-aa71-6b5f3fbec284",
    subscriptionId: "ee279612-1c9e-4ef7-bfc1-0329f56a37d6",
    accountId: "cd1103f7-62c7-4f08-b564-323eb9d63ce7",
    ownerUserId: "eec809e8-92b0-4ff9-b7e1-a0f80fd00c2b",
    freePlanId: "c7c6b2bb-314c-446a-94bf-86822fc82222",
    growthPlanId: "acc83708-201f-4f82-8763-b6b73125befe",
    amountKobo: 350000n,
};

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

async function main() {
    console.log("Rechecking Paystack transaction...");

    const verified = await verifyPaystackTransaction(
        EXPECTED.reference,
    );

    if (
        verified.status !== "success" ||
        verified.reference !== EXPECTED.reference ||
        verified.amount !== Number(EXPECTED.amountKobo) ||
        verified.currency !== "NGN" ||
        !verified.paid_at
    ) {
        throw new Error(
            "Paystack verification did not satisfy the recovery requirements. No database changes made.",
        );
    }

    const paidAt = new Date(verified.paid_at);

    if (Number.isNaN(paidAt.getTime())) {
        throw new Error("Paystack returned an invalid payment date.");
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

    const shouldSaveCard = Boolean(
        verified.authorization?.reusable &&
        verified.authorization.authorization_code,
    );

    const encryptedAuthorization =
        shouldSaveCard
            ? encryptAuthorizationCode(
                verified.authorization!.authorization_code,
            )
            : null;

    console.log("Paystack confirms success. Checking database safeguards...");

    await prisma.$transaction(async (tx) => {
        const payment = await tx.subscriptionPayment.findUnique({
            where: { reference: EXPECTED.reference },
            include: {
                targetPlan: true,
                subscription: {
                    include: {
                        account: true,
                    },
                },
            },
        });

        if (!payment) {
            throw new Error("Expected payment was not found.");
        }

        if (
            payment.id !== EXPECTED.paymentId ||
            payment.status !== "FAILED" ||
            payment.type !== "CHECKOUT" ||
            payment.amountKobo !== EXPECTED.amountKobo ||
            payment.currency !== "NGN" ||
            payment.targetPlanId !== EXPECTED.growthPlanId ||
            payment.subscriptionId !== EXPECTED.subscriptionId ||
            payment.subscription.accountId !== EXPECTED.accountId ||
            payment.subscription.account.ownerUserId !== EXPECTED.ownerUserId ||
            payment.subscription.planId !== EXPECTED.freePlanId ||
            payment.subscription.status !== "ACTIVE" ||
            payment.subscription.currentPeriodStart !== null ||
            payment.subscription.currentPeriodEnd !== null ||
            payment.subscription.gracePeriodEndsAt !== null ||
            payment.subscription.cancelAtPeriodEnd ||
            payment.subscription.pendingPlanId !== null ||
            payment.subscription.pendingPlanEffectiveAt !== null ||
            payment.subscription.renewalProcessingAt !== null ||
            !payment.autoRenewRequested
        ) {
            throw new Error(
                "Database state differs from the verified test snapshot. Recovery aborted.",
            );
        }

        if (!payment.targetPlan || payment.targetPlan.monthlyPriceKobo !== EXPECTED.amountKobo) {
            throw new Error("Growth plan price does not match the payment.");
        }

        const otherSuccessfulPayments =
            await tx.subscriptionPayment.count({
                where: {
                    subscriptionId: EXPECTED.subscriptionId,
                    status: "SUCCESSFUL",
                },
            });

        if (otherSuccessfulPayments !== 0) {
            throw new Error(
                "Another successful payment exists for this subscription. Recovery aborted.",
            );
        }

        const lockAt = new Date();

        const claimedSubscription = await tx.subscription.updateMany({
            where: {
                id: EXPECTED.subscriptionId,
                accountId: EXPECTED.accountId,
                planId: EXPECTED.freePlanId,
                status: "ACTIVE",
                currentPeriodStart: null,
                currentPeriodEnd: null,
                gracePeriodEndsAt: null,
                cancelAtPeriodEnd: false,
                pendingPlanId: null,
                pendingPlanEffectiveAt: null,
                renewalProcessingAt: null,
            },
            data: {
                renewalProcessingAt: lockAt,
            },
        });

        if (claimedSubscription.count !== 1) {
            throw new Error("Could not safely claim the subscription.");
        }

        const claimedPayment = await tx.subscriptionPayment.updateMany({
            where: {
                id: EXPECTED.paymentId,
                reference: EXPECTED.reference,
                status: "FAILED",
                type: "CHECKOUT",
                amountKobo: EXPECTED.amountKobo,
                targetPlanId: EXPECTED.growthPlanId,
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

        if (claimedPayment.count !== 1) {
            throw new Error("Could not safely recover the failed payment.");
        }

        const activatedSubscription = await tx.subscription.updateMany({
            where: {
                id: EXPECTED.subscriptionId,
                accountId: EXPECTED.accountId,
                planId: EXPECTED.freePlanId,
                status: "ACTIVE",
                currentPeriodStart: null,
                currentPeriodEnd: null,
                renewalProcessingAt: lockAt,
                cancelAtPeriodEnd: false,
                pendingPlanId: null,
                pendingPlanEffectiveAt: null,
            },
            data: {
                planId: EXPECTED.growthPlanId,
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

        if (activatedSubscription.count !== 1) {
            throw new Error("Could not safely activate the Growth subscription.");
        }

        if (encryptedAuthorization) {
            const authorization = verified.authorization!;

            await tx.subscriptionPaymentMethod.upsert({
                where: {
                    accountId: EXPECTED.accountId,
                },
                create: {
                    accountId: EXPECTED.accountId,
                    authorizationCodeEncrypted: encryptedAuthorization.encrypted,
                    authorizationCodeIv: encryptedAuthorization.iv,
                    authorizationCodeTag: encryptedAuthorization.tag,
                    reusable: true,
                    autoRenewEnabled: true,
                    consentGrantedAt: paidAt,
                    channel: authorization.channel,
                    cardType: authorization.card_type,
                    bank: authorization.bank,
                    last4: authorization.last4,
                    expMonth: authorization.exp_month,
                    expYear: authorization.exp_year,
                },
                update: {
                    authorizationCodeEncrypted: encryptedAuthorization.encrypted,
                    authorizationCodeIv: encryptedAuthorization.iv,
                    authorizationCodeTag: encryptedAuthorization.tag,
                    reusable: true,
                    autoRenewEnabled: true,
                    consentGrantedAt: paidAt,
                    channel: authorization.channel,
                    cardType: authorization.card_type,
                    bank: authorization.bank,
                    last4: authorization.last4,
                    expMonth: authorization.exp_month,
                    expYear: authorization.exp_year,
                },
            });
        }
    });

    console.log(JSON.stringify({
        result: "RECOVERY_SUCCESSFUL",
        reference: EXPECTED.reference,
        plan: "Growth",
        amountKobo: Number(EXPECTED.amountKobo),
        paidAt,
        periodEnd,
        reusableCardSaved: Boolean(encryptedAuthorization),
    }, null, 2));
}

main()
    .catch((error) => {
        console.error("RECOVERY_ABORTED:", error.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
