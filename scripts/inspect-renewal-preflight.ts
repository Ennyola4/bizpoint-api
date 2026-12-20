import "dotenv/config";
import prisma from "../src/config/prisma.js";

async function main() {
    const testAccountId = "cd1103f7-62c7-4f08-b564-323eb9d63ce7";
    const testSubscriptionId = "ee279612-1c9e-4ef7-bfc1-0329f56a37d6";

    const now = new Date();

    const dueSubscriptions = await prisma.subscription.findMany({
        where: {
            status: "ACTIVE",
            currentPeriodEnd: { lte: now },
            cancelAtPeriodEnd: false,
            pendingPlanId: null,
            plan: { monthlyPriceKobo: { gt: 0n } },
        },
        select: {
            id: true,
            accountId: true,
            currentPeriodEnd: true,
            plan: { select: { name: true } },
        },
    });

    const testSubscription = await prisma.subscription.findUnique({
        where: { id: testSubscriptionId },
        select: {
            id: true,
            accountId: true,
            status: true,
            currentPeriodStart: true,
            currentPeriodEnd: true,
            cancelAtPeriodEnd: true,
            pendingPlanId: true,
            plan: {
                select: {
                    name: true,
                    monthlyPriceKobo: true,
                },
            },
            account: {
                select: {
                    owner: { select: { email: true } },
                    paymentMethod: {
                        select: {
                            reusable: true,
                            autoRenewEnabled: true,
                            consentGrantedAt: true,
                            last4: true,
                            authorizationCodeEncrypted: true,
                            authorizationCodeIv: true,
                            authorizationCodeTag: true,
                        },
                    },
                },
            },
        },
    });

    const paymentMethod = testSubscription?.account.paymentMethod;

    console.log(JSON.stringify({
        checkedAt: now.toISOString(),
        currentlyDueSubscriptions: dueSubscriptions.map((item) => ({
            id: item.id,
            accountId: item.accountId,
            plan: item.plan.name,
            currentPeriodEnd: item.currentPeriodEnd,
        })),
        testAccountId,
        testSubscription: testSubscription ? {
            id: testSubscription.id,
            accountId: testSubscription.accountId,
            status: testSubscription.status,
            plan: testSubscription.plan.name,
            monthlyPriceKobo: testSubscription.plan.monthlyPriceKobo.toString(),
            currentPeriodStart: testSubscription.currentPeriodStart,
            currentPeriodEnd: testSubscription.currentPeriodEnd,
            cancelAtPeriodEnd: testSubscription.cancelAtPeriodEnd,
            pendingPlanId: testSubscription.pendingPlanId,
            ownerEmail: testSubscription.account.owner.email,
            paymentMethod: paymentMethod ? {
                reusable: paymentMethod.reusable,
                autoRenewEnabled: paymentMethod.autoRenewEnabled,
                consentGrantedAt: paymentMethod.consentGrantedAt,
                last4: paymentMethod.last4,
                encryptedAuthorizationPresent: Boolean(
                    paymentMethod.authorizationCodeEncrypted &&
                    paymentMethod.authorizationCodeIv &&
                    paymentMethod.authorizationCodeTag
                ),
            } : null,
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
