import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminRequest } from '@/lib/auth/admin-request';
import { searchBusinessesByTradeAndLocation } from '@/lib/places-search';

export async function POST(request: NextRequest) {
  const auth = await requireAdminRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as {
      trade?: string;
      location?: string;
      maxResults?: number;
    };

    const trade = body.trade?.trim();
    const location = body.location?.trim();

    if (!trade || !location) {
      return NextResponse.json(
        { error: 'Please provide both a trade/industry and a location.' },
        { status: 400 }
      );
    }

    const result = await searchBusinessesByTradeAndLocation({
      trade,
      location,
      maxResults: body.maxResults || 15,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.message, configured: result.configured },
        { status: result.configured ? 502 : 400 }
      );
    }

    const saved = [];
    for (const biz of result.businesses) {
      const lead = await prisma.lead.upsert({
        where: { domain: biz.domain },
        update: {
          businessName: biz.businessName,
          websiteUrl: biz.websiteUrl,
          phone: biz.phone ?? undefined,
          trade,
          location: biz.location,
          country: biz.country ?? undefined,
          googleRating: biz.googleRating ?? undefined,
          googleReviewCount: biz.googleReviewCount ?? undefined,
        },
        create: {
          businessName: biz.businessName,
          websiteUrl: biz.websiteUrl,
          domain: biz.domain,
          phone: biz.phone,
          trade,
          location: biz.location,
          country: biz.country,
          googlePlaceId: biz.googlePlaceId,
          googleRating: biz.googleRating,
          googleReviewCount: biz.googleReviewCount,
          status: 'DISCOVERED',
        },
      });
      saved.push(lead);
    }

    return NextResponse.json({
      foundWithWebsite: saved.length,
      totalRaw: result.totalRaw,
      leads: saved,
    });
  } catch (error) {
    console.error('Lead search error:', error);
    return NextResponse.json({ error: 'Business search failed.' }, { status: 500 });
  }
}
