import "dotenv/config";
import { randomUUID } from "node:crypto";
import prisma from "../src/config/prisma.js";
import { encryptAuthorizationCode } from "../src/modules/billing/payment-method-encryption.js";
import { processDueSubscriptionRenewals } from "../src/modules/billing/billing.service.js";

async function main() {
    const testEmail = `renewal-ambiguous-${randomUUID()}@example.invalid`;

    const growthPlan = await prisma.plan.findUnique({
        where: { code: "GROWTH" },
        select: { id: true, name: true, monthlyPriceKobo: true },
    });

    if (!growthPlan || growthPlan.monthlyPriceKobo <= 0n) {
        throw new Error("Growth plan was not found.");
    }

    const now = new Date();
    const periodStart = new Date(now.getTime() - 48 * 60 * 60 * 1000);
    const periodEnd = new Date(now.getTime() - 60 * 60 * 1000);

    const encrypted = encryptAuthorizationCode(
        `TEST_ONLY_DUMMY_AUTH_${randomUUID()}`,
    );

    const fixture = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
            data: {
                email: testEmail,
                fullName: "BizPoint Ambiguous Renewal Test",
                passwordHash: "TEST_ONLY_NO_LOGIN",
            },
        });

        const account = await tx.account.create({
            data: { ownerUserId: user.id },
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
                authorizationCodeEncrypted: encrypted.encrypted,
                authorizationCodeIv: encrypted.iv,
                authorizationCodeTag: encrypted.tag,
                reusable: true,
                autoRenewEnabled: true,
                consentGrantedAt: now,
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

    console.log("AMBIGUOUS OUTCOME TEST FIXTURE CREATED", {
        email: testEmail,
        accountId: fixture.accountId,
        subscriptionId: fixture.subscriptionId,
        plan: growthPlan.name,
    });

    let simulatedChargeCount = 0;

    const result = await processDueSubscriptionRenewals(
        fixture.accountId,
        async () => {
            simulatedChargeCount++;
            throw new Error("SIMULATED_NETWORK_TIMEOUT");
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
        where: { id: fixture.subscriptionId },
        select: {
            status: true,
            renewalProcessingAt: true,
            gracePeriodEndsAt: true,
        },
    });

    const passed =
        simulatedChargeCount === 1 &&
        result.createdCount === 1 &&
        result.pendingCount === 1 &&
        result.failedCount === 0 &&
        result.reviewRequiredCount === 0 &&
        payment?.status === "PENDING" &&
        payment.type === "RENEWAL" &&
        subscription?.status === "ACTIVE" &&
        subscription.renewalProcessingAt !== null &&
        subscription.gracePeriodEndsAt === null;

    console.log("\nAMBIGUOUS RENEWAL TEST RESULT");
    console.log({
        worker: result,
        simulatedChargeCount,
        payment,
        subscription,
        passed,
    });

    if (!passed) {
        throw new Error("Ambiguous renewal test did not pass.");
    }

    console.log("\nPASS: Ambiguous charge outcome safely remains pending.");
}

main()
    .catch((error) => {
        console.error("TEST FAILED:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
