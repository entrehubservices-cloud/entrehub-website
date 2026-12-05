import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Entrehub Leads',
  description: 'Entrehub Services Ltd Lead Generation & Website Audit Engine',
  manifest: '/leads-manifest.json',
  appleWebApp: {
    capable: true,
    title: 'Entrehub Leads',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: '/icons/icon-192.png',
    apple: '/icons/apple-touch-icon.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#0e1b36',
};

export default function AdminLeadsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
