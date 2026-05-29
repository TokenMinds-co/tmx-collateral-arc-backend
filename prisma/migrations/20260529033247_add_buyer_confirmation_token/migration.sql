/*
  Warnings:

  - A unique constraint covering the columns `[buyer_confirmation_token]` on the table `accounts_receivable` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "accounts_receivable" ADD COLUMN     "buyer_confirmation_sent_at" TIMESTAMPTZ(6),
ADD COLUMN     "buyer_confirmation_token" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "accounts_receivable_buyer_confirmation_token_key" ON "accounts_receivable"("buyer_confirmation_token");
