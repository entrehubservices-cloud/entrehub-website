-- AlterTable
ALTER TABLE "Lead" ADD COLUMN "followUpPaused" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "WebsiteAudit" ADD COLUMN "hotAlertSentAt" TIMESTAMP(3),
ADD COLUMN "engagedFollowUpSentAt" TIMESTAMP(3),
ADD COLUMN "unopenedBumpSentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "DiscoveryBooking" ADD COLUMN "reminder1DaySentAt" TIMESTAMP(3);
