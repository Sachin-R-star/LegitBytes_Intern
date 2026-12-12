import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { Navbar } from '@/components/Navbar';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'CodeScan — Node.js Static Security Analysis',
  description: 'Upload Node.js projects, scan with Semgrep, and review AI-assisted remediation.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-slate-50 font-sans text-slate-900 flex flex-col">
        <Navbar />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-7 sm:px-6">
          {children}
        </main>
        <footer className="border-t border-slate-200/80 bg-white py-3.5 text-center text-xs text-slate-400">
          CodeScan · Semgrep Static Analysis &amp; Remediation Workbench
        </footer>
      </body>
    </html>
  );
}
