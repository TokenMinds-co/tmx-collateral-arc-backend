-- DropIndex
DROP INDEX "bank_accounts_user_id_key";

-- AlterTable
ALTER TABLE "bank_accounts" ADD COLUMN     "is_default" BOOLEAN NOT NULL DEFAULT false;

-- Until now each user had at most one bank account, so it is their default.
UPDATE "bank_accounts" SET "is_default" = true;

-- AlterTable
ALTER TABLE "accounts_receivable" ADD COLUMN     "payout_method" TEXT,
ADD COLUMN     "payout_bank_account_id" UUID;

-- AlterTable
ALTER TABLE "pool_positions" ADD COLUMN     "funding_method" TEXT,
ADD COLUMN     "funding_bank_account_id" UUID;

-- CreateIndex
CREATE INDEX "bank_accounts_user_id_idx" ON "bank_accounts"("user_id");

-- AddForeignKey
ALTER TABLE "accounts_receivable" ADD CONSTRAINT "accounts_receivable_payout_bank_account_id_fkey" FOREIGN KEY ("payout_bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pool_positions" ADD CONSTRAINT "pool_positions_funding_bank_account_id_fkey" FOREIGN KEY ("funding_bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
