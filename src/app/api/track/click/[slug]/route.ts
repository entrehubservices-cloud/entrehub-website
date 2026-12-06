import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { siteUrl } from "@/lib/seo";
import { triggerHotLeadMoveIfEligible } from "@/lib/prospect-actions";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const target = request.nextUrl.searchParams.get("target") || "report";

  // Strict allowlist of Entrehub destinations so this endpoint can never act as an open redirect
  let destination = `${siteUrl}/audit/${encodeURIComponent(slug)}`;
  if (target === "book") {
    destination = `${siteUrl}/book?audit=${encodeURIComponent(slug)}`;
  } else if (target === "pricing") {
    destination = `${siteUrl}/pricing`;
  }

  if (slug) {
    try {
      const audit = await prisma.websiteAudit.findUnique({
        where: { publicSlug: slug },
        select: {
          id: true,
          emailClickedAt: true,
          emailOpenedAt: true,
          emailSentAt: true,
        },
      });

      if (audit && audit.emailSentAt) {
        const now = new Date();
        await Promise.all([
          prisma.websiteAudit.update({
            where: { id: audit.id },
            data: {
              emailClickCount: { increment: 1 },
              emailClickedAt: audit.emailClickedAt || now,
              emailOpenedAt: audit.emailOpenedAt || now,
              emailDeliveryState: "CLICKED",
            },
          }),
          prisma.leadEmailEvent.create({
            data: {
              auditId: audit.id,
              eventType: "CLICKED",
              targetUrl: destination,
              meta: target,
            },
          }),
        ]);

        const triggerReason =
          target === "book"
            ? "Clicked Book a Call link"
            : target === "pricing"
              ? "Clicked Pricing link"
              : "Clicked View Scorecard link";
        await triggerHotLeadMoveIfEligible(audit.id, triggerReason);
      }
    } catch {
      // Never block redirect
    }
  }

  return NextResponse.redirect(destination, { status: 302 });
}
