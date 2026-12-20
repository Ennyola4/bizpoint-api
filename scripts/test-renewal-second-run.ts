import "dotenv/config";
import prisma from "../src/config/prisma.js";
import { processDueSubscriptionRenewals } from "../src/modules/billing/billing.service.js";

async function main() {
    const result = await processDueSubscriptionRenewals(
        "cd1103f7-62c7-4f08-b564-323eb9d63ce7"
    );

    console.log(JSON.stringify(result, null, 2));
}

main()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
