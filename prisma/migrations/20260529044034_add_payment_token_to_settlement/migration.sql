/*
  Warnings:

  - A unique constraint covering the columns `[payment_token]` on the table `settlement_config` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "settlement_config" ADD COLUMN     "payment_email_sent_at" TIMESTAMPTZ(6),
ADD COLUMN     "payment_token" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "settlement_config_payment_token_key" ON "settlement_config"("payment_token");
