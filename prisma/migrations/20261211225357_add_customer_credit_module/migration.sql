-- CreateEnum
CREATE TYPE "SalePaymentStatus" AS ENUM ('UNPAID', 'PARTIALLY_PAID', 'PAID');

-- CreateEnum
CREATE TYPE "DebtRepaymentStatus" AS ENUM ('COMPLETED', 'REVERSED');

-- CreateEnum
CREATE TYPE "CustomerAccountMovementType" AS ENUM ('MANUAL_CREDIT', 'MANUAL_DEBIT', 'EXCESS_REPAYMENT', 'SALE_APPLICATION', 'REPAYMENT_REVERSAL');

-- AlterTable
ALTER TABLE "sales" ADD COLUMN     "customerId" UUID,
ADD COLUMN     "dueDate" TIMESTAMP(3),
ADD COLUMN     "paymentStatus" "SalePaymentStatus" NOT NULL DEFAULT 'PAID',
ALTER COLUMN "paymentMethod" DROP NOT NULL;

-- CreateTable
CREATE TABLE "debt_repayments" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "actorUserId" UUID NOT NULL,
    "transactionId" UUID NOT NULL,
    "amountKobo" BIGINT NOT NULL,
    "status" "DebtRepaymentStatus" NOT NULL DEFAULT 'COMPLETED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "debt_repayments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "debt_repayment_payments" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "repaymentId" UUID NOT NULL,
    "paymentMethod" "TransactionPaymentMethod" NOT NULL,
    "amountKobo" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "debt_repayment_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "debt_repayment_allocations" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "repaymentId" UUID NOT NULL,
    "saleId" UUID NOT NULL,
    "amountKobo" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "debt_repayment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_account_movements" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "actorUserId" UUID NOT NULL,
    "type" "CustomerAccountMovementType" NOT NULL,
    "amountKobo" BIGINT NOT NULL,
    "previousBalanceKobo" BIGINT NOT NULL,
    "newBalanceKobo" BIGINT NOT NULL,
    "reason" TEXT NOT NULL,
    "saleId" UUID,
    "debtRepaymentId" UUID,
    "reversalOfId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_account_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "debt_repayments_businessId_customerId_createdAt_idx" ON "debt_repayments"("businessId", "customerId", "createdAt");

-- CreateIndex
CREATE INDEX "debt_repayments_businessId_status_idx" ON "debt_repayments"("businessId", "status");

-- CreateIndex
CREATE INDEX "debt_repayments_actorUserId_idx" ON "debt_repayments"("actorUserId");

-- CreateIndex
CREATE UNIQUE INDEX "debt_repayments_businessId_id_key" ON "debt_repayments"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "debt_repayments_businessId_transactionId_key" ON "debt_repayments"("businessId", "transactionId");

-- CreateIndex
CREATE INDEX "debt_repayment_payments_businessId_repaymentId_idx" ON "debt_repayment_payments"("businessId", "repaymentId");

-- CreateIndex
CREATE INDEX "debt_repayment_allocations_businessId_saleId_idx" ON "debt_repayment_allocations"("businessId", "saleId");

-- CreateIndex
CREATE INDEX "debt_repayment_allocations_businessId_repaymentId_idx" ON "debt_repayment_allocations"("businessId", "repaymentId");

-- CreateIndex
CREATE UNIQUE INDEX "debt_repayment_allocations_businessId_repaymentId_saleId_key" ON "debt_repayment_allocations"("businessId", "repaymentId", "saleId");

-- CreateIndex
CREATE INDEX "customer_account_movements_businessId_customerId_createdAt_idx" ON "customer_account_movements"("businessId", "customerId", "createdAt");

-- CreateIndex
CREATE INDEX "customer_account_movements_businessId_type_idx" ON "customer_account_movements"("businessId", "type");

-- CreateIndex
CREATE INDEX "customer_account_movements_actorUserId_idx" ON "customer_account_movements"("actorUserId");

-- CreateIndex
CREATE INDEX "customer_account_movements_businessId_saleId_idx" ON "customer_account_movements"("businessId", "saleId");

-- CreateIndex
CREATE INDEX "customer_account_movements_businessId_debtRepaymentId_idx" ON "customer_account_movements"("businessId", "debtRepaymentId");

