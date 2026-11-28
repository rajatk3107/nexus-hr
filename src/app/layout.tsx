import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { Providers } from '@/components/Providers';
import './globals.css';

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
});

const jetbrainsMono = JetBrains_Mono({
  variable: '--font-jetbrains-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'NexusHR — Multi-Org HRMS & Attendance Platform',
  description:
    'Multi-organization HRMS, live multi-punch attendance tracking, custom salary & tax structures, and restricted Punch Desk.',
  icons: {
    icon: [{ url: '/nexus-hr.svg', type: 'image/svg+xml' }],
    shortcut: '/nexus-hr.svg',
    apple: '/nexus-hr.svg',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body
        suppressHydrationWarning
        className="min-h-full bg-slate-50 text-slate-900 font-sans"
      >
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
