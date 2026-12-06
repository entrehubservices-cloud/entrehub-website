import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { triggerHotLeadMoveIfEligible } from "@/lib/prospect-actions";

interface ResendWebhookPayload {
  type?: string;
  created_at?: string;
  data?: {
    email_id?: string;
    to?: string[];
    click?: { link?: string };
    bounce?: { message?: string; type?: string };
  };
}

// POST /api/webhooks/resend — receives real-time delivery, open, click, bounce & complaint events
export async function POST(request: NextRequest) {
  try {
    const payload = (await request.json()) as ResendWebhookPayload;
    const eventType = payload.type || "";
    const emailId = payload.data?.email_id;

    if (!emailId || !eventType) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const audit = await prisma.websiteAudit.findUnique({
      where: { resendEmailId: emailId },
      select: {
        id: true,
        leadId: true,
        emailOpenCount: true,
        emailDeliveredAt: true,
        emailOpenedAt: true,
        emailClickedAt: true,
        emailDeliveryState: true,
      },
    });

    if (!audit) {
      return NextResponse.json({ ok: true, matched: false });
    }

    const now = payload.created_at ? new Date(payload.created_at) : new Date();

    if (eventType === "email.delivered") {
      const promote = audit.emailDeliveryState === "SENT" || audit.emailDeliveryState === "DRAFT";
      await Promise.all([
        prisma.websiteAudit.update({
          where: { id: audit.id },
          data: {
            emailDeliveredAt: audit.emailDeliveredAt || now,
            ...(promote ? { emailDeliveryState: "DELIVERED" } : {}),
          },
        }),
        prisma.leadEmailEvent.create({
          data: { auditId: audit.id, eventType: "DELIVERED", meta: "resend_webhook" },
        }),
      ]);
    } else if (eventType === "email.opened") {
      const promote =
        audit.emailDeliveryState === "SENT" ||
        audit.emailDeliveryState === "DELIVERED" ||
        audit.emailDeliveryState === "DRAFT";
      await Promise.all([
        prisma.websiteAudit.update({
          where: { id: audit.id },
          data: {
            emailOpenedAt: audit.emailOpenedAt || now,
            emailOpenCount: { increment: 1 },
            ...(promote ? { emailDeliveryState: "OPENED" } : {}),
          },
        }),
        prisma.leadEmailEvent.create({
          data: { auditId: audit.id, eventType: "OPENED", meta: "resend_webhook" },
        }),
      ]);
      if (audit.emailOpenCount + 1 >= 2) {
        await triggerHotLeadMoveIfEligible(audit.id, "Opened email 2+ times");
      }
    } else if (eventType === "email.clicked") {
      await Promise.all([
        prisma.websiteAudit.update({
          where: { id: audit.id },
          data: {
            emailClickedAt: audit.emailClickedAt || now,
            emailOpenedAt: audit.emailOpenedAt || now,
            emailClickCount: { increment: 1 },
            emailDeliveryState: "CLICKED",
          },
        }),
        prisma.leadEmailEvent.create({
          data: {
            auditId: audit.id,
            eventType: "CLICKED",
            targetUrl: payload.data?.click?.link || null,
            meta: "resend_webhook",
          },
        }),
      ]);
      await triggerHotLeadMoveIfEligible(audit.id, "Clicked link in email");
    } else if (eventType === "email.bounced") {
      const reason = payload.data?.bounce?.message || payload.data?.bounce?.type || "Bounced";
      await Promise.all([
        prisma.websiteAudit.update({
          where: { id: audit.id },
          data: {
            emailBouncedAt: now,
            emailBounceReason: reason.slice(0, 300),
            emailDeliveryState: "BOUNCED",
          },
        }),
        prisma.lead.update({
          where: { id: audit.leadId },
          data: { status: "BOUNCED", followUpPaused: true },
        }),
        prisma.leadEmailEvent.create({
          data: { auditId: audit.id, eventType: "BOUNCED", meta: reason.slice(0, 300) },
        }),
      ]);
    } else if (eventType === "email.complained") {
      await Promise.all([
        prisma.websiteAudit.update({
          where: { id: audit.id },
          data: { emailDeliveryState: "COMPLAINED" },
        }),
        prisma.lead.update({
          where: { id: audit.leadId },
          data: { status: "UNSUBSCRIBED", unsubscribedAt: now, followUpPaused: true },
        }),
        prisma.leadEmailEvent.create({
          data: { auditId: audit.id, eventType: "COMPLAINED", meta: "resend_webhook" },
        }),
      ]);
    }

    return NextResponse.json({ ok: true, matched: true, eventType });
  } catch (error) {
    console.error("Resend webhook error:", error);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
