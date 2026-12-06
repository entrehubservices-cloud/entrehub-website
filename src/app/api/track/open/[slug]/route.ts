import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { triggerHotLeadMoveIfEligible } from "@/lib/prospect-actions";

// 1x1 transparent GIF
const TRANSPARENT_GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64"
);

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;

  if (slug) {
    try {
      const audit = await prisma.websiteAudit.findUnique({
        where: { publicSlug: slug },
        select: {
          id: true,
          emailOpenCount: true,
          emailOpenedAt: true,
          emailDeliveryState: true,
          emailSentAt: true,
        },
      });

      // Only track opens after an email has actually been sent (ignore admin iframe previews)
      if (audit && audit.emailSentAt) {
        const now = new Date();
        const shouldPromoteState =
          audit.emailDeliveryState === "SENT" ||
          audit.emailDeliveryState === "DELIVERED" ||
          audit.emailDeliveryState === "DRAFT";

        await Promise.all([
          prisma.websiteAudit.update({
            where: { id: audit.id },
            data: {
              emailOpenCount: { increment: 1 },
              emailOpenedAt: audit.emailOpenedAt || now,
              ...(shouldPromoteState ? { emailDeliveryState: "OPENED" } : {}),
            },
          }),
          prisma.leadEmailEvent.create({
            data: {
              auditId: audit.id,
              eventType: "OPENED",
              meta: "pixel",
            },
          }),
        ]);

        if (audit.emailOpenCount + 1 >= 2) {
          await triggerHotLeadMoveIfEligible(audit.id, "Opened email 2+ times");
        }
      }
    } catch {
      // Never fail pixel delivery
    }
  }

  return new NextResponse(TRANSPARENT_GIF, {
    status: 200,
    headers: {
      "Content-Type": "image/gif",
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      Pragma: "no-cache",
      Expires: "0",
    },
  });
}
