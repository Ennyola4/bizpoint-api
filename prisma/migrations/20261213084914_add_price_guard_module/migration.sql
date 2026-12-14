-- AlterTable
ALTER TABLE "businesses" ADD COLUMN     "priceGuardTargetMargin" INTEGER NOT NULL DEFAULT 15;

-- CreateTable
CREATE TABLE "product_cost_history" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "actorUserId" UUID NOT NULL,
    "previousCostKobo" BIGINT,
    "newCostKobo" BIGINT NOT NULL,
    "supplierName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_cost_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "product_cost_history_businessId_productId_createdAt_idx" ON "product_cost_history"("businessId", "productId", "createdAt");

-- CreateIndex
CREATE INDEX "product_cost_history_actorUserId_idx" ON "product_cost_history"("actorUserId");

-- AddForeignKey
ALTER TABLE "product_cost_history" ADD CONSTRAINT "product_cost_history_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_cost_history" ADD CONSTRAINT "product_cost_history_businessId_productId_fkey" FOREIGN KEY ("businessId", "productId") REFERENCES "products"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_cost_history" ADD CONSTRAINT "product_cost_history_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
