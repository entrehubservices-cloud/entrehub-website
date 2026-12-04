import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireAdminRequest } from '@/lib/auth/admin-request';
import { runLiveWebsiteAudit } from '@/lib/website-auditor';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await context.params;
    const lead = await prisma.lead.findUnique({ where: { id } });
    if (!lead) {
      return NextResponse.json({ error: 'Lead not found.' }, { status: 404 });
    }

    const result = await runLiveWebsiteAudit({
      businessName: lead.businessName,
      websiteUrl: lead.websiteUrl,
      domain: lead.domain,
      leadId: lead.id,
      googleRating: lead.googleRating,
      googleReviewCount: lead.googleReviewCount,
    });

    const audit = await prisma.websiteAudit.create({
      data: {
        publicSlug: result.publicSlug,
        leadId: lead.id,
        auditedUrl: result.auditedUrl,
        overallScore: result.overallScore,
        scoresJson: result.categories as unknown as Prisma.InputJsonValue,
        topFixesJson: result.topFixes as unknown as Prisma.InputJsonValue,
        extractedEmails: result.extractedEmails,
        emailSubject: result.emailSubject,
        emailHtml: result.emailHtml,
        emailText: result.emailText,
        emailStatus: 'DRAFT',
      },
    });

    const autoEmail = !lead.email && result.extractedEmails.length > 0 ? result.extractedEmails[0] : undefined;

    const updatedLead = await prisma.lead.update({
      where: { id: lead.id },
      data: {
        ...(autoEmail ? { email: autoEmail } : {}),
        ...(lead.status === 'DISCOVERED' ? { status: 'AUDITED' } : {}),
      },
    });

    return NextResponse.json({ audit, lead: updatedLead }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Website audit failed.';
    console.error('Audit error:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
