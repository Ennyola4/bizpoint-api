-- AlterTable
ALTER TABLE "subscription_payments" ADD COLUMN     "targetPlanId" UUID;

-- AlterTable
ALTER TABLE "subscriptions" ADD COLUMN     "pendingPlanId" UUID;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_pendingPlanId_fkey" FOREIGN KEY ("pendingPlanId") REFERENCES "plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_targetPlanId_fkey" FOREIGN KEY ("targetPlanId") REFERENCES "plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;
