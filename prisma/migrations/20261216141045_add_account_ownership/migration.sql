-- AlterTable
ALTER TABLE "businesses" ADD COLUMN     "accountId" UUID;

-- CreateTable
CREATE TABLE "accounts" (
    "id" UUID NOT NULL,
    "ownerUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "accounts_ownerUserId_key" ON "accounts"("ownerUserId");

-- CreateIndex
CREATE INDEX "businesses_accountId_idx" ON "businesses"("accountId");

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill accounts using original business creation audit records.
INSERT INTO "accounts" ("id", "ownerUserId", "createdAt", "updatedAt")
SELECT
    gen_random_uuid(),
    creators."actorUserId",
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM (
    SELECT DISTINCT "actorUserId"
    FROM "audit_logs"
    WHERE "action" IN ('BUSINESS_REGISTERED', 'BUSINESS_CREATED')
      AND "entityType" = 'Business'
      AND "actorUserId" IS NOT NULL
) AS creators
ON CONFLICT ("ownerUserId") DO NOTHING;

-- Assign each legacy business to the account of its original creator.
UPDATE "businesses" AS b
SET "accountId" = a."id"
FROM "audit_logs" AS al
INNER JOIN "accounts" AS a
    ON a."ownerUserId" = al."actorUserId"
WHERE al."businessId" = b."id"
  AND al."entityId" = b."id"::text
  AND al."action" IN ('BUSINESS_REGISTERED', 'BUSINESS_CREATED')
  AND al."entityType" = 'Business'
  AND al."actorUserId" IS NOT NULL;

