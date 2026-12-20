import "dotenv/config";
import prisma from "../src/config/prisma.js";
import { processDueSubscriptionRenewals } from "../src/modules/billing/billing.service.js";

async function main() {
    const accountId = "cd1103f7-62c7-4f08-b564-323eb9d63ce7";
    const subscriptionId = "ee279612-1c9e-4ef7-bfc1-0329f56a37d6";

    const subscription = await prisma.subscription.findUnique({
        where: { id: subscriptionId },
        select: {
            id: true,
            accountId: true,
            status: true,
            currentPeriodStart: true,
            currentPeriodEnd: true,
            renewalProcessingAt: true,
            cancelAtPeriodEnd: true,
            pendingPlanId: true,
            plan: { select: { name: true } },
        },
    });

    if (
        !subscription ||
        subscription.accountId !== accountId ||
        subscription.status !== "ACTIVE" ||
        subscription.plan.name !== "Growth" ||
        !subscription.currentPeriodStart ||
        !subscription.currentPeriodEnd ||
        subscription.renewalProcessingAt !== null ||
        subscription.cancelAtPeriodEnd ||
        subscription.pendingPlanId !== null
    ) {
        throw new Error("Test subscription failed its safety checks. No changes made.");
    }

    const reference =
        `bizpoint_renewal_${subscriptionId}_${subscription.currentPeriodStart.getTime()}`;

    const existingPayment = await prisma.subscriptionPayment.findUnique({
        where: { reference },
        select: { status: true },
    });

    if (existingPayment) {
        throw new Error(
            `A renewal payment already exists (${existingPayment.status}). No changes made.`,
        );
    }

    const simulatedExpiry = new Date(Date.now() - 60_000);

    const updated = await prisma.subscription.updateMany({
        where: {
            id: subscriptionId,
            accountId,
            status: "ACTIVE",
            planId: "acc83708-201f-4f82-8763-b6b73125befe",
            currentPeriodStart: subscription.currentPeriodStart,
            currentPeriodEnd: subscription.currentPeriodEnd,
            renewalProcessingAt: null,
            cancelAtPeriodEnd: false,
            pendingPlanId: null,
        },
        data: {
            currentPeriodEnd: simulatedExpiry,
        },
    });

    if (updated.count !== 1) {
        throw new Error("Could not safely prepare the test subscription. Worker not called.");
    }

    console.log("Test subscription expiry simulated.");
    console.log("Running renewal worker for the test account only...");

    const result = await processDueSubscriptionRenewals(accountId);

    console.log("Renewal worker result:");
    console.log(JSON.stringify(result, null, 2));

    const finalState = await prisma.subscription.findUnique({
        where: { id: subscriptionId },
        select: {
            status: true,
            currentPeriodStart: true,
            currentPeriodEnd: true,
            renewalProcessingAt: true,
            plan: { select: { name: true } },
        },
    });

    const payment = await prisma.subscriptionPayment.findUnique({
        where: { reference },
        select: {
            status: true,
            amountKobo: true,
            paidAt: true,
            channel: true,
            gatewayResponse: true,
        },
    });

    console.log("Final subscription state:");
    console.log(JSON.stringify(finalState, null, 2));

    console.log("Renewal payment state:");
    console.log(JSON.stringify(payment, (_, value) =>
        typeof value === "bigint" ? value.toString() : value, 2));
}

main()
    .catch((error) => {
        console.error("RENEWAL TEST ERROR:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
