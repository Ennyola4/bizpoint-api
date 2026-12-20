import "dotenv/config";
import prisma from "../src/config/prisma.js";
import {
    reconcilePendingRenewalPayments,
} from "../src/modules/billing/billing.service.js";

async function main() {
    const reference =
        "bizpoint_renewal_e89b7e03-5898-4fb7-a50e-2789f7e49893_1797601426746";

    let verificationCount = 0;

    const result = await reconcilePendingRenewalPayments({
        reference,
        verifyFn: async () => {
            verificationCount++;
            throw new Error("Verifier should not be called.");
        },
    });

    const payment = await prisma.subscriptionPayment.findUnique({
        where: { reference },
        select: { status: true },
    });

    const passed =
        result.checkedCount === 0 &&
        result.successfulCount === 0 &&
        verificationCount === 0 &&
        payment?.status === "SUCCESSFUL";

    console.log({
        result,
        verificationCount,
        payment,
        passed,
    });

    if (!passed) {
        throw new Error("Reconciliation idempotency test failed.");
    }

    console.log("PASS: Successful renewal was not processed again.");
}

main()
    .catch((error) => {
        console.error("TEST FAILED:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
