-- AlterTable
ALTER TABLE "Webinar" ADD COLUMN "ticketPrice" DOUBLE PRECISION,
ADD COLUMN "ticketCurrency" TEXT NOT NULL DEFAULT 'NGN',
ADD COLUMN "paymentInstructions" TEXT;

-- AlterTable
ALTER TABLE "WebinarRegistration" ADD COLUMN "paymentStatus" TEXT NOT NULL DEFAULT 'FREE',
ADD COLUMN "paymentAmount" DOUBLE PRECISION,
ADD COLUMN "paymentCurrency" TEXT,
ADD COLUMN "paymentReference" TEXT,
ADD COLUMN "paidAt" TIMESTAMP(3),
ADD COLUMN "ticketCode" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "WebinarRegistration_paymentReference_key" ON "WebinarRegistration"("paymentReference");

-- CreateIndex
CREATE UNIQUE INDEX "WebinarRegistration_ticketCode_key" ON "WebinarRegistration"("ticketCode");
