import { prisma } from "@/lib/prisma";
import { sendHotLeadAlertEmail } from "@/lib/email";
import { siteUrl } from "@/lib/seo";

const TERMINAL_STATUSES = new Set(["BOOKED", "UNSUBSCRIBED", "BOUNCED"]);

/**
 * Action #1: When a prospect opens 2+ times, clicks a link, or views their hosted scorecard
 * (and has not booked/unsubscribed/bounced), promote lead to ENGAGED and send a one-time
 * instant Hot-Lead Alert email to Gabriel (info@entrehubng.com -> Gmail).
 */
export async function triggerHotLeadMoveIfEligible(
  auditId: string,
  triggerReason: string
): Promise<void> {
  try {
    const audit = await prisma.websiteAudit.findUnique({
      where: { id: auditId },
      include: { lead: true },
    });

    if (!audit || !audit.emailSentAt) return;
    if (TERMINAL_STATUSES.has(audit.lead.status)) return;

    // Promote lead to ENGAGED if not already
    if (audit.lead.status !== "ENGAGED") {
      await prisma.lead.update({
        where: { id: audit.leadId },
        data: { status: "ENGAGED" },
      });
    }

    // Send instant alert email only once per audit
    if (audit.hotAlertSentAt) return;

    // Atomic guard: claim hotAlertSentAt before sending to avoid race duplicates
    const claimed = await prisma.websiteAudit.updateMany({
      where: { id: audit.id, hotAlertSentAt: null },
      data: { hotAlertSentAt: new Date() },
    });
    if (claimed.count === 0) return;

    const reportUrl = `${siteUrl}/audit/${encodeURIComponent(audit.publicSlug)}`;
    const adminUrl = `${siteUrl}/admin/leads`;

    const res = await sendHotLeadAlertEmail({
      businessName: audit.lead.businessName,
      domain: audit.lead.domain,
      prospectEmail: audit.lead.email,
      phone: audit.lead.phone,
      overallScore: audit.overallScore,
      triggerReason,
      reportUrl,
      adminUrl,
    });

    if (res.status === "SENT") {
      await prisma.leadEmailEvent.create({
        data: {
          auditId: audit.id,
          eventType: "HOT_ALERT_SENT",
          meta: triggerReason,
        },
      });
    }
  } catch (error) {
    console.error("Hot lead alert trigger failed:", error);
  }
}
