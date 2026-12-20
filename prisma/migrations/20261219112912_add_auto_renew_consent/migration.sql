-- AlterTable
ALTER TABLE "subscription_payment_methods" ADD COLUMN     "autoRenewEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "consentGrantedAt" TIMESTAMP(3);
