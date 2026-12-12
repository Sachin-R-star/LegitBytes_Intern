'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FolderGit2, LayoutDashboard, Plus, ShieldCheck } from 'lucide-react';

export function Navbar() {
  const pathname = usePathname();

  const isDashboard = pathname === '/';
  const isProjects = pathname.startsWith('/projects') || pathname.startsWith('/scans');

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-7">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-slate-900 font-semibold tracking-tight"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white shadow-sm">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <span className="text-[15px]">CodeScan</span>
            <span className="hidden sm:inline-flex items-center rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500">
              semgrep
            </span>
          </Link>

          <nav className="flex items-center gap-1 text-sm">
            <Link
              href="/"
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                isDashboard
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              Dashboard
            </Link>
            <Link
              href="/projects"
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                isProjects
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <FolderGit2 className="h-3.5 w-3.5" />
              Projects
            </Link>
          </nav>
        </div>

        <Link
          href="/projects#new-project"
          className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-slate-800 transition-colors"
        >
          <Plus className="h-3.5 w-3.5" />
          New Scan
        </Link>
      </div>
    </header>
  );
}
