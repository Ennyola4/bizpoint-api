import "dotenv/config";
import { randomUUID } from "node:crypto";
import prisma from "../src/config/prisma.js";
import { encryptAuthorizationCode } from "../src/modules/billing/payment-method-encryption.js";
import { processDueSubscriptionRenewals } from "../src/modules/billing/billing.service.js";

async function main() {
    const testEmail = `renewal-disabled-${randomUUID()}@example.invalid`;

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
                fullName: "BizPoint Renewal Disabled Test",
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
                autoRenewEnabled: false,
                consentGrantedAt: null,
                channel: "card",
                cardType: "test",
                last4: "0000",
            },
        });

        return {
            accountId: account.id,
            subscriptionId: subscription.id,
        };
    });

    console.log("TEST FIXTURE CREATED");
    console.log({
        email: testEmail,
        accountId: fixture.accountId,
        subscriptionId: fixture.subscriptionId,
        plan: growthPlan.name,
        autoRenewEnabled: false,
        periodEnd: periodEnd.toISOString(),
    });

    let simulatedChargeCount = 0;

    const result = await processDueSubscriptionRenewals(
        fixture.accountId,
        async () => {
            simulatedChargeCount++;

            throw new Error(
                "TEST FAILED: A charge was attempted despite auto-renew being disabled.",
            );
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
        simulatedChargeCount === 0 &&
        result.createdCount === 0 &&
        result.failedCount === 0 &&
        result.pastDueCount === 1 &&
        payment === null &&
        subscription?.status === "PAST_DUE" &&
        gracePeriodValid &&
        subscription.renewalProcessingAt === null;

    console.log("\nAUTO-RENEW DISABLED TEST RESULT");
    console.log({
        worker: result,
        simulatedChargeCount,
        payment,
        subscription,
        gracePeriodValid,
        passed,
    });

    if (!passed) {
        throw new Error(
            "Auto-renew disabled test did not pass. Inspect the output.",
        );
    }

    console.log(
        "\nPASS: No charge was attempted because automatic renewal was disabled.",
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