/*
  Warnings:

  - A unique constraint covering the columns `[businessId,reversalOfId]` on the table `transactions` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "reversalOfId" UUID,
ADD COLUMN     "reversedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "transactions_businessId_reversedAt_idx" ON "transactions"("businessId", "reversedAt");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_businessId_reversalOfId_key" ON "transactions"("businessId", "reversalOfId");

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_businessId_reversalOfId_fkey" FOREIGN KEY ("businessId", "reversalOfId") REFERENCES "transactions"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Only one original SALE_PAYMENT per sale per business.
-- Reversal SALE_PAYMENT records are excluded so legitimate reversals remain possible.
CREATE UNIQUE INDEX "transactions_one_original_sale_payment_per_sale"
ON "transactions" ("businessId", "saleId")
WHERE "type" = 'SALE_PAYMENT'
  AND "saleId" IS NOT NULL
  AND "reversalOfId" IS NULL;

-- Transaction categories can only be INCOME or EXPENSE.
ALTER TABLE "transaction_categories"
ADD CONSTRAINT "transaction_categories_manual_type_check"
CHECK ("type" IN ('INCOME', 'EXPENSE'));
