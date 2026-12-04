'use client';

import { useState, useRef, useEffect } from 'react';
import { Bot, Send, Sparkles, X, ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { pricingCategories } from '@/lib/pricing';
import { homeFaqItems } from '@/lib/home-faq';
import {
  companyEmail,
  companyOperatingAddress,
  companyPhoneDisplay,
  companyRcNumber,
  siteName,
} from '@/lib/seo';

interface ChatMessage {
  id: string;
  role: 'assistant' | 'user';
  text: string;
  link?: { href: string; label: string };
}

const quickPrompts = [
  'What are your website prices?',
  'What are your working hours?',
  'Do you work outside Nigeria?',
  'How do I request a quote?',
];

function buildGroundedAnswer(query: string): { text: string; link?: { href: string; label: string } } {
  const q = query.toLowerCase().trim();

  if (/(price|pricing|cost|how much|budget|fee|rate|package|plan)/.test(q)) {
    if (/(social|instagram|linkedin|facebook|content|reel|graphic)/.test(q)) {
      return {
        text: 'Social Media Management starts at $172/month (Starter, 12 posts), $318.50/month (Growth, 16–20 posts) and $588/month (Premium, 20–25 posts, ad spend separate). Standalone graphic design starts at $13/post and short-form reel editing is $39.',
        link: { href: '/pricing', label: 'View full pricing' },
      };
    }
    if (/(brand|logo|identity)/.test(q)) {
      return {
        text: 'Logo Design is $123, the Complete Brand Identity Package is $417, and a Brand Strategy Session is $196.',
        link: { href: '/pricing', label: 'View full pricing' },
      };
    }
    if (/(web|site|ecommerce|store|shop|landing)/.test(q)) {
      return {
        text: 'Landing Pages start at $221, Business or NGO Websites range from $735 to $1,050, and E-commerce Websites range from $882 to $1,715. Custom software and enterprise ICT systems are scoped via a Statement of Work.',
        link: { href: '/pricing', label: 'View full pricing' },
      };
    }
    const categoryList = pricingCategories.map((c) => c.title).join(', ');
    return {
      text: `We publish starting prices for ${categoryList}. For example, Landing Pages start at $221, Business/NGO Websites are $735–$1,050, E-commerce Websites are $882–$1,715, and Social Media Management starts at $172/month.`,
      link: { href: '/pricing', label: 'Explore full rate card' },
    };
  }

  if (/(hour|open|time|when|reply|response|weekend|today|night|10 pm|available)/.test(q)) {
    return {
      text: `Our standard working hours are Monday to Friday, 9:00 AM to 5:00 PM West Africa Time (WAT). You can leave an enquiry at any hour using the homepage form or email ${companyEmail}, and our team will reply during business hours.`,
      link: { href: '#contact', label: 'Send an enquiry now' },
    };
  }

  if (/(where|location|address|nigeria|kaduna|global|international|remote|uk|us|abroad|area|country)/.test(q)) {
    return {
      text: `${siteName} is incorporated in Nigeria (CAC RC ${companyRcNumber}) with an operating office at ${companyOperatingAddress}. We work remotely with clients worldwide across time zones.`,
      link: { href: '/contact', label: 'Contact details' },
    };
  }

  if (/(portfolio|work|project|example|client|farmket|akea|life 101|wellness)/.test(q)) {
    return {
      text: 'Our published portfolio includes Farmket (agricultural e-commerce platform), Akea’s Heart Counseling Services, LIFE 101, Natural Wellness Center, and Herbal Health Seminar. You can inspect each project in the Selected Work section.',
      link: { href: '#work', label: 'View portfolio' },
    };
  }

  if (/(seo|google|ai search|chatgpt|ranking|visibility|ai system|software|ict)/.test(q)) {
    return {
      text: 'We deliver enterprise ICT consulting, custom software and AI systems, and technical SEO focused on crawlable pages, clear service and entity data, and practical content. We never guarantee specific rankings or AI citations.',
      link: { href: '/services/seo-services-small-businesses', label: 'Read our SEO guide' },
    };
  }

  if (/(own|domain|hosting|handover|control|maintenance)/.test(q)) {
    return {
      text: 'Domain ownership, hosting access, renewals, deployment and handover responsibilities are agreed in writing before development starts so your organisation retains clear control of its accounts.',
      link: { href: '/services/small-business-website-design', label: 'Website delivery scope' },
    };
  }

  if (/(profile|capability|procurement|tender|vendor|rc|tin|cac|legal|registered)/.test(q)) {
    return {
      text: `${siteName} is a registered Nigerian limited company (CAC RC ${companyRcNumber}). You can request our Corporate Profile & Capability Statement for vendor onboarding via our contact page.`,
      link: { href: '/contact?inquiry=Corporate+Profile+%26+Capability+Statement', label: 'Request Corporate Profile' },
    };
  }

  if (/(quote|start|book|contact|call|phone|whatsapp|email|talk|hire)/.test(q)) {
    return {
      text: `You can send your brief using the quick enquiry form on this page, email ${companyEmail}, or call ${companyPhoneDisplay} (Mon–Fri, 9am–5pm WAT). Share what you need, your timeline and any existing website URL so we can scope accurately.`,
      link: { href: '#contact', label: 'Jump to enquiry form' },
    };
  }

  // Fallback: score against FAQ items by keyword overlap
  const tokens = q.split(/[^a-z0-9]+/).filter((t) => t.length > 2);
  let bestItem = homeFaqItems[0];
  let bestScore = 0;
  for (const item of homeFaqItems) {
    const haystack = `${item.question} ${item.answer} ${item.category}`.toLowerCase();
    const score = tokens.reduce((acc, tok) => (haystack.includes(tok) ? acc + 1 : acc), 0);
    if (score > bestScore) {
      bestScore = score;
      bestItem = item;
    }
  }

  if (bestScore >= 2) {
    return {
      text: bestItem.answer,
      link: { href: '#contact', label: 'Ask our team directly' },
    };
  }

  return {
    text: `I can answer questions about ${siteName}'s services, published pricing, working hours (Mon–Fri, 9am–5pm WAT), remote global delivery, portfolio and handover process. For a tailored project quote, send your brief in the homepage enquiry form.`,
    link: { href: '#contact', label: 'Go to enquiry form' },
  };
}

export default function AIAssistantWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Hi, I am the Entrehub Assistant. Ask me anytime about our services, published pricing, working hours, or how to start a project.',
    },
  ]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  const askQuestion = (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    const reply = buildGroundedAnswer(trimmed);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: trimmed },
      { id: `a-${Date.now() + 1}`, role: 'assistant', text: reply.text, link: reply.link },
    ]);
    setInput('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    askQuestion(input);
  };

  return (
    <div className="fixed bottom-5 right-5 z-40">
      {isOpen ? (
        <div
          role="dialog"
          aria-label="Entrehub AI Assistant"
          className="flex h-[min(32rem,calc(100svh-6rem))] w-[min(23rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        >
          <div className="flex items-center justify-between bg-[#0e1b36] px-4 py-3.5 text-white">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-300 text-[#0e1b36]">
                <Bot className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-bold leading-tight">Entrehub AI Assistant</p>
                <p className="text-[11px] text-blue-100/80">24/7 verified answers on prices, hours &amp; scope</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close Entrehub AI Assistant"
              className="rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 px-4 py-4" aria-live="polite">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-navy text-white'
                      : 'border border-slate-200 bg-white text-slate-800 shadow-xs'
                  }`}
                >
                  <p>{msg.text}</p>
                  {msg.link ? (
                    msg.link.href.startsWith('#') ? (
                      <a
                        href={msg.link.href}
                        onClick={() => setIsOpen(false)}
                        className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-navy underline underline-offset-2"
                      >
                        {msg.link.label}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    ) : (
                      <Link
                        href={msg.link.href}
                        onClick={() => setIsOpen(false)}
                        className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-navy underline underline-offset-2"
                      >
                        {msg.link.label}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    )
                  ) : null}
                </div>
              </div>
            ))}
            <div ref={endRef} />
          </div>

          <div className="border-t border-slate-200 bg-white px-3 py-2">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => askQuestion(prompt)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-navy/30 hover:bg-blue-50 hover:text-navy"
                >
                  {prompt}
                </button>
              ))}
            </div>
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <label htmlFor="ai-assistant-input" className="sr-only">
                Ask a question about ENTREHUB SERVICES LTD
              </label>
              <input
                id="ai-assistant-input"
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about prices, services, hours..."
                className="min-h-10 flex-1 rounded-xl border border-slate-300 px-3 text-sm text-slate-900 placeholder:text-slate-500 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy"
              />
              <button
                type="submit"
                aria-label="Send question"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-navy text-white transition hover:bg-navy-hover"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open Entrehub AI Assistant"
          className="inline-flex items-center gap-2 rounded-full border border-amber-300/60 bg-[#0e1b36] px-4 py-3 text-sm font-semibold text-white shadow-xl transition hover:-translate-y-0.5 hover:bg-[#16294f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
        >
          <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
          Ask Entrehub AI
        </button>
      )}
    </div>
  );
}
