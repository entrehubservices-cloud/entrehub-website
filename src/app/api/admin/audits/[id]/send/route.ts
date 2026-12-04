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
        emailSentAt: new Date(),
        emailError: null,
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
