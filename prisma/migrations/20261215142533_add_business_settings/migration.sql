-- AlterTable
ALTER TABLE "businesses" ADD COLUMN     "allowSalesWhenStockIsZero" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "dailySummaryEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "defaultLowStockLevel" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "lowStockAlertsEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "receiptFooter" TEXT NOT NULL DEFAULT 'Thank you for shopping with us';
