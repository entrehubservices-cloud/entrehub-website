'use client';

import { useState } from 'react';
import { ArrowRight, CheckCircle2, FileText, Send } from 'lucide-react';
import Link from 'next/link';
import { submitContactForm } from '@/lib/api/client';
import { contactInquiryTypes } from '@/lib/validations/contact';

export default function CTASection() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    inquiryType: '',
    message: '',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    if (submitStatus === 'error') {
      setSubmitStatus('idle');
      setErrorMessage('');
    }
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setSubmitStatus('idle');
    setErrorMessage('');

    try {
      await submitContactForm({
        name: formData.name,
        email: formData.email,
        inquiryType: formData.inquiryType || undefined,
        message: formData.message,
      });
      setSubmitStatus('success');
      setFormData({ name: '', email: '', inquiryType: '', message: '' });
    } catch (error: unknown) {
      setSubmitStatus('error');
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Failed to send enquiry. Please try again or email info@entrehubng.com.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section id="contact" aria-labelledby="cta-heading" className="bg-white py-12 lg:py-16">
      <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-10">
        <div className="on-dark relative overflow-hidden rounded-3xl bg-navy-deep px-6 py-10 shadow-xl sm:px-10 sm:py-12 lg:px-12 lg:py-14">
          <div className="pointer-events-none absolute -right-10 -top-16 h-52 w-52 rounded-full border border-white/10" aria-hidden="true" />
          <div className="pointer-events-none absolute -right-3 -top-9 h-36 w-36 rounded-full border border-orange-400/20" aria-hidden="true" />

          <div className="relative grid items-start gap-10 lg:grid-cols-[1fr_1.05fr] lg:gap-12">
            <div className="text-left">
              <p className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-orange-300">
                Partner with ENTREHUB SERVICES LTD
              </p>
              <h2 id="cta-heading" className="mb-4 max-w-xl text-3xl font-bold leading-tight tracking-tight text-white sm:text-4xl">
                Ready to advance your <span className="text-orange-400">digital &amp; ICT initiatives?</span>
              </h2>
              <p className="mb-6 max-w-xl text-base leading-7 text-slate-300">
                Send a short brief right here for an upcoming website, custom software or AI build, technical SEO work, or institutional procurement request. We reply during working hours (Mon–Fri, 9am–5pm WAT).
              </p>

              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <Link
                  href="/contact?inquiry=Corporate+Profile+%26+Capability+Statement"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/35 px-5 text-sm font-semibold text-white transition hover:border-white hover:bg-white/10"
                >
                  <FileText className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  Request Corporate Profile
                </Link>
                <Link
                  href="/pricing"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/25 px-5 text-sm font-semibold text-slate-200 transition hover:border-white hover:bg-white/10"
                >
                  View Pricing
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <form
              onSubmit={handleSubmit}
              aria-label="Homepage quick enquiry form"
              className="rounded-2xl border border-white/15 bg-white p-5 text-slate-900 shadow-lg sm:p-6 space-y-4"
            >
              <div>
                <h3 className="text-lg font-bold text-slate-900">Send a quick enquiry</h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  No phone call required. Tell us what you need and how to reach you.
                </p>
              </div>

              <div role="status" aria-live="polite">
                {submitStatus === 'success' && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-green-200 bg-green-50 p-3.5 text-sm text-green-900">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-700" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">Enquiry received</p>
                      <p className="text-xs text-green-800">
                        Thank you. Our team will respond during working hours.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div role="alert">
                {submitStatus === 'error' && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
                    {errorMessage}
                  </div>
                )}
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="home-enquiry-name" className="mb-1 block text-xs font-semibold text-slate-800">
                    Your name <span className="text-red-700" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="home-enquiry-name"
                    name="name"
                    type="text"
                    required
                    autoComplete="name"
                    disabled={isSubmitting}
                    value={formData.name}
                    onChange={handleChange}
                    placeholder="Full name"
                    className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 placeholder:text-slate-500 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy"
                  />
                </div>
                <div>
                  <label htmlFor="home-enquiry-email" className="mb-1 block text-xs font-semibold text-slate-800">
                    Email address <span className="text-red-700" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="home-enquiry-email"
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    disabled={isSubmitting}
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="you@organisation.com"
                    className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 placeholder:text-slate-500 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="home-enquiry-type" className="mb-1 block text-xs font-semibold text-slate-800">
                  Service or enquiry type (optional)
                </label>
                <select
                  id="home-enquiry-type"
                  name="inquiryType"
                  disabled={isSubmitting}
                  value={formData.inquiryType}
                  onChange={handleChange}
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy"
                >
                  <option value="">Select a topic…</option>
                  {contactInquiryTypes.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="home-enquiry-message" className="mb-1 block text-xs font-semibold text-slate-800">
                  Project brief or question <span className="text-red-700" aria-hidden="true">*</span>
                </label>
                <textarea
                  id="home-enquiry-message"
                  name="message"
                  required
                  rows={3}
                  disabled={isSubmitting}
                  value={formData.message}
                  onChange={handleChange}
                  placeholder="Briefly describe what you need, your timeline, or any existing website URL..."
                  className="w-full resize-y rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy"
                />
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[11px] leading-4 text-slate-600">
                  Handled under our{' '}
                  <Link href="/privacy" className="font-semibold text-navy underline">
                    Privacy Policy
                  </Link>
                  .
                </p>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-navy px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-navy-hover disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  {isSubmitting ? 'Sending...' : 'Send enquiry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
