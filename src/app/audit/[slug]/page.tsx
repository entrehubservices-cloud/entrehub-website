import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';
import { prisma } from '@/lib/prisma';
import Navigation from '@/components/navigation';
import Footer from '@/components/footer';
import type { AuditCategoryScore } from '@/lib/website-auditor';
import { triggerHotLeadMoveIfEligible } from '@/lib/prospect-actions';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Website Scorecard',
  description: 'Personalised website and AI readiness scorecard prepared by ENTREHUB SERVICES LTD.',
  robots: { index: false, follow: false },
};

function scoreBadgeClass(score: number): string {
  if (score >= 8) return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (score >= 6) return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-red-50 text-red-800 border-red-200';
}

function scoreBarClass(score: number): string {
  if (score >= 8) return 'bg-emerald-600';
  if (score >= 6) return 'bg-amber-500';
  return 'bg-red-600';
}

export default async function HostedAuditPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const audit = await prisma.websiteAudit.findUnique({
    where: { publicSlug: slug },
    include: { lead: true },
  });

  if (!audit) {
    notFound();
  }

  // Record view and trigger hot-lead action non-blockingly
  prisma.websiteAudit
    .update({
      where: { id: audit.id },
      data: {
        viewCount: { increment: 1 },
        viewedAt: new Date(),
      },
    })
    .then(async () => {
      if (audit.emailSentAt) {
        await prisma.leadEmailEvent
          .create({
            data: {
              auditId: audit.id,
              eventType: 'REPORT_VIEWED',
              meta: 'hosted_scorecard',
            },
          })
          .catch(() => {});
        await triggerHotLeadMoveIfEligible(audit.id, 'Viewed hosted scorecard');
      }
    })
    .catch(() => {});

  const categories = (audit.scoresJson as unknown as AuditCategoryScore[]) || [];
  const topFixes = (audit.topFixesJson as unknown as string[]) || [];
  const sortedByScore = [...categories].sort((a, b) => a.score - b.score);
  const weakest = sortedByScore[0];
  const strongest = sortedByScore[sortedByScore.length - 1];

  return (
    <>
      <Navigation />
      <main id="main-content" className="min-h-screen bg-slate-50 pt-24 pb-16">
        <div className="mx-auto max-w-5xl px-5 sm:px-8">
          <div className="overflow-hidden rounded-3xl bg-[#0e1b36] p-7 text-white shadow-xl sm:p-10">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
              <div>
                <p className="mb-2 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-amber-300">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  ENTREHUB Website &amp; AI Readiness Scorecard
                </p>
                <h1 className="text-2xl font-extrabold tracking-tight sm:text-4xl">
                  {audit.lead.businessName}
                </h1>
                <p className="mt-2 flex flex-wrap items-center gap-3 text-sm text-blue-100/80">
                  <a
                    href={audit.auditedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 underline underline-offset-4 hover:text-white"
                  >
                    {audit.lead.domain}
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                  <span>·</span>
                  <span>
                    Checked {new Date(audit.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </span>
                </p>
              </div>

              <div className="rounded-2xl border border-white/15 bg-white/10 px-6 py-4 text-center">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-blue-100">
                  Overall Score
                </p>
                <p className="mt-1 text-4xl font-extrabold text-amber-300">
                  {audit.overallScore}
                  <span className="text-lg font-semibold text-white/70"> / 10</span>
                </p>
              </div>
            </div>

            {strongest && weakest ? (
              <p className="mt-6 border-t border-white/10 pt-5 text-sm leading-6 text-blue-100/90">
                <strong className="text-white">Strongest area:</strong> {strongest.label} ({strongest.score}/10).{' '}
                <strong className="text-white">Needs the most work:</strong> {weakest.label} ({weakest.score}/10).
              </p>
            ) : null}

            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href={`/book?audit=${encodeURIComponent(audit.publicSlug)}`}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-300 px-5 text-sm font-bold text-[#0e1b36] transition hover:bg-amber-200"
              >
                <Calendar className="h-4 w-4" aria-hidden="true" />
                Book a free 20-minute review call
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/pricing"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/25 px-5 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                View our published pricing
              </Link>
            </div>
          </div>

          {topFixes.length > 0 ? (
            <section className="mt-8 rounded-3xl border border-blue-200 bg-white p-6 shadow-sm sm:p-8">
              <h2 className="text-xl font-bold text-slate-900">The top fixes that matter most</h2>
              <p className="mt-1 text-sm text-slate-600">
                Practical improvements ranked by impact on visitor enquiries, security and AI search visibility.
              </p>
              <ol className="mt-5 space-y-3">
                {topFixes.map((fix, i) => (
                  <li
                    key={fix}
                    className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-sm leading-6 text-slate-800"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy text-xs font-bold text-white">
                      {i + 1}
                    </span>
                    <span>{fix}</span>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          <section className="mt-8">
            <h2 className="mb-4 text-xl font-bold text-slate-900">Category breakdown</h2>
            <div className="grid gap-5 md:grid-cols-2">
              {categories.map((cat) => (
                <article
                  key={cat.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-base font-bold text-slate-900">{cat.label}</h3>
                    <span
                      className={`rounded-full border px-3 py-0.5 text-xs font-bold ${scoreBadgeClass(cat.score)}`}
                    >
                      {cat.score} / 10
                    </span>
                  </div>
                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${scoreBarClass(cat.score)}`}
                      style={{ width: `${Math.min(100, Math.max(5, cat.score * 10))}%` }}
                    />
                  </div>
                  <p className="mt-3 text-sm leading-6 text-slate-600">{cat.summary}</p>
                  <ul className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                    {cat.checks.map((check) => (
                      <li key={check.label} className="flex items-start gap-2 text-xs text-slate-700">
                        {check.passed ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                        ) : (
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                        )}
                        <div>
                          <span className="font-semibold text-slate-900">{check.label}:</span>{' '}
                          <span className="text-slate-600">{check.detail}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </section>

          <section className="mt-10 rounded-3xl border border-blue-200 bg-blue-50/60 p-6 sm:p-8">
            <h2 className="text-xl font-bold text-slate-900">
              How ENTREHUB SERVICES LTD can help you grow
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Alongside fixing the website and AI readiness gaps above, our team supports ongoing visibility and customer acquisition.
            </p>
            <div className="mt-5 grid gap-4 md:grid-cols-3">
              <div className="rounded-2xl border border-blue-100 bg-white p-4">
                <h3 className="text-sm font-bold text-navy">Website &amp; AI Readiness</h3>
                <p className="mt-1.5 text-xs leading-5 text-slate-600">
                  Fast mobile pages, security headers, structured FAQs, llms.txt and 24/7 assistants so customers and AI search tools find you first.
                </p>
              </div>
              <div className="rounded-2xl border border-blue-100 bg-white p-4">
                <h3 className="text-sm font-bold text-navy">Social Media Management</h3>
                <p className="mt-1.5 text-xs leading-5 text-slate-600">
                  From $172/month: consistent branded posts, graphics, short-form reels and working-hours engagement across Instagram, Facebook and LinkedIn.
                </p>
              </div>
              <div className="rounded-2xl border border-blue-100 bg-white p-4">
                <h3 className="text-sm font-bold text-navy">Digital Marketing &amp; Ads</h3>
                <p className="mt-1.5 text-xs leading-5 text-slate-600">
                  Meta and Google Ads setup (from $147), technical SEO and structured enquiry systems built to bring steady local or global leads.
                </p>
              </div>
            </div>
          </section>

          <section className="mt-8 rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-sm sm:p-10">
            <h2 className="text-2xl font-bold text-slate-900">
              Want us to walk through this scorecard together?
            </h2>
            <p className="mx-auto mt-2 max-w-2xl text-sm leading-6 text-slate-600">
              Book a free 20-minute review call with ENTREHUB SERVICES LTD. We will show you which fixes you can handle yourself and share a clear fixed-scope quote if you want our team to build them.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href={`/book?audit=${encodeURIComponent(audit.publicSlug)}`}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-navy px-6 text-sm font-semibold text-white transition hover:bg-navy-hover"
              >
                <Calendar className="h-4 w-4" aria-hidden="true" />
                Choose a meeting time
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
