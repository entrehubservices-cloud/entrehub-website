import Link from 'next/link';
import { ChevronDown, ArrowRight } from 'lucide-react';
import SectionHeader from './section-header';
import { homeFaqItems } from '@/lib/home-faq';

export default function HomeFaqSection() {
  return (
    <section id="faq" aria-labelledby="faq-heading" className="bg-white py-14 lg:py-16">
      <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-10">
        <SectionHeader
          id="faq-heading"
          eyebrow="Questions & answers"
          title={
            <>
              Clear answers on <span className="text-navy">prices, areas and process</span>
            </>
          }
          description="Straightforward facts about how ENTREHUB SERVICES LTD works, our published starting prices, working hours and global delivery."
        />

        <div className="grid gap-4 lg:grid-cols-2">
          {homeFaqItems.map((item) => (
            <details
              key={item.question}
              className="group rounded-2xl border border-slate-200 bg-slate-50/70 p-5 transition-colors open:border-blue-200 open:bg-white open:shadow-sm"
            >
              <summary className="flex cursor-pointer list-none items-start justify-between gap-4 text-left text-base font-semibold leading-6 text-slate-900 marker:content-none">
                <span>
                  <span className="mb-1 block text-[11px] font-bold uppercase tracking-[0.14em] text-navy/80">
                    {item.category}
                  </span>
                  {item.question}
                </span>
                <ChevronDown
                  className="mt-1 h-5 w-5 shrink-0 text-slate-500 transition-transform duration-200 group-open:rotate-180 group-open:text-navy"
                  aria-hidden="true"
                />
              </summary>
              <p className="mt-3 border-t border-slate-200/80 pt-3 text-sm leading-6 text-slate-600">
                {item.answer}
              </p>
            </details>
          ))}
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-blue-100 bg-blue-50/60 px-6 py-5">
          <div>
            <p className="text-sm font-semibold text-slate-900">
              Need a detailed breakdown for your organisation?
            </p>
            <p className="mt-0.5 text-sm text-slate-600">
              Review our full public rate card or send a quick brief below.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/pricing"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-navy/20 bg-white px-4 text-sm font-semibold text-navy transition hover:bg-blue-50"
            >
              View full pricing
            </Link>
            <a
              href="#contact"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-navy px-4 text-sm font-semibold text-white transition hover:bg-navy-hover"
            >
              Send an enquiry
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
