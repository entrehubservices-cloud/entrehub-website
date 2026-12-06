import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminRequest } from "@/lib/auth/admin-request";
import {
  sendDiscoveryBookingReminderEmail,
  sendEngagedFollowUpEmail,
  sendUnopenedBumpEmail,
} from "@/lib/email";
import { siteUrl } from "@/lib/seo";

const HOUR_MS = 60 * 60 * 1000;

async function authorizeCronOrAdmin(request: NextRequest): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization");
  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    return true;
  }
  const admin = await requireAdminRequest(request);
  return admin.ok;
}

async function runProspectAutomations() {
  const now = new Date();
  const cutoff24h = new Date(now.getTime() - 24 * HOUR_MS);
  const cutoff48h = new Date(now.getTime() - 48 * HOUR_MS);
  const reminderWindowStart = new Date(now.getTime() + 12 * HOUR_MS);
  const reminderWindowEnd = new Date(now.getTime() + 36 * HOUR_MS);

  const startOfUtcDay = new Date();
  startOfUtcDay.setUTCHours(0, 0, 0, 0);
  const dailyLimit = Math.min(
    80,
    Math.max(5, parseInt(process.env.DAILY_OUTREACH_LIMIT || "25", 10) || 25)
  );

  const [initialSentToday, autoSentToday] = await Promise.all([
    prisma.websiteAudit.count({
      where: {
        emailStatus: "SENT",
        emailSentAt: { gte: startOfUtcDay },
      },
    }),
    prisma.leadEmailEvent.count({
      where: {
        eventType: { in: ["FOLLOWUP_24H", "BUMP_2D"] },
        createdAt: { gte: startOfUtcDay },
      },
    }),
  ]);

  let sentToday = initialSentToday + autoSentToday;
  let sentEngagedFollowUps = 0;
  let sentUnopenedBumps = 0;
  let sentBookingReminders = 0;
  let skippedByDailyCap = 0;
  let failed = 0;

  // Action #2: 24-hour follow-up for engaged prospects (clicked link or viewed scorecard) who have not booked
  const engagedDue = await prisma.websiteAudit.findMany({
    where: {
      emailStatus: "SENT",
      engagedFollowUpSentAt: null,
      emailBouncedAt: null,
      OR: [
        { emailClickedAt: { lte: cutoff24h } },
        { viewedAt: { lte: cutoff24h } },
      ],
      lead: {
        followUpPaused: false,
        status: { notIn: ["BOOKED", "UNSUBSCRIBED", "BOUNCED"] },
        email: { not: null },
      },
    },
    include: { lead: true },
    orderBy: { emailSentAt: "asc" },
    take: 40,
  });

  for (const audit of engagedDue) {
    if (!audit.lead.email) continue;
    if (sentToday >= dailyLimit) {
      skippedByDailyCap += 1;
      continue;
    }

    const slug = encodeURIComponent(audit.publicSlug);
    const bookingUrl = `${siteUrl}/api/track/click/${slug}?target=book`;
    const reportUrl = `${siteUrl}/api/track/click/${slug}?target=report`;
    const unsubscribeUrl = `${siteUrl}/api/leads/unsubscribe?id=${encodeURIComponent(audit.lead.id)}`;

    const res = await sendEngagedFollowUpEmail({
      to: audit.lead.email,
      businessName: audit.lead.businessName,
      domain: audit.lead.domain,
      overallScore: audit.overallScore,
      bookingUrl,
      reportUrl,
      unsubscribeUrl,
    });

    if (res.status === "SENT") {
      await Promise.all([
        prisma.websiteAudit.update({
          where: { id: audit.id },
          data: { engagedFollowUpSentAt: new Date() },
        }),
        prisma.leadEmailEvent.create({
          data: {
            auditId: audit.id,
            eventType: "FOLLOWUP_24H",
            meta: "24h engaged follow-up sent",
          },
        }),
      ]);
      sentEngagedFollowUps += 1;
      sentToday += 1;
    } else {
      failed += 1;
    }
  }

  // Action #3: 2-day (48-hour) gentle bump for delivered/sent emails that were never opened, clicked, or viewed
  const unopenedDue = await prisma.websiteAudit.findMany({
    where: {
      emailStatus: "SENT",
      emailSentAt: { lte: cutoff48h },
      emailOpenedAt: null,
      emailClickedAt: null,
      viewCount: 0,
      emailBouncedAt: null,
      unopenedBumpSentAt: null,
      engagedFollowUpSentAt: null,
      lead: {
        followUpPaused: false,
        status: { notIn: ["BOOKED", "UNSUBSCRIBED", "BOUNCED"] },
        email: { not: null },
      },
    },
    include: { lead: true },
    orderBy: { emailSentAt: "asc" },
    take: 40,
  });

  for (const audit of unopenedDue) {
    if (!audit.lead.email) continue;
    if (sentToday >= dailyLimit) {
      skippedByDailyCap += 1;
      continue;
    }

    const slug = encodeURIComponent(audit.publicSlug);
    const bookingUrl = `${siteUrl}/api/track/click/${slug}?target=book`;
    const reportUrl = `${siteUrl}/api/track/click/${slug}?target=report`;
    const unsubscribeUrl = `${siteUrl}/api/leads/unsubscribe?id=${encodeURIComponent(audit.lead.id)}`;

    const res = await sendUnopenedBumpEmail({
      to: audit.lead.email,
      businessName: audit.lead.businessName,
      domain: audit.lead.domain,
      overallScore: audit.overallScore,
      bookingUrl,
      reportUrl,
      unsubscribeUrl,
    });

    if (res.status === "SENT") {
      await Promise.all([
        prisma.websiteAudit.update({
          where: { id: audit.id },
          data: { unopenedBumpSentAt: new Date() },
        }),
        prisma.leadEmailEvent.create({
          data: {
            auditId: audit.id,
            eventType: "BUMP_2D",
            meta: "2-day unopened bump sent",
          },
        }),
      ]);
      sentUnopenedBumps += 1;
      sentToday += 1;
    } else {
      failed += 1;
    }
  }

  // Action #4: 1-day meeting reminder for confirmed discovery bookings (12h to 36h before start)
  const bookingsDue = await prisma.discoveryBooking.findMany({
    where: {
      status: "CONFIRMED",
      reminder1DaySentAt: null,
      scheduledAt: {
        gte: reminderWindowStart,
        lte: reminderWindowEnd,
      },
    },
    orderBy: { scheduledAt: "asc" },
    take: 40,
  });

  for (const booking of bookingsDue) {
    const auditUrl = booking.auditSlug
      ? `${siteUrl}/audit/${encodeURIComponent(booking.auditSlug)}`
      : null;

    const res = await sendDiscoveryBookingReminderEmail({
      bookingId: booking.id,
      name: booking.name,
      email: booking.email,
      company: booking.company,
      auditUrl,
      scheduledAt: new Date(booking.scheduledAt),
      endsAt: new Date(booking.endsAt),
      timezone: booking.timezone || "Africa/Lagos",
      meetingLink: booking.meetingLink,
    });

    if (res.status === "SENT") {
      await prisma.discoveryBooking.update({
        where: { id: booking.id },
        data: { reminder1DaySentAt: new Date() },
      });
      sentBookingReminders += 1;
    } else {
      failed += 1;
    }
  }

  return {
    checkedEngaged: engagedDue.length,
    checkedUnopened: unopenedDue.length,
    checkedBookings: bookingsDue.length,
    sentEngagedFollowUps,
    sentUnopenedBumps,
    sentBookingReminders,
    skippedByDailyCap,
    failed,
    dailyOutreachUsed: sentToday,
    dailyOutreachLimit: dailyLimit,
  };
}

// GET /api/cron/prospect-automations — invoked daily by Vercel Cron
export async function GET(request: NextRequest) {
  const authorized = await authorizeCronOrAdmin(request);
  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await runProspectAutomations();
    return NextResponse.json({ ok: true, ...summary });
  } catch (error) {
    console.error("Prospect automations cron error:", error);
    return NextResponse.json(
      { error: "Failed to run prospect automations." },
      { status: 500 }
    );
  }
}

// POST /api/cron/prospect-automations — manual trigger from /admin/leads
export async function POST(request: NextRequest) {
  const authorized = await authorizeCronOrAdmin(request);
  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await runProspectAutomations();
    return NextResponse.json({ ok: true, ...summary });
  } catch (error) {
    console.error("Manual prospect automations error:", error);
    return NextResponse.json(
      { error: "Failed to run prospect automations." },
      { status: 500 }
    );
  }
}
