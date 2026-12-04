export interface HomeFaqItem {
  question: string;
  answer: string;
  category: 'Services' | 'Pricing' | 'Location & Hours' | 'Process & Ownership';
}

export const homeFaqItems: HomeFaqItem[] = [
  {
    category: 'Services',
    question: 'What services does ENTREHUB SERVICES LTD provide?',
    answer:
      'ENTREHUB SERVICES LTD provides enterprise ICT consulting, custom software and AI systems, business and e-commerce website development, technical SEO and digital growth, brand and content production, and corporate general contracting.',
  },
  {
    category: 'Pricing',
    question: 'How much do websites and digital marketing packages cost?',
    answer:
      'Published starting prices are listed on our Pricing page: Landing Pages start at $221, Business or NGO Websites range from $735 to $1,050, E-commerce Websites range from $882 to $1,715, Social Media Management starts at $172 per month, and Complete Brand Identity is $417. Custom software, AI systems and enterprise ICT engagements are quoted based on an agreed Statement of Work.',
  },
  {
    category: 'Location & Hours',
    question: 'Where is ENTREHUB SERVICES LTD located, and do you work outside Nigeria?',
    answer:
      'ENTREHUB SERVICES LTD is incorporated in Nigeria (CAC RC 10030133) with an operating office at M4 Tonjos Plaza, Kachia Road, Kaduna, Nigeria. We deliver projects remotely for organisations and businesses worldwide across time zones.',
  },
  {
    category: 'Location & Hours',
    question: 'What are your working hours and how quickly do you reply?',
    answer:
      'Our standard working hours are Monday to Friday, 9:00 AM to 5:00 PM West Africa Time (WAT). You can send an enquiry anytime through the homepage form, our contact page, or email info@entrehubng.com, and our team responds during business hours.',
  },
  {
    category: 'Process & Ownership',
    question: 'Who owns the domain name, hosting and website after launch?',
    answer:
      'Domain ownership, hosting access, renewals, deployment and handover responsibilities are agreed in writing before development begins. Clients retain clear ownership and administrative access to their business accounts.',
  },
  {
    category: 'Services',
    question: 'Can you share examples of completed websites and platforms?',
    answer:
      'Yes. Our published portfolio includes websites and platforms delivered for Farmket (agricultural e-commerce platform), Akea’s Heart Counseling Services, LIFE 101, Natural Wellness Center, and Herbal Health Seminar.',
  },
  {
    category: 'Process & Ownership',
    question: 'How do I request a Corporate Profile or start a project enquiry?',
    answer:
      'Use the quick enquiry form at the bottom of this page, visit our Contact page, or email info@entrehubng.com with your brief, timeline and any existing website URL. For vendor onboarding, you can request our Corporate Profile and Capability Statement directly.',
  },
  {
    category: 'Services',
    question: 'Can you help improve our visibility on Google and AI search tools?',
    answer:
      'Yes. Our technical SEO work focuses on crawlable page structure, clear service and entity information, structured data and practical content. We do not guarantee specific rankings or AI citations, as search and AI platforms control their own results.',
  },
];
