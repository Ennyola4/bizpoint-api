-- AlterTable
ALTER TABLE "plans" ADD COLUMN     "advancedReportsEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "customerCreditEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "earlyAccessEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "priceGuardEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reportExportEnabled" BOOLEAN NOT NULL DEFAULT false;
