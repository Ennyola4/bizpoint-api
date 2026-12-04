-- CreateEnum
CREATE TYPE "TransactionType" AS ENUM ('INCOME', 'EXPENSE', 'SALE_PAYMENT', 'REFUND', 'DEBT_REPAYMENT');

-- CreateEnum
CREATE TYPE "TransactionPaymentMethod" AS ENUM ('CASH', 'TRANSFER', 'POS', 'OTHER');

-- CreateTable
CREATE TABLE "transaction_categories" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "TransactionType" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "transaction_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transactions" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "actorUserId" UUID NOT NULL,
    "categoryId" UUID,
    "saleId" UUID,
    "type" "TransactionType" NOT NULL,
    "paymentMethod" "TransactionPaymentMethod" NOT NULL,
    "amountKobo" BIGINT NOT NULL,
    "description" TEXT,
    "reference" TEXT,
    "transactionDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "transaction_categories_businessId_type_isActive_idx" ON "transaction_categories"("businessId", "type", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "transaction_categories_businessId_id_key" ON "transaction_categories"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "transaction_categories_businessId_name_type_key" ON "transaction_categories"("businessId", "name", "type");

-- CreateIndex
CREATE INDEX "transactions_businessId_transactionDate_idx" ON "transactions"("businessId", "transactionDate");

-- CreateIndex
CREATE INDEX "transactions_businessId_type_transactionDate_idx" ON "transactions"("businessId", "type", "transactionDate");

-- CreateIndex
CREATE INDEX "transactions_businessId_categoryId_idx" ON "transactions"("businessId", "categoryId");

-- CreateIndex
CREATE INDEX "transactions_businessId_saleId_idx" ON "transactions"("businessId", "saleId");

-- CreateIndex
CREATE INDEX "transactions_actorUserId_idx" ON "transactions"("actorUserId");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_businessId_id_key" ON "transactions"("businessId", "id");

-- AddForeignKey
ALTER TABLE "transaction_categories" ADD CONSTRAINT "transaction_categories_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_businessId_categoryId_fkey" FOREIGN KEY ("businessId", "categoryId") REFERENCES "transaction_categories"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_businessId_saleId_fkey" FOREIGN KEY ("businessId", "saleId") REFERENCES "sales"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
