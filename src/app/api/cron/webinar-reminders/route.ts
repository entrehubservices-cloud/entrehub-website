import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminRequest } from "@/lib/auth/admin-request";
import { sendWebinarReminderEmail } from "@/lib/email";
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

async function runDueReminders(options?: {
  webinarId?: string;
  forceStage?: "2_DAYS" | "1_DAY";
}) {
  const now = new Date();

  const webinars = await prisma.webinar.findMany({
    where: {
      ...(options?.webinarId ? { id: options.webinarId } : {}),
      OR: [{ status: "PUBLISHED" }, { isActive: true }],
      remindersEnabled: true,
      scheduledAt: { gt: now },
    },
    include: {
      registrations: {
        where: {
          paymentStatus: { in: ["FREE", "PAID"] },
        },
      },
    },
  });

  let sent2Day = 0;
  let sent1Day = 0;
  let failed = 0;
  let skipped = 0;
  const details: Array<{
    webinarId: string;
    title: string;
    stage: "2_DAYS" | "1_DAY";
    sent: number;
    failed: number;
  }> = [];

  for (const webinar of webinars) {
    const msUntilStart = new Date(webinar.scheduledAt).getTime() - now.getTime();
    const hoursUntilStart = msUntilStart / HOUR_MS;

    const stagesToRun: Array<"2_DAYS" | "1_DAY"> = [];
    if (options?.forceStage) {
      stagesToRun.push(options.forceStage);
    } else {
      // 2-day window: 36h to 56h before event (safe for daily 08:00 UTC cron)
      if (hoursUntilStart >= 36 && hoursUntilStart <= 56) {
        stagesToRun.push("2_DAYS");
      }
      // 1-day window: 12h to 32h before event
      if (hoursUntilStart >= 12 && hoursUntilStart <= 32) {
        stagesToRun.push("1_DAY");
      }
    }

    if (stagesToRun.length === 0) continue;

    const eventUrl = `${siteUrl}/events/${encodeURIComponent(webinar.slug || webinar.id)}`;
    const scheduledAt = new Date(webinar.scheduledAt);
    const endsAt = webinar.endsAt
      ? new Date(webinar.endsAt)
      : new Date(scheduledAt.getTime() + HOUR_MS);

    for (const stage of stagesToRun) {
      let stageSent = 0;
      let stageFailed = 0;

      for (const reg of webinar.registrations) {
        const alreadySent =
          stage === "2_DAYS" ? Boolean(reg.reminder2DaySentAt) : Boolean(reg.reminder1DaySentAt);
        if (alreadySent) {
          skipped += 1;
          continue;
        }

        const result = await sendWebinarReminderEmail({
          webinarId: webinar.id,
          registrationId: reg.id,
          stage,
          email: reg.email,
          firstName: reg.firstName,
          webinarTitle: webinar.title,
          scheduledAt,
          endsAt,
          eventTimezone: webinar.timezone || "Africa/Lagos",
          meetingLink: webinar.meetingLink,
          location: webinar.location,
          format: webinar.format,
          eventUrl,
        });

        if (result.status === "SENT") {
          const stamp = new Date();
          await prisma.webinarRegistration.update({
            where: { id: reg.id },
            data:
              stage === "2_DAYS"
                ? { reminder2DaySentAt: stamp, reminderSentAt: stamp }
                : { reminder1DaySentAt: stamp, reminderSentAt: stamp },
          });
          stageSent += 1;
          if (stage === "2_DAYS") sent2Day += 1;
          else sent1Day += 1;
        } else {
          stageFailed += 1;
          failed += 1;
        }
      }

      details.push({
        webinarId: webinar.id,
        title: webinar.title,
        stage,
        sent: stageSent,
        failed: stageFailed,
      });
    }
  }

  return {
    checkedWebinars: webinars.length,
    sent2Day,
    sent1Day,
    failed,
    skipped,
    details,
  };
}

// GET /api/cron/webinar-reminders — invoked daily by Vercel Cron
export async function GET(request: NextRequest) {
  const authorized = await authorizeCronOrAdmin(request);
  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await runDueReminders();
    return NextResponse.json({ ok: true, ...summary });
  } catch (error) {
    console.error("Webinar reminder cron error:", error);
    return NextResponse.json({ error: "Failed to run webinar reminders." }, { status: 500 });
  }
}

// POST /api/cron/webinar-reminders — manual trigger from /admin/webinar
export async function POST(request: NextRequest) {
  const authorized = await authorizeCronOrAdmin(request);
  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      webinarId?: string;
      stage?: "2_DAYS" | "1_DAY";
    };
    const summary = await runDueReminders({
      webinarId: body.webinarId?.trim() || undefined,
      forceStage: body.stage === "2_DAYS" || body.stage === "1_DAY" ? body.stage : undefined,
    });
    return NextResponse.json({ ok: true, ...summary });
  } catch (error) {
    console.error("Manual webinar reminder trigger error:", error);
    return NextResponse.json({ error: "Failed to send webinar reminders." }, { status: 500 });
  }
}
