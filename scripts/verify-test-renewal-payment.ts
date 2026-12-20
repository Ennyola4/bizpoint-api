import "dotenv/config";
import prisma from "../src/config/prisma.js";

async function main() {
    const reference = "bizpoint_renewal_ee279612-1c9e-4ef7-bfc1-0329f56a37d6_1797749609000";

    const payment = await prisma.subscriptionPayment.findUnique({
        where: { reference },
        select: {
            reference: true,
            status: true,
            type: true,
            amountKobo: true,
            paidAt: true,
            subscription: {
                select: {
                    accountId: true,
                    status: true,
                    currentPeriodStart: true,
                    currentPeriodEnd: true,
                },
            },
        },
    });

    console.log(JSON.stringify(payment, (_, value) =>
        typeof value === "bigint" ? value.toString() : value, 2));
}

main()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