-- CreateIndex
CREATE UNIQUE INDEX "customer_account_movements_businessId_id_key" ON "customer_account_movements"("businessId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_account_movements_businessId_reversalOfId_key" ON "customer_account_movements"("businessId", "reversalOfId");

-- CreateIndex
CREATE INDEX "sales_businessId_customerId_idx" ON "sales"("businessId", "customerId");

-- CreateIndex
CREATE INDEX "sales_businessId_paymentStatus_idx" ON "sales"("businessId", "paymentStatus");

-- CreateIndex
CREATE INDEX "sales_businessId_dueDate_idx" ON "sales"("businessId", "dueDate");

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_businessId_customerId_fkey" FOREIGN KEY ("businessId", "customerId") REFERENCES "customers"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "debt_repayments" ADD CONSTRAINT "debt_repayments_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "debt_repayments" ADD CONSTRAINT "debt_repayments_businessId_customerId_fkey" FOREIGN KEY ("businessId", "customerId") REFERENCES "customers"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "debt_repayments" ADD CONSTRAINT "debt_repayments_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "debt_repayments" ADD CONSTRAINT "debt_repayments_businessId_transactionId_fkey" FOREIGN KEY ("businessId", "transactionId") REFERENCES "transactions"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "debt_repayment_payments" ADD CONSTRAINT "debt_repayment_payments_businessId_repaymentId_fkey" FOREIGN KEY ("businessId", "repaymentId") REFERENCES "debt_repayments"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "debt_repayment_allocations" ADD CONSTRAINT "debt_repayment_allocations_businessId_repaymentId_fkey" FOREIGN KEY ("businessId", "repaymentId") REFERENCES "debt_repayments"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "debt_repayment_allocations" ADD CONSTRAINT "debt_repayment_allocations_businessId_saleId_fkey" FOREIGN KEY ("businessId", "saleId") REFERENCES "sales"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_account_movements" ADD CONSTRAINT "customer_account_movements_businessId_customerId_fkey" FOREIGN KEY ("businessId", "customerId") REFERENCES "customers"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_account_movements" ADD CONSTRAINT "customer_account_movements_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_account_movements" ADD CONSTRAINT "customer_account_movements_businessId_saleId_fkey" FOREIGN KEY ("businessId", "saleId") REFERENCES "sales"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_account_movements" ADD CONSTRAINT "customer_account_movements_businessId_debtRepaymentId_fkey" FOREIGN KEY ("businessId", "debtRepaymentId") REFERENCES "debt_repayments"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_account_movements" ADD CONSTRAINT "customer_account_movements_businessId_reversalOfId_fkey" FOREIGN KEY ("businessId", "reversalOfId") REFERENCES "customer_account_movements"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ==========================================
-- CUSTOMER CREDIT FINANCIAL CONSTRAINTS
-- ==========================================

-- Customer balances and credit limits cannot be negative.
ALTER TABLE "customers"
ADD CONSTRAINT "customers_credit_limit_nonnegative"
CHECK ("creditLimitKobo" >= 0);

ALTER TABLE "customers"
ADD CONSTRAINT "customers_account_balance_nonnegative"
CHECK ("accountBalanceKobo" >= 0);


-- Sale financial amounts must be valid.
ALTER TABLE "sales"
ADD CONSTRAINT "sales_financial_amounts_nonnegative"
CHECK (
    "subtotalKobo" >= 0
    AND "discountKobo" >= 0
    AND "taxKobo" >= 0
    AND "totalKobo" >= 0
    AND "amountPaidKobo" >= 0
    AND "balanceDueKobo" >= 0
);

-- Paid amount plus outstanding balance must equal sale total.
ALTER TABLE "sales"
ADD CONSTRAINT "sales_payment_balance_matches_total"
CHECK (
    "amountPaidKobo" + "balanceDueKobo" = "totalKobo"
);

-- Payment status must match the actual amounts.
ALTER TABLE "sales"
ADD CONSTRAINT "sales_payment_status_matches_amounts"
CHECK (
    (
        "paymentStatus" = 'UNPAID'
        AND "amountPaidKobo" = 0
        AND "balanceDueKobo" = "totalKobo"
    )
    OR
    (
        "paymentStatus" = 'PARTIALLY_PAID'
        AND "amountPaidKobo" > 0
        AND "balanceDueKobo" > 0
    )
    OR
    (
        "paymentStatus" = 'PAID'
        AND "balanceDueKobo" = 0
        AND "amountPaidKobo" = "totalKobo"
    )
);

-- Outstanding credit requires a customer and due date.
ALTER TABLE "sales"
ADD CONSTRAINT "sales_credit_requires_customer_and_due_date"
CHECK (
    "balanceDueKobo" = 0
    OR (
        "customerId" IS NOT NULL
        AND "dueDate" IS NOT NULL
    )
);


-- Debt repayment amount must be positive.
ALTER TABLE "debt_repayments"
ADD CONSTRAINT "debt_repayments_amount_positive"
CHECK ("amountKobo" > 0);


-- Each repayment payment component must be positive.
ALTER TABLE "debt_repayment_payments"
ADD CONSTRAINT "debt_repayment_payments_amount_positive"
CHECK ("amountKobo" > 0);


-- Each repayment allocation must be positive.
ALTER TABLE "debt_repayment_allocations"
ADD CONSTRAINT "debt_repayment_allocations_amount_positive"
CHECK ("amountKobo" > 0);


-- Customer account movement amounts and balances must be valid.
ALTER TABLE "customer_account_movements"
ADD CONSTRAINT "customer_account_movements_amount_positive"
CHECK ("amountKobo" > 0);

ALTER TABLE "customer_account_movements"
ADD CONSTRAINT "customer_account_movements_balances_nonnegative"
CHECK (
    "previousBalanceKobo" >= 0
    AND "newBalanceKobo" >= 0
);

-- Account movement arithmetic must agree with its type.
ALTER TABLE "customer_account_movements"
ADD CONSTRAINT "customer_account_movements_balance_arithmetic"
CHECK (
    (
        "type" IN ('MANUAL_CREDIT', 'EXCESS_REPAYMENT')
        AND "newBalanceKobo" =
            "previousBalanceKobo" + "amountKobo"
    )
    OR
    (
        "type" IN ('MANUAL_DEBIT', 'SALE_APPLICATION', 'REPAYMENT_REVERSAL')
        AND "previousBalanceKobo" =
            "newBalanceKobo" + "amountKobo"
    )
);
