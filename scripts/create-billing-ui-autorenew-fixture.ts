import "dotenv/config";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import prisma from "../src/config/prisma.js";
import { encryptAuthorizationCode } from "../src/modules/billing/payment-method-encryption.js";

async function main() {
    const suffix = randomUUID().slice(0, 8);
    const email = `billing-ui-autorenew-${suffix}@example.com`;
    const password = "BizPoint-Test-2026!";
    const now = new Date();
    const periodEnd = new Date(now);
    periodEnd.setMonth(periodEnd.getMonth() + 1);

    const growthPlan = await prisma.plan.findUnique({
        where: { code: "GROWTH" },
        select: { id: true, name: true },
    });

    if (!growthPlan) {
        throw new Error("Growth plan was not found.");
    }

    const user = await prisma.user.create({
        data: {
            email,
            fullName: "BizPoint Billing UI Test",
            passwordHash: await bcrypt.hash(password, 12),
            status: "ACTIVE",
        },
    });

    const account = await prisma.account.create({
        data: { ownerUserId: user.id },
    });

    const subscription = await prisma.subscription.create({
        data: {
            accountId: account.id,
            planId: growthPlan.id,
            status: "ACTIVE",
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
            cancelAtPeriodEnd: false,
        },
    });

    const encrypted = encryptAuthorizationCode("TEST_ONLY_NOT_A_REAL_PAYSTACK_AUTHORIZATION");

    await prisma.subscriptionPaymentMethod.create({
        data: {
            accountId: account.id,
            authorizationCodeEncrypted: encrypted.encrypted,
            authorizationCodeIv: encrypted.iv,
            authorizationCodeTag: encrypted.tag,
            reusable: true,
            channel: "card",
            cardType: "visa",
            bank: "TEST BANK",
            last4: "4081",
            expMonth: "12",
            expYear: "2030",
            autoRenewEnabled: true,
            consentGrantedAt: now,
        },
    });

    console.log("BILLING UI TEST ACCOUNT CREATED");
    console.log(`Email: ${email}`);
    console.log(`Password: ${password}`);
    console.log(`Plan: ${growthPlan.name}`);
    console.log(`Status: ${subscription.status}`);
    console.log(`Auto-renew: enabled`);
    console.log(`Period ends: ${periodEnd.toISOString()}`);
    console.log("No Paystack transaction was made.");
}

main()
    .catch((error) => {
        console.error("Fixture creation failed:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
