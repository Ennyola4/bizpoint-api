-- CreateTable
CREATE TABLE "subscription_payment_methods" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "authorizationCodeEncrypted" TEXT NOT NULL,
    "authorizationCodeIv" TEXT NOT NULL,
    "authorizationCodeTag" TEXT NOT NULL,
    "reusable" BOOLEAN NOT NULL DEFAULT false,
    "channel" TEXT,
    "cardType" TEXT,
    "bank" TEXT,
    "last4" TEXT,
    "expMonth" TEXT,
    "expYear" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subscription_payment_methods_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "subscription_payment_methods_accountId_key" ON "subscription_payment_methods"("accountId");

-- AddForeignKey
ALTER TABLE "subscription_payment_methods" ADD CONSTRAINT "subscription_payment_methods_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
