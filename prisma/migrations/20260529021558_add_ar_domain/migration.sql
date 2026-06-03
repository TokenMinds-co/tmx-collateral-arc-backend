-- CreateEnum
CREATE TYPE "ar_stage" AS ENUM ('Submitted', 'Buyer Not Verified', 'Review Pending', 'Under Review', 'Details Requested', 'Rejected', 'Verified', 'Buyer Confirmed', 'Receivable Assigned', 'Approved', 'Payment Route Ready', 'Notice Sent', 'Buyer Acknowledged', 'Buyer Dispute', 'Settlement Setup', 'Financing Sent', 'Awaiting Repayment', 'Payment Overdue', 'Settlement Completed', 'Settlement Failed', 'Closed', 'Escrow Created', 'Escrow Shared With Buyer', 'Buyer Funded Escrow', 'Financing Sent To Merchant', 'Awaiting Shipment Completion', 'Escrow Released');

-- CreateEnum
CREATE TYPE "settlement_method" AS ENUM ('payment_routing', 'escrow');

-- CreateTable
CREATE TABLE "app_users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "role" TEXT NOT NULL,
    "company_name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "wallet_address" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "wallet_address" TEXT NOT NULL,
    "stablecoin" TEXT NOT NULL DEFAULT 'USDC',
    "network" TEXT NOT NULL DEFAULT 'Arc Testnet',
    "balance" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts_receivable" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "ar_number" TEXT NOT NULL,
    "merchant_id" UUID NOT NULL,
    "buyer_name" TEXT NOT NULL,
    "buyer_wallet" TEXT,
    "invoice_amount" DECIMAL(20,2) NOT NULL,
    "financing_amount" DECIMAL(20,2) NOT NULL,
    "current_stage" "ar_stage" NOT NULL DEFAULT 'Submitted',
    "due_date" DATE NOT NULL,
    "risk_score" INTEGER NOT NULL DEFAULT 70,
    "apr" DECIMAL(5,2) NOT NULL DEFAULT 9.5,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accounts_receivable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "escrows" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "escrow_number" TEXT NOT NULL,
    "ar_id" UUID NOT NULL,
    "wallet_address" TEXT NOT NULL,
    "stablecoin" TEXT NOT NULL DEFAULT 'USDC',
    "network" TEXT NOT NULL DEFAULT 'Arc Testnet',
    "escrow_status" TEXT NOT NULL DEFAULT 'Created',
    "buyer_funded_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "financed_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "maturity_date" DATE,
    "shared_with_buyer_at" TIMESTAMPTZ(6),
    "buyer_funded_at" TIMESTAMPTZ(6),
    "released_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "escrows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financing_positions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "position_number" TEXT NOT NULL,
    "ar_id" UUID NOT NULL,
    "financier_id" UUID NOT NULL,
    "principal_amount" DECIMAL(20,2) NOT NULL,
    "apr" DECIMAL(5,2) NOT NULL,
    "financing_status" TEXT NOT NULL DEFAULT 'Active',
    "sent_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(6),

    CONSTRAINT "financing_positions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transactions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tx_number" TEXT NOT NULL,
    "tx_hash" TEXT NOT NULL,
    "ar_id" UUID,
    "escrow_id" UUID,
    "tx_type" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Confirmed',
    "block_number" TEXT,
    "network" TEXT,
    "from_address" TEXT,
    "to_address" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stage_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "ar_id" UUID NOT NULL,
    "from_stage" "ar_stage",
    "to_stage" "ar_stage" NOT NULL,
    "actor_role" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stage_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "buyer_confirmations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "ar_id" UUID NOT NULL,
    "buyer_name" TEXT NOT NULL,
    "confirmation_status" TEXT NOT NULL DEFAULT 'Pending',
    "confirmed_amount" DECIMAL(20,2),
    "confirmed_due_date" DATE,
    "dispute_status" TEXT NOT NULL DEFAULT 'None',
    "repayment_acknowledged" BOOLEAN NOT NULL DEFAULT false,
    "confirmed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "buyer_confirmations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receivable_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "ar_id" UUID NOT NULL,
    "assignment_type" TEXT NOT NULL DEFAULT 'Assignment',
    "assignment_status" TEXT NOT NULL DEFAULT 'Pending',
    "notice_sent" BOOLEAN NOT NULL DEFAULT false,
    "buyer_acknowledged" BOOLEAN NOT NULL DEFAULT false,
    "repayment_rights_status" TEXT NOT NULL DEFAULT 'Pending',
    "assigned_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "receivable_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_config" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "ar_id" UUID NOT NULL,
    "settlement_method" "settlement_method" NOT NULL,
    "settlement_wallet" TEXT,
    "repayment_account" TEXT,
    "buyer_payment_instruction" TEXT,
    "assignment_status" TEXT NOT NULL DEFAULT 'Pending',
    "repayment_status" TEXT NOT NULL DEFAULT 'Pending',
    "settlement_status" TEXT NOT NULL DEFAULT 'Setup',
    "due_date" DATE,
    "routing_rules" TEXT,
    "notice_sent_at" TIMESTAMPTZ(6),
    "buyer_acknowledged_at" TIMESTAMPTZ(6),
    "buyer_dispute_reason" TEXT,
    "notice_of_assignment" TEXT,
    "buyer_email" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlement_config_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "app_users_email_key" ON "app_users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "accounts_receivable_ar_number_key" ON "accounts_receivable"("ar_number");

-- CreateIndex
CREATE UNIQUE INDEX "escrows_escrow_number_key" ON "escrows"("escrow_number");

-- CreateIndex
CREATE UNIQUE INDEX "financing_positions_position_number_key" ON "financing_positions"("position_number");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_tx_number_key" ON "transactions"("tx_number");

-- AddForeignKey
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounts_receivable" ADD CONSTRAINT "accounts_receivable_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "app_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "escrows" ADD CONSTRAINT "escrows_ar_id_fkey" FOREIGN KEY ("ar_id") REFERENCES "accounts_receivable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financing_positions" ADD CONSTRAINT "financing_positions_ar_id_fkey" FOREIGN KEY ("ar_id") REFERENCES "accounts_receivable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financing_positions" ADD CONSTRAINT "financing_positions_financier_id_fkey" FOREIGN KEY ("financier_id") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_ar_id_fkey" FOREIGN KEY ("ar_id") REFERENCES "accounts_receivable"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_escrow_id_fkey" FOREIGN KEY ("escrow_id") REFERENCES "escrows"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage_events" ADD CONSTRAINT "stage_events_ar_id_fkey" FOREIGN KEY ("ar_id") REFERENCES "accounts_receivable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buyer_confirmations" ADD CONSTRAINT "buyer_confirmations_ar_id_fkey" FOREIGN KEY ("ar_id") REFERENCES "accounts_receivable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receivable_assignments" ADD CONSTRAINT "receivable_assignments_ar_id_fkey" FOREIGN KEY ("ar_id") REFERENCES "accounts_receivable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_config" ADD CONSTRAINT "settlement_config_ar_id_fkey" FOREIGN KEY ("ar_id") REFERENCES "accounts_receivable"("id") ON DELETE CASCADE ON UPDATE CASCADE;
