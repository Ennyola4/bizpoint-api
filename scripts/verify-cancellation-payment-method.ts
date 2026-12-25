import "dotenv/config";
import prisma from "../src/config/prisma.js";

const accountId = "cd1103f7-62c7-4f08-b564-323eb9d63ce7";

const method = await prisma.subscriptionPaymentMethod.findUnique({
    where: { accountId },
    select: {
        reusable: true,
        autoRenewEnabled: true,
        consentGrantedAt: true,
        channel: true,
        cardType: true,
        bank: true,
        last4: true,
    },
});

console.log("PAYMENT METHOD VERIFICATION");
console.log(method);

await prisma.$disconnect();
