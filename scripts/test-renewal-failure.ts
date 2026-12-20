import "dotenv/config";
import { randomUUID } from "node:crypto";
import prisma from "../src/config/prisma.js";
import { encryptAuthorizationCode } from "../src/modules/billing/payment-method-encryption.js";
import { processDueSubscriptionRenewals } from "../src/modules/billing/billing.service.js";

async function main() {
    const testEmail = `renewal-failure-${randomUUID()}@example.invalid`;

    const growthPlan = await prisma.plan.findUnique({
        where: { code: "GROWTH" },
        select: {
            id: true,
            name: true,
            monthlyPriceKobo: true,
        },
    });

    if (!growthPlan || growthPlan.monthlyPriceKobo <= 0n) {
        throw new Error("Active Growth plan was not found.");
    }

    const now = new Date();
    const periodStart = new Date(now.getTime() - 48 * 60 * 60 * 1000);
    const periodEnd = new Date(now.getTime() - 60 * 60 * 1000);

    const encryptedAuthorization = encryptAuthorizationCode(
        `TEST_ONLY_DUMMY_AUTH_${randomUUID()}`,
    );

    const fixture = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
            data: {
                email: testEmail,
                fullName: "BizPoint Renewal Failure Test",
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
                currentPeriodStart: periodStart,
                currentPeriodEnd: periodEnd,
                cancelAtPeriodEnd: false,
            },
        });

        await tx.subscriptionPaymentMethod.create({
            data: {
                accountId: account.id,
                authorizationCodeEncrypted: encryptedAuthorization.encrypted,
                authorizationCodeIv: encryptedAuthorization.iv,
                authorizationCodeTag: encryptedAuthorization.tag,
                reusable: true,
                autoRenewEnabled: true,
                consentGrantedAt: now,
                channel: "card",
                cardType: "test",
                last4: "0000",
            },
        });

        return {
            userId: user.id,
            accountId: account.id,
            subscriptionId: subscription.id,
            periodStart,
        };
    });

    console.log("TEST FIXTURE CREATED");
    console.log({
        email: testEmail,
        accountId: fixture.accountId,
        subscriptionId: fixture.subscriptionId,
        plan: growthPlan.name,
        periodEnd: periodEnd.toISOString(),
    });

    let simulatedChargeCount = 0;

    const result = await processDueSubscriptionRenewals(
        fixture.accountId,
        async (input) => {
            simulatedChargeCount++;

            console.log("SIMULATING CONFIRMED PAYSTACK FAILURE", {
                reference: input.reference,
                amountKobo: input.amountKobo,
                email: input.email,
            });

            return {
                status: "failed",
                reference: input.reference,
                amount: input.amountKobo,
                currency: "NGN",
                message: "Simulated test failure",
                gateway_response: "Simulated test failure",
            };
        },
    );

    const payment = await prisma.subscriptionPayment.findFirst({
        where: {
            subscriptionId: fixture.subscriptionId,
            type: "RENEWAL",
        },
        select: {
            reference: true,
            status: true,
            amountKobo: true,
            type: true,
        },
    });

    const subscription = await prisma.subscription.findUnique({
        where: {
            id: fixture.subscriptionId,
        },
        select: {
            status: true,
            gracePeriodEndsAt: true,
            renewalProcessingAt: true,
            currentPeriodStart: true,
            currentPeriodEnd: true,
        },
    });

    const verificationTime = new Date();
    const gracePeriodValid =
        subscription?.gracePeriodEndsAt !== null &&
        subscription?.gracePeriodEndsAt !== undefined &&
        subscription.gracePeriodEndsAt.getTime() > verificationTime.getTime() &&
        subscription.gracePeriodEndsAt.getTime() <=
            verificationTime.getTime() + 7 * 24 * 60 * 60 * 1000 + 5000;

    const passed =
        simulatedChargeCount === 1 &&
        result.createdCount === 1 &&
        result.failedCount === 1 &&
        payment?.status === "FAILED" &&
        payment.type === "RENEWAL" &&
        subscription?.status === "PAST_DUE" &&
        gracePeriodValid &&
        subscription.renewalProcessingAt === null;

    console.log("\nRENEWAL FAILURE TEST RESULT");
    console.log({
        worker: result,
        simulatedChargeCount,
        payment,
        subscription,
        gracePeriodValid,
        passed,
    });

    if (!passed) {
        throw new Error("Renewal failure test did not pass. Inspect the output.");
    }

    console.log("\nPASS: Confirmed renewal failure was handled correctly.");
}

main()
    .catch((error) => {
        console.error("TEST FAILED:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
