import crypto from 'crypto';
import { companyEmail, companyPhoneDisplay, siteName, siteUrl } from './seo';

export interface AuditCategoryScore {
  id:
    | 'first_impression'
    | 'mobile_experience'
    | 'speed'
    | 'google_visibility'
    | 'trust_signals'
    | 'call_to_action'
    | 'security'
    | 'ai_readiness';
  label: string;
  score: number; // 0 to 10
  summary: string;
  checks: Array<{ label: string; passed: boolean; detail: string }>;
}

export interface WebsiteAuditResult {
  publicSlug: string;
  auditedUrl: string;
  overallScore: number;
  categories: AuditCategoryScore[];
  topFixes: string[];
  extractedEmails: string[];
  emailSubject: string;
  emailHtml: string;
  emailText: string;
}

const USER_AGENT =
  'Mozilla/5.0 (compatible; EntrehubWebsiteAudit/1.0; +https://www.entrehubng.com)';

async function safeFetch(url: string, timeoutMs = 10000): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,text/plain,application/xml;q=0.9,*/*;q=0.8',
      },
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function extractPublicEmails(html: string): string[] {
  const found = new Set<string>();
  const mailtoMatches = html.matchAll(/mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi);
  for (const m of mailtoMatches) {
    if (m[1]) found.add(m[1].toLowerCase());
  }
  const plainMatches = html.matchAll(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/g);
  for (const m of plainMatches) {
    if (m[1]) found.add(m[1].toLowerCase());
  }
  return Array.from(found).filter(
    (email) =>
      !/(example\.com|sentry\.io|wixpress\.com|wordpress\.org|w3\.org|schema\.org|googleapis\.com|cloudflare\.com|png$|jpg$|webp$|svg$)/i.test(
        email
      )
  );
}

function makePublicSlug(domain: string): string {
  const clean = domain
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  const rand = crypto.randomBytes(4).toString('hex');
  return `${clean || 'site'}-${rand}`;
}

export async function runLiveWebsiteAudit({
  businessName,
  websiteUrl,
  domain,
  leadId,
  googleRating,
  googleReviewCount,
}: {
  businessName: string;
  websiteUrl: string;
  domain: string;
  leadId: string;
  googleRating?: number | null;
  googleReviewCount?: number | null;
}): Promise<WebsiteAuditResult> {
  const start = Date.now();
  const homeRes = await safeFetch(websiteUrl, 12000);
  const responseTimeMs = Date.now() - start;

  if (!homeRes) {
    throw new Error(`Could not reach ${websiteUrl}. Check that the domain is online and accessible.`);
  }

  const finalUrl = homeRes.url || websiteUrl;
  const origin = new URL(finalUrl).origin;
  const html = await homeRes.text();
  const htmlLower = html.toLowerCase();

  const [robotsRes, sitemapRes, llmsRes] = await Promise.all([
    safeFetch(`${origin}/robots.txt`, 6000),
    safeFetch(`${origin}/sitemap.xml`, 6000),
    safeFetch(`${origin}/llms.txt`, 6000),
  ]);

  const robotsText = robotsRes && robotsRes.ok ? await robotsRes.text() : '';
  const hasRobots = Boolean(robotsRes && robotsRes.ok && robotsText.trim().length > 0);
  const hasSitemap = Boolean(
    (sitemapRes && sitemapRes.ok) || /sitemap:/i.test(robotsText)
  );
  const hasLlmsTxt = Boolean(llmsRes && llmsRes.ok);

  const isHttps = finalUrl.startsWith('https://');
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const titleText = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
  const hasMetaDesc = /<meta[^>]+name=["']description["'][^>]+content=["'][^"']{20,}/i.test(html);
  const hasH1 = /<h1[\s>]/i.test(html);
  const hasViewport = /<meta[^>]+name=["']viewport["']/i.test(html);
  const hasCanonical = /<link[^>]+rel=["']canonical["']/i.test(html);
  const hasOg = /<meta[^>]+property=["']og:title["']/i.test(html);

  const imgTags = html.match(/<img\b[^>]*>/gi) || [];
  const lazyImgs = imgTags.filter((tag) => /loading=["']lazy["']/i.test(tag)).length;
  const modernImgs = imgTags.filter((tag) => /\.(webp|avif)\b|\/_next\/image/i.test(tag)).length;
  const htmlKb = Math.round(Buffer.byteLength(html, 'utf8') / 1024);

  const hasForm = /<form\b/i.test(html);
  const hasBookingLink =
    /(calendly\.com|cal\.com|acuityscheduling|tidycal|\/book\b|book a call|book an appointment|schedule a call)/i.test(
      html
    );
  const hasContactCta = /(contact|get a quote|request a quote|enquir|inquir|whatsapp|tel:)/i.test(
    html
  );

  const extractedEmails = extractPublicEmails(html);
  const hasPhone = /(tel:|(\+?\d[\d\s\-()]{8,}\d))/i.test(html);
  const hasPrivacyOrTerms = /(privacy|terms)/i.test(htmlLower);
  const hasReviewsOnHome =
    /(testimonial|review|client says|what our clients|google rating|stars|ratingvalue)/i.test(
      htmlLower
    );
  const socialLinksFound = [
    /instagram\.com\//i.test(html) ? 'Instagram' : null,
    /facebook\.com\//i.test(html) ? 'Facebook' : null,
    /linkedin\.com\//i.test(html) ? 'LinkedIn' : null,
    /tiktok\.com\//i.test(html) ? 'TikTok' : null,
  ].filter(Boolean) as string[];
  const hasSocialLinks = socialLinksFound.length > 0;

  // Security headers
  const hsts = homeRes.headers.get('strict-transport-security');
  const xfo = homeRes.headers.get('x-frame-options');
  const csp = homeRes.headers.get('content-security-policy');
  const hasFrameProtection = Boolean(xfo || (csp && /frame-ancestors/i.test(csp)));
  const xcto = homeRes.headers.get('x-content-type-options');
  const referrerPolicy = homeRes.headers.get('referrer-policy');

  // AI readiness signals
  const jsonLdMatches = html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>/gi) || [];
  const hasJsonLd = jsonLdMatches.length > 0;
  const hasFaqSchema = /"FAQPage"|'@type':\s*'FAQPage'/i.test(html);
  const hasFaqSection = /(frequently asked|id=["']faq["']|questions &amp; answers|questions and answers|<details\b)/i.test(
    htmlLower
  );
  const blocksAiBots =
    /user-agent:\s*(gptbot|claudebot|perplexitybot|oai-searchbot)[\s\S]{0,80}disallow:\s*\/\s*$/im.test(
      robotsText
    );
  const hasAiAssistant =
    /(intercom|crisp|tawk\.to|tidio|drift|zendesk|hubspot.*chat|ai assistant|ask .* ai|chatbot|live chat|chat-widget)/i.test(
      htmlLower
    );

  // 1. First impression
  const firstChecks = [
    { label: 'Homepage reachable (HTTP 200)', passed: homeRes.ok, detail: `HTTP ${homeRes.status}` },
    {
      label: 'Clear page title',
      passed: titleText.length >= 10,
      detail: titleText ? `"${titleText.slice(0, 65)}"` : 'Missing or very short <title> tag',
    },
    { label: 'Main headline (<h1>)', passed: hasH1, detail: hasH1 ? 'Found' : 'No <h1> headline found' },
    {
      label: 'Summary meta description',
      passed: hasMetaDesc,
      detail: hasMetaDesc ? 'Present' : 'Missing or too short',
    },
  ];
  const firstScore = Math.min(
    10,
    Math.round((firstChecks.filter((c) => c.passed).length / firstChecks.length) * 10)
  );

  // 2. Mobile experience
  const mobileChecks = [
    {
      label: 'Mobile viewport tag',
      passed: hasViewport,
      detail: hasViewport ? 'Set up for phones without zooming' : 'Missing viewport meta tag',
    },
    {
      label: 'Responsive layout signals',
      passed: /(media|sm:|md:|lg:|col-md|flex-wrap|grid-cols)/i.test(html),
      detail: 'Checked responsive layout markers in page markup',
    },
    {
      label: 'Accessible tap-to-call or contact link',
      passed: hasPhone || hasContactCta,
      detail: hasPhone ? 'Phone or contact link detected' : 'No clear mobile contact trigger found',
    },
  ];
  const mobileScore = Math.min(
    10,
    Math.round((mobileChecks.filter((c) => c.passed).length / mobileChecks.length) * 9) +
      (hasViewport ? 1 : 0)
  );

  // 3. Speed
  const fastTtfb = responseTimeMs < 1500;
  const reasonableSize = htmlKb < 250;
  const usesLazyOrModern = imgTags.length === 0 || lazyImgs > 0 || modernImgs > 0;
  const speedChecks = [
    {
      label: 'Server response time',
      passed: fastTtfb,
      detail: `Responded in ${(responseTimeMs / 1000).toFixed(2)}s (aim for under 1.5s)`,
    },
    {
      label: 'HTML page weight',
      passed: reasonableSize,
      detail: `${htmlKb} KB HTML payload`,
    },
    {
      label: 'Image optimisation & lazy loading',
      passed: usesLazyOrModern,
      detail:
        imgTags.length === 0
          ? 'No heavy inline images found'
          : `${lazyImgs}/${imgTags.length} lazy-loaded, ${modernImgs}/${imgTags.length} modern/optimised`,
    },
  ];
  let speedScore = 10;
  if (responseTimeMs >= 3000) speedScore -= 4;
  else if (responseTimeMs >= 1500) speedScore -= 2;
  if (!reasonableSize) speedScore -= 2;
  if (!usesLazyOrModern) speedScore -= 2;
  speedScore = Math.max(2, speedScore);

  // 4. Google visibility
  const seoChecks = [
    { label: 'Title & meta description', passed: Boolean(titleText && hasMetaDesc), detail: hasMetaDesc ? 'Both present' : 'Missing title or description' },
    { label: 'Canonical URL tag', passed: hasCanonical, detail: hasCanonical ? 'Present' : 'No canonical link tag found' },
    { label: 'robots.txt accessible', passed: hasRobots, detail: hasRobots ? 'Found at /robots.txt' : 'Not found' },
    { label: 'XML sitemap accessible', passed: hasSitemap, detail: hasSitemap ? 'Found at /sitemap.xml' : 'Not found' },
    { label: 'Open Graph preview tags', passed: hasOg, detail: hasOg ? 'Present' : 'Missing og:title' },
  ];
  const seoScore = Math.round((seoChecks.filter((c) => c.passed).length / seoChecks.length) * 10);

  // 5. Trust signals
  const trustChecks = [
    { label: 'HTTPS secure connection', passed: isHttps, detail: isHttps ? 'HTTPS active' : 'Not using HTTPS' },
    {
      label: 'Visible contact details',
      passed: hasPhone || extractedEmails.length > 0,
      detail: extractedEmails.length > 0 ? `Email found (${extractedEmails[0]})` : hasPhone ? 'Phone number found' : 'No email or phone detected on homepage',
    },
    {
      label: 'Reviews or testimonials on homepage',
      passed: hasReviewsOnHome,
      detail: hasReviewsOnHome
        ? 'Review or testimonial signals detected'
        : googleRating
          ? `No reviews shown on homepage (Google rating: ${googleRating}/5 from ${googleReviewCount ?? 0} reviews)`
          : 'No customer reviews or testimonials detected on homepage',
    },
    {
      label: 'Privacy / terms links',
      passed: hasPrivacyOrTerms,
      detail: hasPrivacyOrTerms ? 'Legal policy links present' : 'No privacy or terms link found',
    },
    {
      label: 'Active social media links',
      passed: hasSocialLinks,
      detail: hasSocialLinks
        ? `Linked channels: ${socialLinksFound.join(', ')}`
        : 'No Instagram, Facebook, LinkedIn or TikTok links detected on homepage',
    },
  ];
  const trustScore = Math.round((trustChecks.filter((c) => c.passed).length / trustChecks.length) * 10);

  // 6. Call to action
  const ctaChecks = [
    {
      label: 'Enquiry form on homepage',
      passed: hasForm,
      detail: hasForm ? 'Form detected on homepage' : 'No inline enquiry form on homepage',
    },
    {
      label: 'Direct booking or calendar link',
      passed: hasBookingLink,
      detail: hasBookingLink ? 'Booking link detected' : 'No booking link detected on homepage',
    },
    {
      label: 'Clear contact / quote prompt',
      passed: hasContactCta,
      detail: hasContactCta ? 'Contact action present' : 'Weak or missing contact prompt',
    },
  ];
  const ctaScore = Math.min(
    10,
    (hasForm ? 4 : 0) + (hasBookingLink ? 3 : 0) + (hasContactCta ? 3 : 0)
  );

  // 7. Security
  const secChecks = [
    { label: 'HTTPS active', passed: isHttps, detail: isHttps ? 'Encrypted HTTPS' : 'Insecure HTTP' },
    {
      label: 'Frame protection (X-Frame-Options / CSP)',
      passed: hasFrameProtection,
      detail: hasFrameProtection ? 'Protected against clickjacking/iframe embedding' : 'Other sites could embed your pages in a frame',
    },
    {
      label: 'MIME sniffing protection (X-Content-Type-Options)',
      passed: Boolean(xcto && /nosniff/i.test(xcto)),
      detail: xcto ? xcto : 'Missing X-Content-Type-Options: nosniff header',
    },
    {
      label: 'HSTS & Referrer-Policy headers',
      passed: Boolean(hsts || referrerPolicy),
      detail: hsts ? 'HSTS active' : referrerPolicy ? `Referrer-Policy: ${referrerPolicy}` : 'Missing HSTS and Referrer-Policy',
    },
  ];
  const secScore = Math.round((secChecks.filter((c) => c.passed).length / secChecks.length) * 10);

  // 8. AI readiness
  const aiChecks = [
    {
      label: 'AI crawlers allowed in robots.txt',
      passed: !blocksAiBots,
      detail: blocksAiBots
        ? 'robots.txt appears to block AI crawlers'
        : 'ChatGPT, Claude and Perplexity are not blocked',
    },
    {
      label: 'Structured business data (JSON-LD)',
      passed: hasJsonLd,
      detail: hasJsonLd
        ? `${jsonLdMatches.length} JSON-LD block(s) found`
        : 'No JSON-LD structured data for AI tools to read business details',
    },
    {
      label: 'Questions & answers (FAQ) for AI tools to quote',
      passed: hasFaqSchema || hasFaqSection,
      detail: hasFaqSchema
        ? 'FAQPage structured data found'
        : hasFaqSection
          ? 'FAQ section found (add FAQPage JSON-LD for stronger AI quoting)'
          : 'No Q&A section on homepage for AI tools to quote on prices, areas or hours',
    },
    {
      label: 'llms.txt AI summary file',
      passed: hasLlmsTxt,
      detail: hasLlmsTxt ? 'Found at /llms.txt' : 'No /llms.txt file found',
    },
    {
      label: '24/7 AI assistant or instant chat on homepage',
      passed: hasAiAssistant,
      detail: hasAiAssistant
        ? 'Assistant or live chat widget detected'
        : 'No AI assistant found on homepage, so after-hours visitors wait for a reply',
    },
  ];
  const aiScore = Math.round((aiChecks.filter((c) => c.passed).length / aiChecks.length) * 10);

  const categories: AuditCategoryScore[] = [
    {
      id: 'first_impression',
      label: 'First impression',
      score: firstScore,
      summary:
        firstScore >= 8
          ? 'Loads with a clear headline, page title and summary.'
          : 'Missing key opening signals (title, headline or description) that help new visitors decide quickly.',
      checks: firstChecks,
    },
    {
      id: 'mobile_experience',
      label: 'Mobile experience',
      score: mobileScore,
      summary:
        mobileScore >= 8
          ? 'Set up for phones and readable without zooming.'
          : 'Mobile setup can be tightened so phone visitors can read and contact you easily.',
      checks: mobileChecks,
    },
    {
      id: 'speed',
      label: 'Speed',
      score: speedScore,
      summary: `Homepage responded in ${(responseTimeMs / 1000).toFixed(2)}s (${htmlKb} KB HTML).${
        !usesLazyOrModern ? ' Images can be compressed and lazy-loaded for faster phone loads.' : ''
      }`,
      checks: speedChecks,
    },
    {
      id: 'google_visibility',
      label: 'Google visibility',
      score: seoScore,
      summary:
        seoScore >= 8
          ? 'Title, description, sitemap and robots.txt let search engines read the site cleanly.'
          : 'Missing search fundamentals (such as canonical tag, XML sitemap or meta description) that help Google index your pages.',
      checks: seoChecks,
    },
    {
      id: 'trust_signals',
      label: 'Trust signals',
      score: trustScore,
      summary: hasReviewsOnHome
        ? 'Shows clear trust signals and contact details.'
        : 'No customer reviews or testimonials detected on the homepage, which is often the first proof a new buyer looks for.',
      checks: trustChecks,
    },
    {
      id: 'call_to_action',
      label: 'Call to action',
      score: ctaScore,
      summary:
        hasForm || hasBookingLink
          ? 'Visitors have a clear online route to enquire or book.'
          : 'No enquiry form or booking link found on the homepage, so visitors who prefer not to call have no quick way to reach you.',
      checks: ctaChecks,
    },
    {
      id: 'security',
      label: 'Security',
      score: secScore,
      summary:
        secScore >= 9
          ? 'HTTPS and key browser security headers are in place.'
          : !hasFrameProtection
            ? 'Other sites could display your pages inside a frame (missing frame protection) and basic browser protection headers are missing.'
            : 'Some browser security headers (such as X-Content-Type-Options or HSTS) are missing.',
      checks: secChecks,
    },
    {
      id: 'ai_readiness',
      label: 'AI readiness',
      score: aiScore,
      summary:
        aiScore >= 8
          ? 'Well structured for AI search tools and after-hours visitor questions.'
          : 'AI tools like ChatGPT, Claude and Perplexity have limited structured Q&A or business context to quote, and no 24/7 AI assistant was found on the homepage.',
      checks: aiChecks,
    },
  ];

  const overallScore =
    Math.round((categories.reduce((acc, c) => acc + c.score, 0) / categories.length) * 10) / 10;

  // Build top 3 plain-English fixes from the lowest-scoring gaps
  const candidateFixes: Array<{ priority: number; text: string }> = [];
  if (!hasFaqSection || !hasFaqSchema || !hasAiAssistant) {
    candidateFixes.push({
      priority: aiScore,
      text: 'Add a plain-English FAQ section (with FAQPage schema), an llms.txt summary, and a 24/7 homepage assistant so AI search tools can quote your services and after-hours visitors get instant answers.',
    });
  }
  if (!hasForm && !hasBookingLink) {
    candidateFixes.push({
      priority: ctaScore,
      text: 'Add a short enquiry form or direct booking link to the homepage so visitors who will not phone can reach you in seconds.',
    });
  }
  if (!hasReviewsOnHome) {
    candidateFixes.push({
      priority: trustScore,
      text: googleRating
        ? `Feature three short customer reviews (or your ${googleRating}/5 Google rating from ${googleReviewCount ?? 'your'} reviews) directly on the homepage.`
        : 'Add three short, real customer reviews (or your verified Google rating) to the homepage.',
    });
  }
  if (!hasFrameProtection || !xcto) {
    candidateFixes.push({
      priority: secScore,
      text: 'Add standard browser security headers (X-Frame-Options, Content-Security-Policy frame-ancestors, and X-Content-Type-Options: nosniff).',
    });
  }
  if (!usesLazyOrModern || responseTimeMs >= 1500) {
    candidateFixes.push({
      priority: speedScore,
      text: 'Compress homepage photos to WebP and lazy-load below-the-fold images so pages feel instant on mobile connections.',
    });
  }
  if (!hasSitemap || !hasCanonical || !hasMetaDesc) {
    candidateFixes.push({
      priority: seoScore,
      text: 'Add missing search basics (XML sitemap, canonical tags and clear page descriptions) so Google indexes every key service page accurately.',
    });
  }

  candidateFixes.sort((a, b) => a.priority - b.priority);
  const topFixes = candidateFixes.slice(0, 3).map((f) => f.text);
  if (topFixes.length === 0) {
    topFixes.push(
      'Keep your homepage FAQ, pricing and portfolio updated regularly so both visitors and AI search tools see current facts.'
    );
  }

  const publicSlug = makePublicSlug(domain);
  const reportUrl = `${siteUrl}/audit/${publicSlug}`;
  const bookingUrl = `${siteUrl}/book?audit=${publicSlug}`;
  const trackedBookingUrl = `${siteUrl}/api/track/click/${encodeURIComponent(publicSlug)}?target=book`;
  const trackedReportUrl = `${siteUrl}/api/track/click/${encodeURIComponent(publicSlug)}?target=report`;
  const trackedPricingUrl = `${siteUrl}/api/track/click/${encodeURIComponent(publicSlug)}?target=pricing`;
  const openPixelUrl = `${siteUrl}/api/track/open/${encodeURIComponent(publicSlug)}`;
  const unsubscribeUrl = `${siteUrl}/api/leads/unsubscribe?id=${encodeURIComponent(leadId)}`;

  const strongest = [...categories].sort((a, b) => b.score - a.score).slice(0, 2);
  const weakest = [...categories].sort((a, b) => a.score - b.score)[0];

  const emailSubject = `Website Scorecard for ${domain} (${overallScore}/10)`;

  const rowsHtml = categories
    .map(
      (cat) => `
      <tr>
        <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-weight: 600; color: #0f172a; width: 34%; vertical-align: top;">${escapeHtml(cat.label)}</td>
        <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-weight: 700; color: ${cat.score >= 8 ? '#15803d' : cat.score >= 6 ? '#b45309' : '#b91c1c'}; width: 16%; vertical-align: top; white-space: nowrap;">${cat.score} / 10</td>
        <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; color: #334155; font-size: 13px; line-height: 1.5;">${escapeHtml(cat.summary)}</td>
      </tr>`
    )
    .join('');

  const fixesHtml = topFixes
    .map((fix) => `<li style="margin-bottom: 8px; color: #1e293b;">${escapeHtml(fix)}</li>`)
    .join('');

  const emailHtml = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 640px; margin: 0 auto; color: #1e293b; line-height: 1.6;">
      <div style="background: #0e1b36; color: #ffffff; padding: 24px 28px; border-radius: 12px 12px 0 0;">
        <p style="margin: 0 0 6px; font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; color: #fcd34d; font-weight: 700;">ENTREHUB SERVICES LTD</p>
        <h1 style="margin: 0; font-size: 22px; line-height: 1.3;">Website Scorecard for ${escapeHtml(domain)}</h1>
      </div>

      <div style="border: 1px solid #e2e8f0; border-top: none; padding: 24px 28px; border-radius: 0 0 12px 12px; background: #ffffff;">
        <p style="margin-top: 0;">Hello ${escapeHtml(businessName)} team,</p>
        <p>We ran a quick technical and AI-readiness check on <strong>${escapeHtml(domain)}</strong> to see how easily new customers and AI search tools can find, trust and contact your business.</p>

        <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 10px; padding: 16px 20px; margin: 20px 0;">
          <p style="margin: 0; font-size: 12px; text-transform: uppercase; letter-spacing: 0.1em; color: #475569; font-weight: 700;">Overall score</p>
          <p style="margin: 4px 0 6px; font-size: 28px; font-weight: 800; color: #0e1b36;">${overallScore} / 10</p>
          <p style="margin: 0; font-size: 13px; color: #334155;">
            <strong>Strongest:</strong> ${escapeHtml(strongest.map((s) => s.label.toLowerCase()).join(' and '))}.
            <strong>Needs the most work:</strong> ${escapeHtml(weakest.label.toLowerCase())} (${weakest.score}/10).
          </p>
        </div>

        <table style="width: 100%; border-collapse: collapse; margin: 18px 0; font-size: 14px;">
          <tbody>${rowsHtml}</tbody>
        </table>

        <h2 style="font-size: 16px; color: #0e1b36; margin: 22px 0 10px;">The top fixes that matter most</h2>
        <ol style="padding-left: 20px; margin: 0 0 22px; font-size: 14px;">${fixesHtml}</ol>

        <p style="font-size: 14px; color: #334155;">You can view the full interactive scorecard online or book a free 20-minute review call with our team to walk through what is worth fixing first.</p>

        <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 10px; padding: 14px 18px; margin: 18px 0; font-size: 13px; color: #1e293b;">
          <p style="margin: 0 0 6px; font-weight: 700; color: #0e1b36;">How ENTREHUB SERVICES LTD can help you grow</p>
          <ul style="margin: 0; padding-left: 18px; line-height: 1.6;">
            <li><strong>Website, SEO &amp; AI Readiness:</strong> Fast, modern websites, structured Q&amp;A and 24/7 AI assistants so customers and AI search tools find you first.</li>
            <li><strong>Social Media Management (from $172/month):</strong> Consistent posts, custom graphics, short-form reels and working-hours engagement across Instagram, Facebook and LinkedIn.</li>
            <li><strong>Digital Marketing &amp; Paid Ads (setup from $147):</strong> Targeted Meta and Google Ads plus enquiry systems that turn local and international interest into booked calls.</li>
          </ul>
        </div>

        <div style="margin: 22px 0;">
          <a href="${trackedBookingUrl}" style="background: #0e1b36; color: #ffffff; padding: 12px 22px; text-decoration: none; border-radius: 8px; font-weight: 700; display: inline-block; margin-right: 10px; margin-bottom: 8px;">Book a free 20-minute call</a>
          <a href="${trackedReportUrl}" style="background: #f1f5f9; color: #0e1b36; padding: 12px 20px; text-decoration: none; border-radius: 8px; font-weight: 600; display: inline-block; border: 1px solid #cbd5e1;">View full scorecard</a>
        </div>

        <p style="font-size: 13px; color: #475569;">Our starting prices are published at <a href="${trackedPricingUrl}" style="color: #1d4ed8;">${siteUrl}/pricing</a>. Reply directly to this email if you have any question.</p>

        <p style="margin-bottom: 0; font-size: 14px;">Warm regards,<br><strong>Gabriel Adinga &amp; Team</strong><br>${siteName}<br>${companyEmail} · ${companyPhoneDisplay}</p>

        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 22px 0 12px;" />
        <p style="font-size: 11px; color: #64748b; margin: 0;">
          You received this one-time website audit from ${siteName} (${siteUrl}). Prefer not to hear from us? <a href="${unsubscribeUrl}" style="color: #64748b;">Unsubscribe here</a>.
        </p>
        <img src="${openPixelUrl}" alt="" width="1" height="1" style="display:block;width:1px;height:1px;border:0;opacity:0;" />
      </div>
    </div>
  `;

  const emailText = [
    `Website Scorecard for ${domain}`,
    '',
    `Hello ${businessName} team,`,
    '',
    `We ran a quick technical and AI-readiness check on ${domain}.`,
    `Overall score: ${overallScore} / 10`,
    `Strongest: ${strongest.map((s) => s.label).join(' and ')}. Needs the most work: ${weakest.label} (${weakest.score}/10).`,
    '',
    ...categories.map((c) => `- ${c.label}: ${c.score}/10 — ${c.summary}`),
    '',
    'Top fixes that matter most:',
    ...topFixes.map((f, i) => `${i + 1}. ${f}`),
    '',
    'How ENTREHUB SERVICES LTD can help:',
    '- Website, SEO & AI Readiness upgrades',
    '- Social Media Management (from $172/month: posts, graphics, reels and engagement)',
    '- Digital Marketing & Paid Ads (Meta/Google Ads setup from $147)',
    '',
    `View full hosted scorecard: ${reportUrl}`,
    `Book a free 20-minute review call: ${bookingUrl}`,
    `Published starting prices: ${siteUrl}/pricing`,
    '',
    `Warm regards,`,
    `Gabriel Adinga & Team — ${siteName}`,
    `${companyEmail} | ${companyPhoneDisplay}`,
    '',
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join('\n');

  return {
    publicSlug,
    auditedUrl: finalUrl,
    overallScore,
    categories,
    topFixes,
    extractedEmails,
    emailSubject,
    emailHtml,
    emailText,
  };
}
