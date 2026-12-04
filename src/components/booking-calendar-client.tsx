'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Calendar, CheckCircle2, Clock, ExternalLink, Globe, Video } from 'lucide-react';

interface BookingCalendarClientProps {
  auditSlug?: string;
  initialCompany?: string;
  initialWebsite?: string;
  initialEmail?: string;
}

interface ConfirmedBooking {
  id: string;
  scheduledAt: string;
  timezone: string;
  meetingLink: string | null;
  googleCalendarHtmlLink: string | null;
  emailDeliveryStatus: string;
}

export default function BookingCalendarClient({
  auditSlug,
  initialCompany = '',
  initialWebsite = '',
  initialEmail = '',
}: BookingCalendarClientProps) {
  const [slots, setSlots] = useState<string[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [selectedDateKey, setSelectedDateKey] = useState<string>('');
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [visitorTz, setVisitorTz] = useState<string>('Africa/Lagos');

  const [formData, setFormData] = useState({
    name: '',
    email: initialEmail,
    phone: '',
    company: initialCompany,
    websiteUrl: initialWebsite,
    notes: '',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState<ConfirmedBooking | null>(null);

  useEffect(() => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz) setVisitorTz(tz);
    } catch {
      // keep fallback
    }

    fetch('/api/bookings')
      .then((res) => res.json())
      .then((data: { availableSlots?: string[] }) => {
        const list = data.availableSlots || [];
        setSlots(list);
        if (list.length > 0) {
          const firstDay = list[0].slice(0, 10);
          setSelectedDateKey(firstDay);
        }
      })
      .catch(() => setError('Could not load available times. Please refresh.'))
      .finally(() => setLoadingSlots(false));
  }, []);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const iso of slots) {
      const key = iso.slice(0, 10);
      const arr = map.get(key) || [];
      arr.push(iso);
      map.set(key, arr);
    }
    return Array.from(map.entries());
  }, [slots]);

  const timesForSelectedDay = useMemo(() => {
    const found = groupedByDate.find(([k]) => k === selectedDateKey);
    return found ? found[1] : [];
  }, [groupedByDate, selectedDateKey]);

  const formatDayLabel = (dateKey: string) => {
    const d = new Date(`${dateKey}T12:00:00Z`);
    return new Intl.DateTimeFormat('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: visitorTz,
    }).format(d);
  };

  const formatTimeLabel = (iso: string) => {
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: visitorTz,
    }).format(new Date(iso));
  };

  const formatFullLabel = (iso: string) => {
    return new Intl.DateTimeFormat('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: visitorTz,
      timeZoneName: 'short',
    }).format(new Date(iso));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlot) {
      setError('Please pick a date and time slot first.');
      return;
    }

    setIsSubmitting(true);
    setError('');

    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          scheduledAt: selectedSlot,
          timezone: visitorTz,
          auditSlug,
        }),
      });
      const data = (await res.json()) as { booking?: ConfirmedBooking; error?: string };
      if (!res.ok || !data.booking) {
        throw new Error(data.error || 'Could not confirm your booking.');
      }
      setConfirmed(data.booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Booking failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (confirmed) {
    return (
      <div className="rounded-3xl border border-emerald-200 bg-white p-7 shadow-sm sm:p-10">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-1 h-7 w-7 shrink-0 text-emerald-600" aria-hidden="true" />
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Your meeting is confirmed</h2>
            <p className="mt-1 text-sm text-slate-600">
              We have reserved your 30-minute review call with ENTREHUB SERVICES LTD.
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm">
          <p className="flex items-center gap-2 font-semibold text-slate-900">
            <Calendar className="h-4 w-4 text-navy" aria-hidden="true" />
            {formatFullLabel(confirmed.scheduledAt)}
          </p>
          {confirmed.meetingLink ? (
            <p className="flex flex-wrap items-center gap-2 text-slate-700">
              <Video className="h-4 w-4 text-navy" aria-hidden="true" />
              <span>Google Meet link:</span>
              <a
                href={confirmed.meetingLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-navy underline"
              >
                {confirmed.meetingLink}
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </p>
          ) : (
            <p className="text-slate-600">
              Our team will email your video meeting link directly to <strong>{formData.email}</strong>.
            </p>
          )}
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          {confirmed.meetingLink ? (
            <a
              href={confirmed.meetingLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-navy px-5 text-sm font-semibold text-white transition hover:bg-navy-hover"
            >
              <Video className="h-4 w-4" aria-hidden="true" />
              Open Google Meet link
            </a>
          ) : null}
          {confirmed.googleCalendarHtmlLink ? (
            <a
              href={confirmed.googleCalendarHtmlLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 px-5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
            >
              View in Google Calendar
            </a>
          ) : null}
          {auditSlug ? (
            <Link
              href={`/audit/${encodeURIComponent(auditSlug)}`}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 px-5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
            >
              Back to scorecard
            </Link>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1.05fr_1fr]">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-900">1. Choose a date &amp; time</h2>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-navy">
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            {visitorTz}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-600">
          30-minute video call · Monday to Friday (09:00–17:00 WAT, shown in your local time).
        </p>

        {loadingSlots ? (
          <div className="mt-6 h-48 animate-pulse rounded-2xl bg-slate-100" />
        ) : groupedByDate.length === 0 ? (
          <p className="mt-6 text-sm text-slate-600">
            No open slots right now. Please email info@entrehubng.com to arrange a time.
          </p>
        ) : (
          <>
            <div className="mt-5 flex flex-wrap gap-2">
              {groupedByDate.slice(0, 10).map(([dateKey]) => {
                const active = dateKey === selectedDateKey;
                return (
                  <button
                    key={dateKey}
                    type="button"
                    onClick={() => {
                      setSelectedDateKey(dateKey);
                      setSelectedSlot('');
                    }}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      active
                        ? 'border-navy bg-navy text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-navy/40'
                    }`}
                  >
                    {formatDayLabel(dateKey)}
                  </button>
                );
              })}
            </div>

            <div className="mt-5">
              <p className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Available times
              </p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {timesForSelectedDay.map((iso) => {
                  const active = iso === selectedSlot;
                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => setSelectedSlot(iso)}
                      className={`min-h-10 rounded-xl border text-xs font-semibold transition ${
                        active
                          ? 'border-navy bg-navy text-white shadow-sm'
                          : 'border-slate-200 bg-white text-slate-800 hover:border-navy hover:bg-blue-50'
                      }`}
                    >
                      {formatTimeLabel(iso)}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </section>

      <form
        onSubmit={handleSubmit}
        className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 space-y-4"
      >
        <h2 className="text-lg font-bold text-slate-900">2. Your details</h2>

        {selectedSlot ? (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-semibold text-navy">
            Selected: {formatFullLabel(selectedSlot)}
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
            Select a date and time on the left to continue.
          </div>
        )}

        {error ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
            {error}
          </div>
        ) : null}

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label htmlFor="book-name" className="mb-1 block text-xs font-semibold text-slate-800">
              Full name <span className="text-red-700">*</span>
            </label>
            <input
              id="book-name"
              type="text"
              required
              value={formData.name}
              onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))}
              placeholder="Your name"
              className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy"
            />
          </div>
          <div>
            <label htmlFor="book-email" className="mb-1 block text-xs font-semibold text-slate-800">
              Work email <span className="text-red-700">*</span>
            </label>
            <input
              id="book-email"
              type="email"
              required
              value={formData.email}
              onChange={(e) => setFormData((p) => ({ ...p, email: e.target.value }))}
              placeholder="you@company.com"
              className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy"
            />
          </div>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label htmlFor="book-company" className="mb-1 block text-xs font-semibold text-slate-800">
              Business / Organisation
            </label>
            <input
              id="book-company"
              type="text"
              value={formData.company}
              onChange={(e) => setFormData((p) => ({ ...p, company: e.target.value }))}
              placeholder="Company name"
              className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy"
            />
          </div>
          <div>
            <label htmlFor="book-website" className="mb-1 block text-xs font-semibold text-slate-800">
              Website URL
            </label>
            <input
              id="book-website"
              type="text"
              value={formData.websiteUrl}
              onChange={(e) => setFormData((p) => ({ ...p, websiteUrl: e.target.value }))}
              placeholder="https://yourwebsite.com"
              className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy"
            />
          </div>
        </div>

        <div>
          <label htmlFor="book-notes" className="mb-1 block text-xs font-semibold text-slate-800">
            What would you like to cover? (optional)
          </label>
          <textarea
            id="book-notes"
            rows={3}
            value={formData.notes}
            onChange={(e) => setFormData((p) => ({ ...p, notes: e.target.value }))}
            placeholder="AI readiness, website redesign, SEO, or custom software..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy"
          />
        </div>

        <button
          type="submit"
          disabled={isSubmitting || !selectedSlot}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-navy px-5 text-sm font-semibold text-white transition hover:bg-navy-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Calendar className="h-4 w-4" aria-hidden="true" />
          {isSubmitting ? 'Confirming meeting...' : 'Confirm 30-minute call'}
        </button>
      </form>
    </div>
  );
}
