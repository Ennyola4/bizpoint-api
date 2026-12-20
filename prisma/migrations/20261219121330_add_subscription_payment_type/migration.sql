-- CreateEnum
CREATE TYPE "SubscriptionPaymentType" AS ENUM ('CHECKOUT', 'RENEWAL');

-- AlterTable
ALTER TABLE "subscription_payments" ADD COLUMN     "type" "SubscriptionPaymentType" NOT NULL DEFAULT 'CHECKOUT';
