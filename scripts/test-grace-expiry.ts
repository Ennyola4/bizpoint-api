import "dotenv/config";
import { randomUUID } from "node:crypto";
import prisma from "../src/config/prisma.js";
import { processExpiredSubscriptions } from "../src/modules/billing/billing.service.js";

async function main() {
    const growthPlan = await prisma.plan.findUnique({
        where: { code: "GROWTH" },
        select: { id: true, name: true },
    });

    if (!growthPlan) {
        throw new Error("Growth plan was not found.");
    }

    const now = new Date();

    const fixtures = await prisma.$transaction(async (tx) => {
        const expiredUser = await tx.user.create({
            data: {
                email: `grace-expired-${randomUUID()}@example.invalid`,
                fullName: "BizPoint Expired Grace Test",
                passwordHash: "TEST_ONLY_NO_LOGIN",
            },
        });

        const expiredAccount = await tx.account.create({
            data: {
                ownerUserId: expiredUser.id,
            },
        });

        const expiredSubscription = await tx.subscription.create({
            data: {
                accountId: expiredAccount.id,
                planId: growthPlan.id,
                status: "PAST_DUE",
                currentPeriodStart: new Date(now.getTime() - 10 * 86400000),
                currentPeriodEnd: new Date(now.getTime() - 8 * 86400000),
                gracePeriodEndsAt: new Date(now.getTime() - 1000),
                cancelAtPeriodEnd: false,
            },
        });

        const graceUser = await tx.user.create({
            data: {
                email: `grace-active-${randomUUID()}@example.invalid`,
                fullName: "BizPoint Active Grace Test",
                passwordHash: "TEST_ONLY_NO_LOGIN",
            },
        });

        const graceAccount = await tx.account.create({
            data: {
                ownerUserId: graceUser.id,
            },
        });

        const activeGraceSubscription = await tx.subscription.create({
            data: {
                accountId: graceAccount.id,
                planId: growthPlan.id,
                status: "PAST_DUE",
                currentPeriodStart: new Date(now.getTime() - 10 * 86400000),
                currentPeriodEnd: new Date(now.getTime() - 8 * 86400000),
                gracePeriodEndsAt: new Date(now.getTime() + 86400000),
                cancelAtPeriodEnd: false,
            },
        });

        return {
            expiredSubscriptionId: expiredSubscription.id,
            activeGraceSubscriptionId: activeGraceSubscription.id,
        };
    });

    console.log("TEST FIXTURES CREATED", {
        plan: growthPlan.name,
        ...fixtures,
    });

    const result = await processExpiredSubscriptions(
        fixtures.expiredSubscriptionId,
    );

    const [expired, stillInGrace] = await Promise.all([
        prisma.subscription.findUnique({
            where: { id: fixtures.expiredSubscriptionId },
            select: { status: true, gracePeriodEndsAt: true },
        }),
        prisma.subscription.findUnique({
            where: { id: fixtures.activeGraceSubscriptionId },
            select: { status: true, gracePeriodEndsAt: true },
        }),
    ]);

    const passed =
        result.processedCount === 1 &&
        expired?.status === "EXPIRED" &&
        stillInGrace?.status === "PAST_DUE";

    console.log("\nGRACE EXPIRY TEST RESULT");
    console.log({
        processedCount: result.processedCount,
        expired,
        stillInGrace,
        passed,
    });

    if (!passed) {
        throw new Error("Grace expiry test failed.");
    }

    console.log(
        "\nPASS: Expired grace period was processed; future grace period was preserved.",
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