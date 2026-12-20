-- AlterTable
ALTER TABLE "subscription_payments" ADD COLUMN     "autoRenewRequested" BOOLEAN NOT NULL DEFAULT false;
