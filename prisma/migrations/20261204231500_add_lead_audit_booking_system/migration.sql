-- CreateTable
CREATE TABLE "Lead" (
    "id" TEXT NOT NULL,
    "businessName" TEXT NOT NULL,
    "websiteUrl" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "trade" TEXT,
    "location" TEXT,
    "country" TEXT,
    "googlePlaceId" TEXT,
    "googleRating" DOUBLE PRECISION,
    "googleReviewCount" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'DISCOVERED',
    "unsubscribedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebsiteAudit" (
    "id" TEXT NOT NULL,
    "publicSlug" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "auditedUrl" TEXT NOT NULL,
    "overallScore" DOUBLE PRECISION NOT NULL,
    "scoresJson" JSONB NOT NULL,
    "topFixesJson" JSONB NOT NULL,
    "extractedEmails" TEXT[],
    "emailSubject" TEXT NOT NULL,
    "emailHtml" TEXT NOT NULL,
    "emailText" TEXT NOT NULL,
    "emailStatus" TEXT NOT NULL DEFAULT 'DRAFT',
    "emailSentAt" TIMESTAMP(3),
    "emailError" TEXT,
    "viewedAt" TIMESTAMP(3),
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebsiteAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiscoveryBooking" (
    "id" TEXT NOT NULL,
    "leadId" TEXT,
    "auditSlug" TEXT,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "company" TEXT,
    "websiteUrl" TEXT,
    "notes" TEXT,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Africa/Lagos',
    "status" TEXT NOT NULL DEFAULT 'CONFIRMED',
    "meetingLink" TEXT,
    "googleCalendarEventId" TEXT,
    "googleCalendarHtmlLink" TEXT,
    "calendarSyncStatus" TEXT NOT NULL DEFAULT 'NOT_CONFIGURED',
    "calendarSyncError" TEXT,
    "emailDeliveryStatus" TEXT NOT NULL DEFAULT 'NOT_CONFIGURED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscoveryBooking_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Lead_domain_key" ON "Lead"("domain");

-- CreateIndex
CREATE UNIQUE INDEX "Lead_googlePlaceId_key" ON "Lead"("googlePlaceId");

-- CreateIndex
CREATE INDEX "Lead_status_idx" ON "Lead"("status");

-- CreateIndex
CREATE INDEX "Lead_trade_idx" ON "Lead"("trade");

-- CreateIndex
CREATE INDEX "Lead_location_idx" ON "Lead"("location");

-- CreateIndex
CREATE INDEX "Lead_createdAt_idx" ON "Lead"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WebsiteAudit_publicSlug_key" ON "WebsiteAudit"("publicSlug");

-- CreateIndex
CREATE INDEX "WebsiteAudit_leadId_idx" ON "WebsiteAudit"("leadId");

-- CreateIndex
CREATE INDEX "WebsiteAudit_emailStatus_idx" ON "WebsiteAudit"("emailStatus");

-- CreateIndex
CREATE INDEX "WebsiteAudit_createdAt_idx" ON "WebsiteAudit"("createdAt");

-- CreateIndex
CREATE INDEX "DiscoveryBooking_scheduledAt_idx" ON "DiscoveryBooking"("scheduledAt");

-- CreateIndex
CREATE INDEX "DiscoveryBooking_status_idx" ON "DiscoveryBooking"("status");

-- CreateIndex
CREATE INDEX "DiscoveryBooking_leadId_idx" ON "DiscoveryBooking"("leadId");

-- CreateIndex
CREATE INDEX "DiscoveryBooking_email_idx" ON "DiscoveryBooking"("email");

-- AddForeignKey
ALTER TABLE "WebsiteAudit" ADD CONSTRAINT "WebsiteAudit_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscoveryBooking" ADD CONSTRAINT "DiscoveryBooking_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;
