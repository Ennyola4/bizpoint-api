import "dotenv/config";
import { randomUUID } from "node:crypto";
import prisma from "../src/config/prisma.js";
import { requireFeature } from "../src/middleware/feature.middleware.js";

async function checkFeature(
    businessId: string,
    feature: "priceGuardEnabled" | "customerCreditEnabled",
    featureName: string,
) {
    let statusCode = 200;
    let responseBody: any = null;
    let nextCalled = false;
    let error: unknown = null;

    const req: any = {
        businessContext: {
            businessId,
            businessName: "Grace Period Test",
            membershipId: randomUUID(),
            roleId: randomUUID(),
            roleName: "Owner",
        },
    };

    const res: any = {
        status(code: number) {
            statusCode = code;
            return this;
        },
        json(body: any) {
            responseBody = body;
            return this;
        },
    };

    await requireFeature(feature, featureName)(
        req,
        res,
        (nextError?: unknown) => {
            if (nextError) error = nextError;
            else nextCalled = true;
        },
    );

    if (error) throw error;

    return {
        statusCode,
        nextCalled,
        responseBody,
    };
}

async function main() {
    const expiredSubscriptionId =
        "e927cf5b-8032-41ce-b5d5-f95395167d61";

    const graceSubscriptionId =
        "8f54ab28-080b-43ba-88a5-4d93d1a5f9d5";

    const [expiredSubscription, graceSubscription] = await Promise.all([
        prisma.subscription.findUnique({
            where: { id: expiredSubscriptionId },
            select: {
                status: true,
                accountId: true,
            },
        }),
        prisma.subscription.findUnique({
            where: { id: graceSubscriptionId },
            select: {
                status: true,
                gracePeriodEndsAt: true,
                accountId: true,
            },
        }),
    ]);

    if (!expiredSubscription || !graceSubscription) {
        throw new Error("A grace-period test subscription was not found.");
    }

    if (
        expiredSubscription.status !== "EXPIRED" ||
        graceSubscription.status !== "PAST_DUE" ||
        !graceSubscription.gracePeriodEndsAt ||
        graceSubscription.gracePeriodEndsAt <= new Date()
    ) {
        throw new Error("Test subscription states are not as expected.");
    }

    const [expiredBusiness, graceBusiness] = await Promise.all([
        prisma.business.create({
            data: {
                name: `Expired Grace Test ${randomUUID()}`,
                ownerName: "BizPoint Test",
                accountId: expiredSubscription.accountId,
            },
            select: { id: true },
        }),
        prisma.business.create({
            data: {
                name: `Active Grace Test ${randomUUID()}`,
                ownerName: "BizPoint Test",
                accountId: graceSubscription.accountId,
            },
            select: { id: true },
        }),
    ]);

    const results = {
        expiredPriceGuard: await checkFeature(
            expiredBusiness.id,
            "priceGuardEnabled",
            "Price Guard",
        ),
        expiredCustomerCredit: await checkFeature(
            expiredBusiness.id,
            "customerCreditEnabled",
            "Customer Credit",
        ),
        gracePriceGuard: await checkFeature(
            graceBusiness.id,
            "priceGuardEnabled",
            "Price Guard",
        ),
        graceCustomerCredit: await checkFeature(
            graceBusiness.id,
            "customerCreditEnabled",
            "Customer Credit",
        ),
    };

    const passed =
        results.expiredPriceGuard.statusCode === 403 &&
        !results.expiredPriceGuard.nextCalled &&
        results.expiredCustomerCredit.statusCode === 403 &&
        !results.expiredCustomerCredit.nextCalled &&
        results.gracePriceGuard.nextCalled &&
        results.graceCustomerCredit.nextCalled;

    console.log("\nGRACE-PERIOD FEATURE ACCESS TEST");
    console.log(JSON.stringify({
        expiredSubscription: expiredSubscription.status,
        graceSubscription: graceSubscription.status,
        results,
        passed,
    }, null, 2));

    if (!passed) {
        throw new Error("Grace-period feature access test failed.");
    }

    console.log("\nPASS: Expired subscriptions are denied paid features; active grace retains access.");
}

main()
    .catch((error) => {
        console.error("TEST FAILED:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
