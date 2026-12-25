import "dotenv/config";
import { randomUUID } from "node:crypto";
import prisma from "../src/config/prisma.js";
import {
    processSubscriptionPayment,
} from "../src/modules/billing/billing.service.js";
import type {
    PaystackVerifiedTransaction,
} from "../src/modules/billing/paystack.service.js";

async function main() {
    const [growthPlan, businessPlan] = await Promise.all([
        prisma.plan.findUnique({
            where: { code: "GROWTH" },
            select: { id: true, name: true },
        }),
        prisma.plan.findUnique({
            where: { code: "BUSINESS" },
            select: { id: true, name: true, monthlyPriceKobo: true },
        }),
    ]);

    if (!growthPlan || !businessPlan) {
        throw new Error("Required subscription plans were not found.");
    }

    const reference = `bizpoint_test_upgrade_cancel_${randomUUID()}`;
    const paidAt = new Date();

    const fixture = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
            data: {
                email: `upgrade-cancel-${randomUUID()}@example.invalid`,
                fullName: "BizPoint Upgrade After Cancellation Test",
                passwordHash: "TEST_ONLY_NO_LOGIN",
            },
        });

        const account = await tx.account.create({
            data: {
                ownerUserId: user.id,
            },
        });

        const subscription = await tx.subscription.create({
            data: {
                accountId: account.id,
                planId: growthPlan.id,
                status: "ACTIVE",
                currentPeriodStart: new Date(
                    paidAt.getTime() - 15 * 86400000,
                ),
                currentPeriodEnd: new Date(
                    paidAt.getTime() + 15 * 86400000,
                ),
                cancelAtPeriodEnd: true,
                renewalProcessingAt: paidAt,
            },
        });

        const payment = await tx.subscriptionPayment.create({
            data: {
                subscriptionId: subscription.id,
                targetPlanId: businessPlan.id,
                reference,
                amountKobo: businessPlan.monthlyPriceKobo,
                currency: "NGN",
                status: "PENDING",
                type: "CHECKOUT",
                autoRenewRequested: false,
            },
        });

        return {
            userId: user.id,
            accountId: account.id,
            subscriptionId: subscription.id,
            paymentId: payment.id,
        };
    });

    console.log("TEST FIXTURE CREATED", {
        reference,
        growthPlan: growthPlan.name,
        targetPlan: businessPlan.name,
        ...fixture,
    });

    const simulatedVerification: PaystackVerifiedTransaction = {
        id: 9999999999,
        status: "success",
        reference,
        amount: Number(businessPlan.monthlyPriceKobo),
        currency: "NGN",
        channel: "card",
        paid_at: paidAt.toISOString(),
        gateway_response: "Successful - simulated upgrade test",
        customer: {
            email: `upgrade-cancel-test@example.invalid`,
        },
    };

    const result = await processSubscriptionPayment(
        reference,
        async (requestedReference) => {
            if (requestedReference !== reference) {
                throw new Error("Unexpected payment reference.");
            }

            return simulatedVerification;
        },
    );

    const [payment, subscription] = await Promise.all([
        prisma.subscriptionPayment.findUnique({
            where: { id: fixture.paymentId },
            select: {
                status: true,
                type: true,
                paidAt: true,
                periodStart: true,
                periodEnd: true,
                channel: true,
            },
        }),
        prisma.subscription.findUnique({
            where: { id: fixture.subscriptionId },
            select: {
                planId: true,
                status: true,
                currentPeriodStart: true,
                currentPeriodEnd: true,
                cancelAtPeriodEnd: true,
                renewalProcessingAt: true,
                pendingPlanId: true,
                pendingPlanEffectiveAt: true,
            },
        }),
    ]);

    const passed =
        payment?.status === "SUCCESSFUL" &&
        payment.type === "CHECKOUT" &&
        payment.channel === "card" &&
        payment.paidAt?.getTime() === paidAt.getTime() &&
        subscription?.planId === businessPlan.id &&
        subscription.status === "ACTIVE" &&
        subscription.cancelAtPeriodEnd === false &&
        subscription.currentPeriodStart?.getTime() === paidAt.getTime() &&
        subscription.currentPeriodEnd !== null &&
        subscription.currentPeriodEnd.getTime() > paidAt.getTime() &&
        subscription.renewalProcessingAt === null &&
        subscription.pendingPlanId === null &&
        subscription.pendingPlanEffectiveAt === null;

    console.log("\nUPGRADE AFTER SCHEDULED CANCELLATION TEST RESULT");
    console.log({
        result,
        payment,
        subscription,
        expectedPlan: businessPlan.name,
        passed,
    });

    if (!passed) {
        throw new Error("Upgrade after scheduled cancellation test failed.");
    }

    console.log(
        "\nPASS: Successful upgrade activated the new plan and cleared scheduled cancellation.",
    );
}

main()
    .catch((error) => {
        console.error("TEST FAILED:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
