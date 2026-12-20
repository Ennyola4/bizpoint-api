import "dotenv/config";
import prisma from "../src/config/prisma.js";

async function main() {
    const subscriptionId = "ee279612-1c9e-4ef7-bfc1-0329f56a37d6";

    const subscription = await prisma.subscription.findUnique({
        where: { id: subscriptionId },
        select: {
            id: true,
            accountId: true,
            currentPeriodStart: true,
            currentPeriodEnd: true,
            renewalProcessingAt: true,
        },
    });

    if (!subscription?.currentPeriodStart) {
        throw new Error("Test subscription or billing period not found.");
    }

    const reference =
        `bizpoint_renewal_${subscription.id}_${subscription.currentPeriodStart.getTime()}`;

    const existingPayment = await prisma.subscriptionPayment.findUnique({
        where: { reference },
        select: {
            reference: true,
            status: true,
            type: true,
            amountKobo: true,
            renewalPeriodStart: true,
            createdAt: true,
        },
    });

    console.log(JSON.stringify({
        subscriptionId: subscription.id,
        accountId: subscription.accountId,
        currentPeriodStart: subscription.currentPeriodStart,
        currentPeriodEnd: subscription.currentPeriodEnd,
        renewalProcessingAt: subscription.renewalProcessingAt,
        expectedRenewalReference: reference,
        existingPayment: existingPayment ? {
            ...existingPayment,
            amountKobo: existingPayment.amountKobo.toString(),
        } : null,
    }, null, 2));
}

main()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
