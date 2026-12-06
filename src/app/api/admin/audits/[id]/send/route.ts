import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminRequest } from '@/lib/auth/admin-request';
import { sendAuditScorecardEmail } from '@/lib/email';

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
    const body = (await request.json().catch(() => ({}))) as {
      to?: string;
      subject?: string;
    };

    const audit = await prisma.websiteAudit.findUnique({
      where: { id },
      include: { lead: true },
    });

    if (!audit) {
      return NextResponse.json({ error: 'Audit not found.' }, { status: 404 });
    }

    if (audit.lead.status === 'UNSUBSCRIBED' || audit.lead.unsubscribedAt) {
      return NextResponse.json(
        { error: 'This lead has unsubscribed and cannot be emailed.' },
        { status: 400 }
      );
    }

    const recipient = (body.to?.trim() || audit.lead.email || '').toLowerCase();
    if (!recipient || !recipient.includes('@')) {
      return NextResponse.json(
        { error: 'A valid recipient email address is required before sending.' },
        { status: 400 }
      );
    }

    // Enforce safe daily outreach limit to protect domain reputation and stay under Resend's 100/day free cap
    const startOfUtcDay = new Date();
    startOfUtcDay.setUTCHours(0, 0, 0, 0);
    const dailyLimit = Math.min(
      80,
      Math.max(5, parseInt(process.env.DAILY_OUTREACH_LIMIT || '25', 10) || 25)
    );
    const sentToday = await prisma.websiteAudit.count({
      where: {
        emailStatus: 'SENT',
        emailSentAt: { gte: startOfUtcDay },
      },
    });
    if (sentToday >= dailyLimit) {
      return NextResponse.json(
        {
          error: `Daily outreach safety limit reached (${sentToday}/${dailyLimit} emails sent today). This protects entrehubng.com's sender reputation.`,
          limitReached: true,
        },
        { status: 429 }
      );
    }

    const subject = body.subject?.trim() || audit.emailSubject;

    const delivery = await sendAuditScorecardEmail({
      to: recipient,
      subject,
      html: audit.emailHtml,
      text: audit.emailText,
    });

    if (delivery.status !== 'SENT') {
      await prisma.websiteAudit.update({
        where: { id: audit.id },
        data: {
          emailStatus: delivery.status === 'SKIPPED_UNCONFIGURED' ? 'APPROVED' : 'FAILED',
          emailError: delivery.error || 'Email delivery failed',
        },
      });
      return NextResponse.json(
        {
          error: delivery.error || 'Email delivery failed.',
          status: delivery.status,
        },
        { status: delivery.status === 'SKIPPED_UNCONFIGURED' ? 400 : 502 }
      );
    }

    const updatedAudit = await prisma.websiteAudit.update({
      where: { id: audit.id },
      data: {
        emailSubject: subject,
        emailStatus: 'SENT',
        emailDeliveryState: 'SENT',
        emailSentAt: new Date(),
        emailError: null,
        ...(delivery.messageId ? { resendEmailId: delivery.messageId } : {}),
      },
    });

    await prisma.leadEmailEvent.create({
      data: {
        auditId: audit.id,
        eventType: 'SENT',
        meta: recipient,
      },
    });

    await prisma.lead.update({
      where: { id: audit.leadId },
      data: {
        email: recipient,
        status: 'EMAIL_SENT',
      },
    });

    return NextResponse.json({ ok: true, audit: updatedAudit });
  } catch (error) {
    console.error('Send audit email error:', error);
    return NextResponse.json({ error: 'Failed to send scorecard email.' }, { status: 500 });
  }
}
