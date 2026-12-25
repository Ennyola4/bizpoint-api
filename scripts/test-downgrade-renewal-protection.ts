import "dotenv/config";
import { randomUUID } from "node:crypto";
import prisma from "../src/config/prisma.js";
import {
    initializeSubscriptionCheckout,
    processDueSubscriptionRenewals,
} from "../src/modules/billing/billing.service.js";

async function createTestAccount(
    name: string,
    periodEnd: Date,
    pendingPlanId?: string,
    pendingPlanEffectiveAt?: Date,
) {
    const user = await prisma.user.create({
        data: {
            email: `${name}-${randomUUID()}@example.invalid`,
            fullName: "BizPoint Downgrade Test",
            passwordHash: "TEST_ONLY_NO_LOGIN",
        },
    });

    const account = await prisma.account.create({
        data: { ownerUserId: user.id },
    });

    const subscription = await prisma.subscription.create({
        data: {
            accountId: account.id,
            planId: growthPlan!.id,
            status: "ACTIVE",
            currentPeriodStart: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
            currentPeriodEnd: periodEnd,
            cancelAtPeriodEnd: false,
            ...(pendingPlanId
                ? {
                    pendingPlanId,
                    pendingPlanEffectiveAt,
                }
                : {}),
        },
    });

    return {
        userId: user.id,
        accountId: account.id,
        subscriptionId: subscription.id,
    };
}

let growthPlan: { id: string; name: string; monthlyPriceKobo: bigint } | null;

async function main() {
    growthPlan = await prisma.plan.findUnique({
        where: { code: "GROWTH" },
        select: {
            id: true,
            name: true,
            monthlyPriceKobo: true,
        },
    });

    const freePlan = await prisma.plan.findUnique({
        where: { code: "FREE" },
        select: { id: true, name: true },
    });

    if (!growthPlan || !freePlan || growthPlan.monthlyPriceKobo <= 0n) {
        throw new Error("Growth or Free plan was not found.");
    }

    // TEST A: Schedule a Free downgrade during an active paid period.
    const futurePeriodEnd = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const schedulingFixture = await createTestAccount(
        "downgrade-scheduling",
        futurePeriodEnd,
    );

    const schedulingResult = await initializeSubscriptionCheckout(
        schedulingFixture.userId,
        freePlan.id,
        false,
    );

    const scheduledSubscription = await prisma.subscription.findUnique({
        where: { id: schedulingFixture.subscriptionId },
        select: {
            planId: true,
            status: true,
            currentPeriodEnd: true,
            pendingPlanId: true,
            pendingPlanEffectiveAt: true,
        },
    });

    const schedulingPassed =
        schedulingResult.type === "DOWNGRADE_SCHEDULED" &&
        scheduledSubscription?.planId === growthPlan.id &&
        scheduledSubscription.status === "ACTIVE" &&
        scheduledSubscription.pendingPlanId === freePlan.id &&
        scheduledSubscription.pendingPlanEffectiveAt?.getTime() ===
            futurePeriodEnd.getTime() &&
        scheduledSubscription.currentPeriodEnd?.getTime() ===
            futurePeriodEnd.getTime();

    console.log("\nTEST A: DOWNGRADE SCHEDULING");
    console.log({
        schedulingResult,
        scheduledSubscription,
        schedulingPassed,
    });

    if (!schedulingPassed) {
        throw new Error("Downgrade scheduling test failed.");
    }

    // TEST B: A due subscription with a future-effective downgrade
    // must be excluded from automatic renewal.
    const now = new Date();
    const duePeriodEnd = new Date(now.getTime() - 60 * 60 * 1000);
    const futureDowngradeDate = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    const renewalFixture = await createTestAccount(
        "downgrade-renewal-block",
        duePeriodEnd,
        freePlan.id,
        futureDowngradeDate,
    );

    let simulatedChargeCount = 0;

    const workerResult = await processDueSubscriptionRenewals(
        renewalFixture.accountId,
        async () => {
            simulatedChargeCount++;
            throw new Error(
                "TEST FAILED: Renewal charge attempted despite pending downgrade.",
            );
        },
    );

    const renewalPayment = await prisma.subscriptionPayment.findFirst({
        where: {
            subscriptionId: renewalFixture.subscriptionId,
            type: "RENEWAL",
        },
        select: {
            reference: true,
            status: true,
        },
    });

    const renewalSubscription = await prisma.subscription.findUnique({
        where: { id: renewalFixture.subscriptionId },
        select: {
            status: true,
            planId: true,
            pendingPlanId: true,
            pendingPlanEffectiveAt: true,
            renewalProcessingAt: true,
        },
    });

    const renewalProtectionPassed =
        simulatedChargeCount === 0 &&
        workerResult.createdCount === 0 &&
        workerResult.pastDueCount === 0 &&
        workerResult.failedCount === 0 &&
        workerResult.pendingCount === 0 &&
        renewalPayment === null &&
        renewalSubscription?.status === "ACTIVE" &&
        renewalSubscription.planId === growthPlan.id &&
        renewalSubscription.pendingPlanId === freePlan.id &&
        renewalSubscription.renewalProcessingAt === null;

    console.log("\nTEST B: PENDING DOWNGRADE BLOCKS RENEWAL");
    console.log({
        workerResult,
        simulatedChargeCount,
        renewalPayment,
        renewalSubscription,
        renewalProtectionPassed,
    });

    if (!renewalProtectionPassed) {
        throw new Error("Pending downgrade renewal protection test failed.");
    }

    console.log("\nPASS: Both downgrade tests passed.");
}

main()
    .catch((error) => {
        console.error("TEST FAILED:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
