import "dotenv/config";
import prisma from "../src/config/prisma.js";

async function main() {
    const payment = await prisma.subscriptionPayment.findUnique({
        where: {
            reference: "bizpoint_e5e5db290c3427b848e4fa5a231fd464",
        },
        select: {
            status: true,
            type: true,
            amountKobo: true,
            paidAt: true,
            periodEnd: true,
            subscription: {
                select: {
                    status: true,
                    plan: { select: { name: true } },
                    currentPeriodStart: true,
                    currentPeriodEnd: true,
                    renewalProcessingAt: true,
                    account: {
                        select: {
                            paymentMethod: {
                                select: {
                                    reusable: true,
                                    autoRenewEnabled: true,
                                    consentGrantedAt: true,
                                    last4: true,
                                },
                            },
                        },
                    },
                },
            },
        },
    });

    console.log(JSON.stringify(payment, (_, value) =>
        typeof value === "bigint" ? value.toString() : value, 2));
}

main()
    .catch((error) => {
        console.error(error.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
