-- CreateTable
CREATE TABLE "buyer_kyc" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "ar_id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "date_of_birth" TEXT NOT NULL,
    "document_type" TEXT NOT NULL,
    "document_number" TEXT NOT NULL,
    "nationality" TEXT NOT NULL,
    "kyc_status" TEXT NOT NULL DEFAULT 'Pending',
    "verified_at" TIMESTAMPTZ(6),
    "failure_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "buyer_kyc_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "buyer_kyc_ar_id_key" ON "buyer_kyc"("ar_id");

-- AddForeignKey
ALTER TABLE "buyer_kyc" ADD CONSTRAINT "buyer_kyc_ar_id_fkey" FOREIGN KEY ("ar_id") REFERENCES "accounts_receivable"("id") ON DELETE CASCADE ON UPDATE CASCADE;
