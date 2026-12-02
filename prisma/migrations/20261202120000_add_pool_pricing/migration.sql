-- AlterTable
ALTER TABLE "accounts_receivable" ADD COLUMN     "requested_pool_id" UUID,
ADD COLUMN     "fee_term_days" INTEGER,
ADD COLUMN     "investor_yield" DECIMAL(20,2),
ADD COLUMN     "platform_fee" DECIMAL(20,2);

-- AddForeignKey
ALTER TABLE "accounts_receivable" ADD CONSTRAINT "accounts_receivable_requested_pool_id_fkey" FOREIGN KEY ("requested_pool_id") REFERENCES "pools"("id") ON DELETE SET NULL ON UPDATE CASCADE;
