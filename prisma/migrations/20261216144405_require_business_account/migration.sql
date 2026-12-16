/*
  Warnings:

  - Made the column `accountId` on table `businesses` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "businesses" ALTER COLUMN "accountId" SET NOT NULL;
