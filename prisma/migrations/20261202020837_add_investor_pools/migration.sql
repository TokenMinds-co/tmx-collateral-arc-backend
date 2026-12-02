-- AlterTable
ALTER TABLE "accounts_receivable" ADD COLUMN     "cargo_bl_number" TEXT,
ADD COLUMN     "cargo_carrier" TEXT,
ADD COLUMN     "cargo_commodity" TEXT,
ADD COLUMN     "cargo_delivery_date" DATE,
ADD COLUMN     "cargo_destination" TEXT,
ADD COLUMN     "cargo_origin" TEXT,
ADD COLUMN     "cargo_shipment_id" TEXT,
ADD COLUMN     "cargo_trade_ref" TEXT;

-- AlterTable
ALTER TABLE "financing_positions" ADD COLUMN     "pool_id" UUID;

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "pool_id" UUID;

-- CreateTable
CREATE TABLE "pools" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "pool_number" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "manager_id" UUID NOT NULL,
    "stablecoin" TEXT NOT NULL DEFAULT 'USDC',
    "network" TEXT NOT NULL DEFAULT 'Arc Testnet',
    "contract_address" TEXT NOT NULL,
    "target_apy" DECIMAL(5,2) NOT NULL,
    "lock_days" INTEGER NOT NULL DEFAULT 60,
    "max_size" DECIMAL(20,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Open',
    "available_liquidity" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "deployed_capital" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "total_shares" DECIMAL(30,8) NOT NULL DEFAULT 0,
    "total_yield_paid" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pools_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pool_positions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "pool_id" UUID NOT NULL,
    "investor_id" UUID NOT NULL,
    "shares" DECIMAL(30,8) NOT NULL DEFAULT 0,
    "deposited_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "withdrawn_amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pool_positions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "bank_name" TEXT NOT NULL,
    "account_holder" TEXT NOT NULL,
    "account_last4" TEXT NOT NULL,
    "country" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "status" TEXT NOT NULL DEFAULT 'Verified',
    "virtual_bank_name" TEXT NOT NULL,
    "virtual_account_number" TEXT NOT NULL,
    "virtual_reference" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bank_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pools_pool_number_key" ON "pools"("pool_number");

-- CreateIndex
CREATE UNIQUE INDEX "pool_positions_pool_id_investor_id_key" ON "pool_positions"("pool_id", "investor_id");

-- CreateIndex
CREATE UNIQUE INDEX "bank_accounts_user_id_key" ON "bank_accounts"("user_id");

-- AddForeignKey
ALTER TABLE "financing_positions" ADD CONSTRAINT "financing_positions_pool_id_fkey" FOREIGN KEY ("pool_id") REFERENCES "pools"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_pool_id_fkey" FOREIGN KEY ("pool_id") REFERENCES "pools"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pools" ADD CONSTRAINT "pools_manager_id_fkey" FOREIGN KEY ("manager_id") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pool_positions" ADD CONSTRAINT "pool_positions_pool_id_fkey" FOREIGN KEY ("pool_id") REFERENCES "pools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pool_positions" ADD CONSTRAINT "pool_positions_investor_id_fkey" FOREIGN KEY ("investor_id") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
