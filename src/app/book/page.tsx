import type { Metadata } from 'next';
import Navigation from '@/components/navigation';
import Footer from '@/components/footer';
import BookingCalendarClient from '@/components/booking-calendar-client';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Book a Website & Strategy Review Call',
  description:
    'Book a free 30-minute website, AI readiness, or digital systems review call with ENTREHUB SERVICES LTD and receive an instant calendar invite and meeting link.',
  alternates: { canonical: '/book' },
};

export default async function BookMeetingPage({
  searchParams,
}: {
  searchParams: Promise<{ audit?: string }>;
}) {
  const { audit: auditSlug } = await searchParams;

  let initialCompany = '';
  let initialWebsite = '';
  let initialEmail = '';

  if (auditSlug?.trim()) {
    const audit = await prisma.websiteAudit.findUnique({
      where: { publicSlug: auditSlug.trim() },
      include: { lead: true },
    });
    if (audit) {
      initialCompany = audit.lead.businessName;
      initialWebsite = audit.lead.websiteUrl;
      initialEmail = audit.lead.email || '';
    }
  }

  return (
    <>
      <Navigation />
      <main id="main-content" className="min-h-screen bg-slate-50 pt-24 pb-16">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="mb-8 max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-navy">
              ENTREHUB SERVICES LTD
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              Book a free website &amp; strategy review call
            </h1>
            <p className="mt-3 text-base leading-7 text-slate-600">
              Pick a convenient 30-minute slot in your local time zone. You will receive a calendar invite and Google Meet link straight away.
            </p>
          </div>

          <BookingCalendarClient
            auditSlug={auditSlug?.trim()}
            initialCompany={initialCompany}
            initialWebsite={initialWebsite}
            initialEmail={initialEmail}
          />
        </div>
      </main>
      <Footer />
    </>
  );
}
