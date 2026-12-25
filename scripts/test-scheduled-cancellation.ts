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
        const cancelledUser = await tx.user.create({
            data: {
                email: `scheduled-cancel-${randomUUID()}@example.invalid`,
                fullName: "BizPoint Scheduled Cancellation Test",
                passwordHash: "TEST_ONLY_NO_LOGIN",
            },
        });

        const cancelledAccount = await tx.account.create({
            data: {
                ownerUserId: cancelledUser.id,
            },
        });

        const dueSubscription = await tx.subscription.create({
            data: {
                accountId: cancelledAccount.id,
                planId: growthPlan.id,
                status: "ACTIVE",
                currentPeriodStart: new Date(now.getTime() - 31 * 86400000),
                currentPeriodEnd: new Date(now.getTime() - 1000),
                cancelAtPeriodEnd: true,
            },
        });

        const futureUser = await tx.user.create({
            data: {
                email: `scheduled-cancel-future-${randomUUID()}@example.invalid`,
                fullName: "BizPoint Future Cancellation Test",
                passwordHash: "TEST_ONLY_NO_LOGIN",
            },
        });

        const futureAccount = await tx.account.create({
            data: {
                ownerUserId: futureUser.id,
            },
        });

        const futureSubscription = await tx.subscription.create({
            data: {
                accountId: futureAccount.id,
                planId: growthPlan.id,
                status: "ACTIVE",
                currentPeriodStart: now,
                currentPeriodEnd: new Date(now.getTime() + 7 * 86400000),
                cancelAtPeriodEnd: true,
            },
        });

        return {
            dueSubscriptionId: dueSubscription.id,
            futureSubscriptionId: futureSubscription.id,
        };
    });

    console.log("TEST FIXTURES CREATED", {
        plan: growthPlan.name,
        ...fixtures,
    });

    const result = await processExpiredSubscriptions(
        fixtures.dueSubscriptionId,
    );

    const [cancelled, future] = await Promise.all([
        prisma.subscription.findUnique({
            where: { id: fixtures.dueSubscriptionId },
            select: {
                status: true,
                cancelAtPeriodEnd: true,
                currentPeriodEnd: true,
            },
        }),
        prisma.subscription.findUnique({
            where: { id: fixtures.futureSubscriptionId },
            select: {
                status: true,
                cancelAtPeriodEnd: true,
                currentPeriodEnd: true,
            },
        }),
    ]);

    const passed =
        result.processedCount === 1 &&
        result.cancelledCount === 1 &&
        result.expiredCount === 0 &&
        cancelled?.status === "CANCELLED" &&
        cancelled.cancelAtPeriodEnd === false &&
        future?.status === "ACTIVE" &&
        future.cancelAtPeriodEnd === true;

    console.log("\nSCHEDULED CANCELLATION TEST RESULT");
    console.log({
        result,
        cancelled,
        future,
        passed,
    });

    if (!passed) {
        throw new Error("Scheduled cancellation test failed.");
    }

    console.log(
        "\nPASS: Due scheduled cancellation was processed; future cancellation remained active.",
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
