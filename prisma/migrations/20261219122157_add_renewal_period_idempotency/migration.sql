/*
  Warnings:

  - A unique constraint covering the columns `[subscriptionId,type,renewalPeriodStart]` on the table `subscription_payments` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "subscription_payments" ADD COLUMN     "renewalPeriodStart" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "subscription_payments_subscriptionId_type_renewalPeriodStar_key" ON "subscription_payments"("subscriptionId", "type", "renewalPeriodStart");
