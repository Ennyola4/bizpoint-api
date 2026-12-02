/*
  Warnings:

  - You are about to drop the column `brand` on the `products` table. All the data in the column will be lost.
  - You are about to drop the column `description` on the `products` table. All the data in the column will be lost.
  - Made the column `categoryId` on table `products` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "products" DROP COLUMN "brand",
DROP COLUMN "description",
ADD COLUMN     "lowStockLevel" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "stockQuantity" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "categoryId" SET NOT NULL;

-- CreateIndex
CREATE INDEX "products_businessId_stockQuantity_idx" ON "products"("businessId", "stockQuantity");
