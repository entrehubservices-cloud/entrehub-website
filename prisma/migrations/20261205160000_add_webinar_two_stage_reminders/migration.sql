-- AlterTable
ALTER TABLE "WebinarRegistration" ADD COLUMN "reminder2DaySentAt" TIMESTAMP(3),
ADD COLUMN "reminder1DaySentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Webinar" ALTER COLUMN "remindersEnabled" SET DEFAULT true;
