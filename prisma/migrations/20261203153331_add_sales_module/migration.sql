-- CreateEnum
CREATE TYPE "SalePaymentMethod" AS ENUM ('CASH', 'TRANSFER', 'POS');

-- CreateEnum
CREATE TYPE "SaleStatus" AS ENUM ('COMPLETED', 'VOIDED', 'PARTIALLY_RETURNED', 'RETURNED');

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "saleId" UUID;

-- CreateTable
CREATE TABLE "sales" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "cashierId" UUID NOT NULL,
    "receiptNumber" TEXT NOT NULL,
    "paymentMethod" "SalePaymentMethod" NOT NULL,
    "status" "SaleStatus" NOT NULL DEFAULT 'COMPLETED',
    "subtotalKobo" BIGINT NOT NULL,
    "discountKobo" BIGINT NOT NULL DEFAULT 0,
    "taxKobo" BIGINT NOT NULL DEFAULT 0,
    "totalKobo" BIGINT NOT NULL,
    "amountPaidKobo" BIGINT NOT NULL,
    "balanceDueKobo" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_items" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "saleId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "productNameSnapshot" TEXT NOT NULL,
    "skuSnapshot" TEXT,
    "unitPriceKobo" BIGINT NOT NULL,
    "unitCostKobo" BIGINT,
    "quantity" INTEGER NOT NULL,
    "subtotalKobo" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sale_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sales_businessId_createdAt_idx" ON "sales"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "sales_businessId_status_idx" ON "sales"("businessId", "status");

-- CreateIndex
CREATE INDEX "sales_cashierId_idx" ON "sales"("cashierId");

-- CreateIndex
CREATE UNIQUE INDEX "sales_businessId_receiptNumber_key" ON "sales"("businessId", "receiptNumber");

-- CreateIndex
CREATE UNIQUE INDEX "sales_businessId_id_key" ON "sales"("businessId", "id");

-- CreateIndex
CREATE INDEX "sale_items_businessId_saleId_idx" ON "sale_items"("businessId", "saleId");

-- CreateIndex
CREATE INDEX "sale_items_businessId_productId_idx" ON "sale_items"("businessId", "productId");

-- CreateIndex
CREATE INDEX "stock_movements_businessId_saleId_idx" ON "stock_movements"("businessId", "saleId");

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_cashierId_fkey" FOREIGN KEY ("cashierId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_businessId_saleId_fkey" FOREIGN KEY ("businessId", "saleId") REFERENCES "sales"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_businessId_productId_fkey" FOREIGN KEY ("businessId", "productId") REFERENCES "products"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_businessId_saleId_fkey" FOREIGN KEY ("businessId", "saleId") REFERENCES "sales"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
