export interface PlacesIntegrationStatus {
  configured: boolean;
  missingEnvVars: string[];
}

export function getPlacesIntegrationStatus(): PlacesIntegrationStatus {
  const configured = Boolean(process.env.GOOGLE_PLACES_API_KEY?.trim());
  return {
    configured,
    missingEnvVars: configured ? [] : ['GOOGLE_PLACES_API_KEY'],
  };
}

export interface DiscoveredBusiness {
  businessName: string;
  websiteUrl: string;
  domain: string;
  phone: string | null;
  location: string;
  country: string | null;
  googlePlaceId: string;
  googleRating: number | null;
  googleReviewCount: number | null;
}

export function normalizeWebsiteUrl(raw: string): { url: string; domain: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const domain = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (!domain || !domain.includes('.')) return null;
    return {
      url: `${parsed.protocol}//${parsed.hostname}${parsed.pathname === '/' ? '' : parsed.pathname}`,
      domain,
    };
  } catch {
    return null;
  }
}

export async function searchBusinessesByTradeAndLocation({
  trade,
  location,
  maxResults = 15,
}: {
  trade: string;
  location: string;
  maxResults?: number;
}): Promise<
  | { ok: true; businesses: DiscoveredBusiness[]; totalRaw: number }
  | { ok: false; configured: boolean; message: string }
> {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      configured: false,
      message:
        'GOOGLE_PLACES_API_KEY is not configured yet. Add it in Vercel Environment Variables to enable live global search, or import business URLs manually below.',
    };
  }

  const textQuery = `${trade.trim()} in ${location.trim()}`;
  const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask':
        'places.id,places.displayName,places.formattedAddress,places.websiteUri,places.internationalPhoneNumber,places.nationalPhoneNumber,places.rating,places.userRatingCount,places.addressComponents',
    },
    body: JSON.stringify({
      textQuery,
      maxResultCount: Math.min(Math.max(maxResults, 1), 20),
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    return {
      ok: false,
      configured: true,
      message: `Google Places search failed (${response.status}). ${errorText.slice(0, 180)}`,
    };
  }

  const data = (await response.json()) as {
    places?: Array<{
      id?: string;
      displayName?: { text?: string };
      formattedAddress?: string;
      websiteUri?: string;
      internationalPhoneNumber?: string;
      nationalPhoneNumber?: string;
      rating?: number;
      userRatingCount?: number;
      addressComponents?: Array<{ longText?: string; types?: string[] }>;
    }>;
  };

  const places = data.places || [];
  const seenDomains = new Set<string>();
  const businesses: DiscoveredBusiness[] = [];

  for (const place of places) {
    if (!place.websiteUri || !place.id) continue;
    const normalized = normalizeWebsiteUrl(place.websiteUri);
    if (!normalized) continue;
    // Skip social-only profiles where the business has no real website
    if (
      /(facebook\.com|instagram\.com|linkedin\.com|twitter\.com|x\.com|tiktok\.com|youtube\.com|wa\.me|linktr\.ee)$/i.test(
        normalized.domain
      )
    ) {
      continue;
    }
    if (seenDomains.has(normalized.domain)) continue;
    seenDomains.add(normalized.domain);

    const countryComponent = place.addressComponents?.find((c) => c.types?.includes('country'));

    businesses.push({
      businessName: place.displayName?.text?.trim() || normalized.domain,
      websiteUrl: normalized.url,
      domain: normalized.domain,
      phone: place.internationalPhoneNumber || place.nationalPhoneNumber || null,
      location: place.formattedAddress || location.trim(),
      country: countryComponent?.longText || null,
      googlePlaceId: place.id,
      googleRating: typeof place.rating === 'number' ? place.rating : null,
      googleReviewCount: typeof place.userRatingCount === 'number' ? place.userRatingCount : null,
    });
  }

  return { ok: true, businesses, totalRaw: places.length };
}
