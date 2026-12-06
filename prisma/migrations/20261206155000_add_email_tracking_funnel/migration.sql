-- AlterTable
ALTER TABLE "WebsiteAudit" ADD COLUMN "resendEmailId" TEXT,
ADD COLUMN "emailDeliveryState" TEXT NOT NULL DEFAULT 'DRAFT',
ADD COLUMN "emailDeliveredAt" TIMESTAMP(3),
ADD COLUMN "emailOpenedAt" TIMESTAMP(3),
ADD COLUMN "emailOpenCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "emailClickedAt" TIMESTAMP(3),
ADD COLUMN "emailClickCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "emailBouncedAt" TIMESTAMP(3),
ADD COLUMN "emailBounceReason" TEXT;

-- CreateTable
CREATE TABLE "LeadEmailEvent" (
    "id" TEXT NOT NULL,
    "auditId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "targetUrl" TEXT,
    "meta" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeadEmailEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WebsiteAudit_resendEmailId_key" ON "WebsiteAudit"("resendEmailId");

-- CreateIndex
CREATE INDEX "WebsiteAudit_emailDeliveryState_idx" ON "WebsiteAudit"("emailDeliveryState");

-- CreateIndex
CREATE INDEX "LeadEmailEvent_auditId_idx" ON "LeadEmailEvent"("auditId");

-- CreateIndex
CREATE INDEX "LeadEmailEvent_eventType_idx" ON "LeadEmailEvent"("eventType");

-- CreateIndex
CREATE INDEX "LeadEmailEvent_createdAt_idx" ON "LeadEmailEvent"("createdAt");

-- AddForeignKey
ALTER TABLE "LeadEmailEvent" ADD CONSTRAINT "LeadEmailEvent_auditId_fkey" FOREIGN KEY ("auditId") REFERENCES "WebsiteAudit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
