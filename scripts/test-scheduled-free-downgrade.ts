import "dotenv/config";
import { randomUUID } from "node:crypto";
import prisma from "../src/config/prisma.js";
import { processScheduledFreeDowngrades } from "../src/modules/billing/billing.service.js";

async function main() {
    const [growthPlan, freePlan] = await Promise.all([
        prisma.plan.findUnique({ where: { code: "GROWTH" }, select: { id: true } }),
        prisma.plan.findUnique({ where: { code: "FREE" }, select: { id: true } }),
    ]);

    if (!growthPlan || !freePlan) {
        throw new Error("Growth or Free plan was not found.");
    }

    const now = new Date();

    async function createFixture(name: string, effectiveAt: Date) {
        const user = await prisma.user.create({
            data: {
                email: `${name}-${randomUUID()}@example.invalid`,
                fullName: "BizPoint Scheduled Downgrade Test",
                passwordHash: "TEST_ONLY_NO_LOGIN",
            },
        });

        const account = await prisma.account.create({
            data: { ownerUserId: user.id },
        });

        const subscription = await prisma.subscription.create({
            data: {
                accountId: account.id,
                planId: growthPlan.id,
                status: "ACTIVE",
                currentPeriodStart: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
                currentPeriodEnd: new Date(now.getTime() - 60 * 60 * 1000),
                pendingPlanId: freePlan.id,
                pendingPlanEffectiveAt: effectiveAt,
                cancelAtPeriodEnd: false,
            },
        });

        return subscription.id;
    }

    const dueSubscriptionId = await createFixture(
        "downgrade-due",
        new Date(now.getTime() - 1000),
    );

    const futureSubscriptionId = await createFixture(
        "downgrade-future",
        new Date(now.getTime() + 24 * 60 * 60 * 1000),
    );

    const result = await processScheduledFreeDowngrades();

    const [dueSubscription, futureSubscription] = await Promise.all([
        prisma.subscription.findUnique({
            where: { id: dueSubscriptionId },
            select: {
                planId: true,
                status: true,
                currentPeriodStart: true,
                currentPeriodEnd: true,
                gracePeriodEndsAt: true,
                cancelAtPeriodEnd: true,
                pendingPlanId: true,
                pendingPlanEffectiveAt: true,
            },
        }),
        prisma.subscription.findUnique({
            where: { id: futureSubscriptionId },
            select: {
                planId: true,
                status: true,
                pendingPlanId: true,
                pendingPlanEffectiveAt: true,
            },
        }),
    ]);

    const duePassed =
        dueSubscription?.planId === freePlan.id &&
        dueSubscription.status === "ACTIVE" &&
        dueSubscription.currentPeriodStart === null &&
        dueSubscription.currentPeriodEnd === null &&
        dueSubscription.gracePeriodEndsAt === null &&
        dueSubscription.cancelAtPeriodEnd === false &&
        dueSubscription.pendingPlanId === null &&
        dueSubscription.pendingPlanEffectiveAt === null;

    const futurePassed =
        futureSubscription?.planId === growthPlan.id &&
        futureSubscription.status === "ACTIVE" &&
        futureSubscription.pendingPlanId === freePlan.id &&
        futureSubscription.pendingPlanEffectiveAt !== null &&
        futureSubscription.pendingPlanEffectiveAt.getTime() > Date.now();

    const passed =
        result.processedCount === 1 &&
        duePassed &&
        futurePassed;

    console.log("\nSCHEDULED FREE DOWNGRADE TEST");
    console.log({
        processorResult: result,
        dueSubscription,
        futureSubscription,
        duePassed,
        futurePassed,
        passed,
    });

    if (!passed) {
        throw new Error("Scheduled Free downgrade test failed.");
    }

    console.log("\nPASS: Due downgrade applied; future downgrade preserved.");
}

main()
    .catch((error) => {
        console.error("TEST FAILED:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
