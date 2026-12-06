import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createDiscoveryBookingCalendarEvent } from '@/lib/google-calendar';
import { sendDiscoveryBookingConfirmation } from '@/lib/email';
import { siteUrl } from '@/lib/seo';

// Generate 30-minute weekday slots between 09:00 and 16:30 WAT (UTC+1 -> 08:00 to 15:30 UTC)
function buildCandidateSlots(daysAhead = 14): string[] {
  const slots: string[] = [];
  const now = new Date();
  const minTime = now.getTime() + 2 * 60 * 60 * 1000; // at least 2 hours notice

  for (let d = 0; d <= daysAhead; d++) {
    const base = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + d));
    const dayOfWeek = base.getUTCDay();
    if (dayOfWeek === 0 || dayOfWeek === 6) continue; // Mon-Fri only

    // 09:00 WAT = 08:00 UTC ... 16:30 WAT = 15:30 UTC
    for (let hourUtc = 8; hourUtc <= 15; hourUtc++) {
      for (const minute of [0, 30]) {
        const slot = new Date(
          Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), hourUtc, minute, 0)
        );
        if (slot.getTime() >= minTime) {
          slots.push(slot.toISOString());
        }
      }
    }
  }
  return slots;
}

export async function GET() {
  try {
    const candidates = buildCandidateSlots(14);
    const now = new Date();
    const existing = await prisma.discoveryBooking.findMany({
      where: {
        status: 'CONFIRMED',
        scheduledAt: { gte: now },
      },
      select: { scheduledAt: true },
    });

    const bookedSet = new Set(existing.map((b) => b.scheduledAt.toISOString()));
    const availableSlots = candidates.filter((iso) => !bookedSet.has(iso));

    return NextResponse.json({
      businessTimezone: 'Africa/Lagos',
      durationMinutes: 30,
      availableSlots,
    });
  } catch (error) {
    console.error('Error loading booking slots:', error);
    return NextResponse.json({ error: 'Failed to load available times.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      name?: string;
      email?: string;
      phone?: string;
      company?: string;
      websiteUrl?: string;
      notes?: string;
      scheduledAt?: string;
      timezone?: string;
      auditSlug?: string;
    };

    const name = body.name?.trim();
    const email = body.email?.trim().toLowerCase();
    const scheduledAtStr = body.scheduledAt?.trim();

    if (!name || !email || !email.includes('@') || !scheduledAtStr) {
      return NextResponse.json(
        { error: 'Please provide your name, a valid email address, and a meeting time.' },
        { status: 400 }
      );
    }

    const scheduledAt = new Date(scheduledAtStr);
    if (Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() < Date.now()) {
      return NextResponse.json({ error: 'Please select a valid future meeting time.' }, { status: 400 });
    }

    const endsAt = new Date(scheduledAt.getTime() + 30 * 60 * 1000);
    const timezone = body.timezone?.trim() || 'Africa/Lagos';

    // Check slot conflict
    const conflict = await prisma.discoveryBooking.findFirst({
      where: {
        status: 'CONFIRMED',
        scheduledAt,
      },
    });
    if (conflict) {
      return NextResponse.json(
        { error: 'That time slot was just taken. Please pick another time.' },
        { status: 409 }
      );
    }

    // Link to lead if auditSlug provided
    let leadId: string | null = null;
    let auditUrl: string | null = null;
    if (body.auditSlug?.trim()) {
      const audit = await prisma.websiteAudit.findUnique({
        where: { publicSlug: body.auditSlug.trim() },
        select: { leadId: true, publicSlug: true },
      });
      if (audit) {
        leadId = audit.leadId;
        auditUrl = `${siteUrl}/audit/${audit.publicSlug}`;
      }
    }

    const booking = await prisma.discoveryBooking.create({
      data: {
        leadId,
        auditSlug: body.auditSlug?.trim() || null,
        name,
        email,
        phone: body.phone?.trim() || null,
        company: body.company?.trim() || null,
        websiteUrl: body.websiteUrl?.trim() || null,
        notes: body.notes?.trim() || null,
        scheduledAt,
        endsAt,
        timezone,
        status: 'CONFIRMED',
      },
    });

    // Sync to Google Calendar & request Google Meet link
    const calendarResult = await createDiscoveryBookingCalendarEvent({
      id: booking.id,
      name,
      email,
      company: booking.company,
      websiteUrl: booking.websiteUrl,
      notes: booking.notes,
      auditUrl,
      scheduledAt,
      endsAt,
      timezone,
    });

    const meetingLink = calendarResult.ok ? calendarResult.meetingLink : null;
    const googleCalendarEventId = calendarResult.ok ? calendarResult.eventId : null;
    const googleCalendarHtmlLink = calendarResult.ok ? calendarResult.htmlLink : null;
    const calendarSyncStatus = calendarResult.ok
      ? 'SYNCED'
      : calendarResult.reason === 'NOT_CONFIGURED'
        ? 'NOT_CONFIGURED'
        : 'FAILED';
    const calendarSyncError = calendarResult.ok ? null : calendarResult.message;

    // Send confirmation email with meeting link + .ics calendar invite
    const emailResult = await sendDiscoveryBookingConfirmation({
      bookingId: booking.id,
      name,
      email,
      company: booking.company,
      websiteUrl: booking.websiteUrl,
      auditUrl,
      scheduledAt,
      endsAt,
      timezone,
      meetingLink,
    });

    const updated = await prisma.discoveryBooking.update({
      where: { id: booking.id },
      data: {
        meetingLink,
        googleCalendarEventId,
        googleCalendarHtmlLink,
        calendarSyncStatus,
        calendarSyncError,
        emailDeliveryStatus: emailResult.status,
      },
    });

    if (leadId) {
      await prisma.lead.update({
        where: { id: leadId },
        data: { status: 'BOOKED', followUpPaused: true },
      });
    }

    return NextResponse.json({ booking: updated }, { status: 201 });
  } catch (error) {
    console.error('Error creating discovery booking:', error);
    return NextResponse.json({ error: 'Failed to confirm booking. Please try again.' }, { status: 500 });
  }
}
