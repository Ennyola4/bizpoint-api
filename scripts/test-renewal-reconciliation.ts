import "dotenv/config";
import prisma from "../src/config/prisma.js";
import {
    reconcilePendingRenewalPayments,
} from "../src/modules/billing/billing.service.js";
import type {
    PaystackVerifiedTransaction,
} from "../src/modules/billing/paystack.service.js";

const reference =
    "bizpoint_renewal_e89b7e03-5898-4fb7-a50e-2789f7e49893_1797601426746";

async function main() {
    const payment = await prisma.subscriptionPayment.findUnique({
        where: { reference },
        include: {
            subscription: {
                select: {
                    id: true,
                    status: true,
                    currentPeriodEnd: true,
                    renewalProcessingAt: true,
                    gracePeriodEndsAt: true,
                },
            },
        },
    });

    if (!payment || payment.status !== "PENDING") {
        throw new Error(
            "Expected the ambiguous renewal payment to remain PENDING.",
        );
    }

    if (payment.type !== "RENEWAL") {
        throw new Error("The selected payment is not a renewal.");
    }

    if (!payment.subscription.renewalProcessingAt) {
        throw new Error("Expected the renewal processing lock to remain held.");
    }

    const paidAt = new Date();
    const simulatedVerification: PaystackVerifiedTransaction = {
        id: 9999999999,
        status: "success",
        reference,
        amount: Number(payment.amountKobo),
        currency: "NGN",
        channel: "card",
        paid_at: paidAt.toISOString(),
        gateway_response: "Successful - simulated reconciliation test",
        customer: {
            email: "renewal-ambiguous-test@example.invalid",
        },
    };

    let simulatedVerificationCount = 0;

    const result = await reconcilePendingRenewalPayments({
        reference,
        verifyFn: async (requestedReference) => {
            simulatedVerificationCount++;

            if (requestedReference !== reference) {
                throw new Error("Unexpected payment reference.");
            }

            return simulatedVerification;
        },
    });

    const updatedPayment = await prisma.subscriptionPayment.findUnique({
        where: { reference },
        select: {
            status: true,
            paidAt: true,
            periodStart: true,
            periodEnd: true,
            channel: true,
        },
    });

    const updatedSubscription = await prisma.subscription.findUnique({
        where: { id: payment.subscriptionId },
        select: {
            status: true,
            currentPeriodStart: true,
            currentPeriodEnd: true,
            renewalProcessingAt: true,
            gracePeriodEndsAt: true,
        },
    });

    const passed =
        result.checkedCount === 1 &&
        result.successfulCount === 1 &&
        result.pendingCount === 0 &&
        result.errorCount === 0 &&
        simulatedVerificationCount === 2 &&
        updatedPayment?.status === "SUCCESSFUL" &&
        updatedPayment.channel === "card" &&
        updatedPayment.paidAt?.getTime() === paidAt.getTime() &&
        updatedSubscription?.status === "ACTIVE" &&
        updatedSubscription.renewalProcessingAt === null &&
        updatedSubscription.gracePeriodEndsAt === null &&
        updatedSubscription.currentPeriodStart?.getTime() ===
            paidAt.getTime();

    console.log("\nRECONCILIATION SUCCESS TEST RESULT");
    console.log({
        result,
        simulatedVerificationCount,
        payment: updatedPayment,
        subscription: updatedSubscription,
        passed,
    });

    if (!passed) {
        throw new Error("Reconciliation success test did not pass.");
    }

    console.log(
        "\nPASS: Reconciliation confirmed and activated the pending renewal.",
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
