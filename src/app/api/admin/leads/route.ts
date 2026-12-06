import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminRequest } from '@/lib/auth/admin-request';
import { getPlacesIntegrationStatus, normalizeWebsiteUrl } from '@/lib/places-search';
import { getEmailIntegrationStatus } from '@/lib/email';
import { getGoogleCalendarIntegrationStatus } from '@/lib/google-calendar';

export async function GET(request: NextRequest) {
  const auth = await requireAdminRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status')?.trim();
  const q = searchParams.get('q')?.trim();

  const where: Record<string, unknown> = {};
  if (status && status !== 'ALL') {
    where.status = status;
  }
  if (q) {
    where.OR = [
      { businessName: { contains: q, mode: 'insensitive' } },
      { domain: { contains: q, mode: 'insensitive' } },
      { trade: { contains: q, mode: 'insensitive' } },
      { location: { contains: q, mode: 'insensitive' } },
      { email: { contains: q, mode: 'insensitive' } },
    ];
  }

  const startOfUtcDay = new Date();
  startOfUtcDay.setUTCHours(0, 0, 0, 0);
  const dailyLimit = Math.min(
    80,
    Math.max(5, parseInt(process.env.DAILY_OUTREACH_LIMIT || '25', 10) || 25)
  );

  const [leads, bookings, sentToday, totalLeads, auditedLeads, sentAudits, deliveredAudits, openedAudits, clickedAudits, viewedAudits, bouncedAudits, bookedLeads, unsubscribedLeads] =
    await Promise.all([
      prisma.lead.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 150,
        include: {
          audits: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            include: {
              events: {
                orderBy: { createdAt: 'desc' },
                take: 15,
              },
            },
          },
          bookings: {
            orderBy: { scheduledAt: 'desc' },
            take: 3,
          },
        },
      }),
      prisma.discoveryBooking.findMany({
        orderBy: { scheduledAt: 'desc' },
        take: 50,
      }),
      prisma.websiteAudit.count({
        where: {
          emailStatus: 'SENT',
          emailSentAt: { gte: startOfUtcDay },
        },
      }),
      prisma.lead.count(),
      prisma.lead.count({ where: { audits: { some: {} } } }),
      prisma.websiteAudit.count({ where: { emailStatus: 'SENT' } }),
      prisma.websiteAudit.count({
        where: {
          OR: [
            { emailDeliveredAt: { not: null } },
            { emailOpenedAt: { not: null } },
            { emailClickedAt: { not: null } },
          ],
        },
      }),
      prisma.websiteAudit.count({ where: { emailOpenedAt: { not: null } } }),
      prisma.websiteAudit.count({ where: { emailClickedAt: { not: null } } }),
      prisma.websiteAudit.count({ where: { viewCount: { gt: 0 } } }),
      prisma.websiteAudit.count({ where: { emailBouncedAt: { not: null } } }),
      prisma.lead.count({ where: { status: 'BOOKED' } }),
      prisma.lead.count({ where: { status: 'UNSUBSCRIBED' } }),
    ]);

  const pct = (num: number, den: number) =>
    den > 0 ? Math.round((num / den) * 1000) / 10 : 0;

  return NextResponse.json({
    leads,
    bookings,
    funnelStats: {
      totalLeads,
      auditedLeads,
      sent: sentAudits,
      delivered: deliveredAudits,
      opened: openedAudits,
      clicked: clickedAudits,
      viewed: viewedAudits,
      booked: bookedLeads,
      bounced: bouncedAudits,
      unsubscribed: unsubscribedLeads,
      openRate: pct(openedAudits, sentAudits),
      clickRate: pct(clickedAudits, sentAudits),
      bookingRate: pct(bookedLeads, sentAudits),
    },
    dailyEmailStats: {
      sentToday,
      dailyLimit,
      remainingToday: Math.max(0, dailyLimit - sentToday),
      resendPlanCap: 100,
    },
    integrations: {
      places: getPlacesIntegrationStatus(),
      email: getEmailIntegrationStatus(),
      calendar: getGoogleCalendarIntegrationStatus(),
    },
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as {
      businessName?: string;
      websiteUrl?: string;
      email?: string;
      phone?: string;
      trade?: string;
      location?: string;
      country?: string;
      notes?: string;
      batchUrls?: string;
    };

    // Support batch import (one URL per line, optionally "Name, https://example.com, email@example.com")
    if (body.batchUrls && body.batchUrls.trim()) {
      const lines = body.batchUrls
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      const created: unknown[] = [];
      const skipped: string[] = [];

      for (const line of lines.slice(0, 50)) {
        const parts = line.split(',').map((p) => p.trim());
        const rawUrl = parts.length >= 2 && /\./.test(parts[1]) ? parts[1] : parts[0];
        const normalized = normalizeWebsiteUrl(rawUrl);
        if (!normalized) {
          skipped.push(line);
          continue;
        }
        const businessName =
          parts.length >= 2 && /\./.test(parts[1]) ? parts[0] : normalized.domain;
        const email =
          parts.length >= 3 && parts[2].includes('@') ? parts[2].toLowerCase() : null;

        const lead = await prisma.lead.upsert({
          where: { domain: normalized.domain },
          update: {
            ...(email ? { email } : {}),
            ...(body.trade?.trim() ? { trade: body.trade.trim() } : {}),
            ...(body.location?.trim() ? { location: body.location.trim() } : {}),
          },
          create: {
            businessName,
            websiteUrl: normalized.url,
            domain: normalized.domain,
            email,
            trade: body.trade?.trim() || null,
            location: body.location?.trim() || null,
            country: body.country?.trim() || null,
            status: 'DISCOVERED',
          },
        });
        created.push(lead);
      }

      return NextResponse.json({ createdCount: created.length, skipped, leads: created }, { status: 201 });
    }

    if (!body.websiteUrl) {
      return NextResponse.json({ error: 'Website URL is required.' }, { status: 400 });
    }

    const normalized = normalizeWebsiteUrl(body.websiteUrl);
    if (!normalized) {
      return NextResponse.json({ error: 'Please enter a valid website URL.' }, { status: 400 });
    }

    const lead = await prisma.lead.upsert({
      where: { domain: normalized.domain },
      update: {
        businessName: body.businessName?.trim() || normalized.domain,
        websiteUrl: normalized.url,
        ...(body.email?.trim() ? { email: body.email.trim().toLowerCase() } : {}),
        ...(body.phone?.trim() ? { phone: body.phone.trim() } : {}),
        ...(body.trade?.trim() ? { trade: body.trade.trim() } : {}),
        ...(body.location?.trim() ? { location: body.location.trim() } : {}),
        ...(body.country?.trim() ? { country: body.country.trim() } : {}),
        ...(body.notes?.trim() ? { notes: body.notes.trim() } : {}),
      },
      create: {
        businessName: body.businessName?.trim() || normalized.domain,
        websiteUrl: normalized.url,
        domain: normalized.domain,
        email: body.email?.trim() ? body.email.trim().toLowerCase() : null,
        phone: body.phone?.trim() || null,
        trade: body.trade?.trim() || null,
        location: body.location?.trim() || null,
        country: body.country?.trim() || null,
        notes: body.notes?.trim() || null,
        status: 'DISCOVERED',
      },
    });

    return NextResponse.json({ lead }, { status: 201 });
  } catch (error) {
    console.error('Error creating lead:', error);
    return NextResponse.json({ error: 'Failed to save business lead.' }, { status: 500 });
  }
}
