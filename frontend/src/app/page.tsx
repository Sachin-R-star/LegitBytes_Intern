'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertOctagon,
  ArrowRight,
  FolderGit2,
  RefreshCw,
  Search,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import {
  fetchDashboardStats,
  formatRelativeTime,
  updateFindingStatus,
} from '@/lib/api';
import type { DashboardStats, Finding, FindingStatus } from '@/lib/types';
import {
  AiStatusBadge,
  ScanStatusBadge,
  SeverityBadge,
} from '@/components/StatusBadges';
import { FindingDrawer } from '@/components/FindingDrawer';

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedFinding, setSelectedFinding] = useState<Finding | null>(null);

  const [severityFilter, setSeverityFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [fileQuery, setFileQuery] = useState<string>('');

  const loadStats = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const data = await fetchDashboardStats();
      setStats(data);
      setLastUpdated(new Date());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
      if (isManual) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadStats(false);
  }, [loadStats]);

  useEffect(() => {
    if (!stats || stats.totals.active_scans === 0) return;
    const timer = setInterval(() => loadStats(false), 3000);
    return () => clearInterval(timer);
  }, [stats, loadStats]);

  const filteredFindings = useMemo(() => {
    if (!stats) return [];
    const q = fileQuery.trim().toLowerCase();
    return stats.recent_findings.filter((f) => {
      if (severityFilter !== 'All' && f.severity !== severityFilter) return false;
      if (statusFilter !== 'All' && f.status !== statusFilter) return false;
      if (
        q &&
        !f.file_path.toLowerCase().includes(q) &&
        !f.title.toLowerCase().includes(q) &&
        !f.rule_id.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [stats, severityFilter, statusFilter, fileQuery]);

  async function handleQuickStatusChange(finding: Finding, nextStatus: FindingStatus) {
    try {
      await updateFindingStatus(finding.id, nextStatus);
      setStats((prev) => {
        if (!prev) return prev;
        const updatedFindings = prev.recent_findings.map((item) =>
          item.id === finding.id ? { ...item, status: nextStatus } : item
        );
        return { ...prev, recent_findings: updatedFindings };
      });
      if (selectedFinding?.id === finding.id) {
        setSelectedFinding({ ...selectedFinding, status: nextStatus });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  }

  function handleFindingUpdated(updated: Finding) {
    setSelectedFinding(updated);
    setStats((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        recent_findings: prev.recent_findings.map((f) =>
          f.id === updated.id ? { ...f, ...updated } : f
        ),
      };
    });
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <div className="h-6 w-44 rounded bg-slate-200 animate-pulse" />
            <div className="h-4 w-80 rounded bg-slate-200/80 animate-pulse" />
          </div>
          <div className="h-8 w-28 rounded bg-slate-200 animate-pulse" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-28 rounded-xl border border-slate-200 bg-white p-5 animate-pulse"
            />
          ))}
        </div>
        <div className="h-64 rounded-xl border border-slate-200 bg-white animate-pulse" />
      </div>
    );
  }

  if (error && !stats) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-slate-200 bg-white p-7 shadow-sm text-center space-y-3">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-rose-50 text-rose-600">
          <AlertOctagon className="h-5 w-5" />
        </div>
        <h2 className="text-base font-semibold text-slate-900">
          Unable to reach the CodeScan API
        </h2>
        <p className="text-xs text-slate-500 leading-relaxed">
          {error}. If the backend is hosted on a free instance, it may take 30–50 seconds
          to wake up from idle sleep.
        </p>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => loadStats(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Retrying...' : 'Retry Connection'}
        </button>
      </div>
    );
  }

  const totals = stats?.totals || {
    projects: 0,
    scans: 0,
    completed_scans: 0,
    failed_scans: 0,
    active_scans: 0,
    vulnerabilities: 0,
    open_vulnerabilities: 0,
  };
  const sev = stats?.severity_breakdown || { Error: 0, Warning: 0, Info: 0 };
  const totalSev = Math.max(1, sev.Error + sev.Warning + sev.Info);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Security Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Semgrep scan metrics, vulnerability triage, and AI-assisted fixes across
            Node.js projects.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {lastUpdated && (
            <span className="hidden sm:inline text-[11px] text-slate-400">
              Updated {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadStats(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
          <Link
            href="/projects"
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-slate-800"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Project
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Total Projects</span>
            <span className="rounded-md bg-slate-100 p-1.5 text-slate-600">
              <FolderGit2 className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-semibold tabular-nums text-slate-900">
            {totals.projects}
          </div>
          <Link
            href="/projects"
            className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            Manage projects
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Total Scans</span>
            <span className="rounded-md bg-slate-100 p-1.5 text-slate-600">
              <Activity className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-semibold tabular-nums text-slate-900">
            {totals.scans}
          </div>
          <div className="mt-2 flex items-center gap-3 text-xs font-medium">
            <span className="text-emerald-700">{totals.completed_scans} passed</span>
            <span className="text-slate-300">·</span>
            <span className="text-rose-700">{totals.failed_scans} failed</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Total Vulnerabilities
            </span>
            <span className="rounded-md bg-slate-100 p-1.5 text-slate-600">
              <ShieldAlert className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-semibold tabular-nums text-slate-900">
            {totals.vulnerabilities}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            <span className="font-medium text-slate-700">
              {totals.open_vulnerabilities}
            </span>{' '}
            open · {totals.vulnerabilities - totals.open_vulnerabilities} triaged
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Severity Breakdown
            </span>
            {severityFilter !== 'All' && (
              <button
                type="button"
                onClick={() => setSeverityFilter('All')}
                className="text-[11px] font-medium text-slate-500 hover:text-slate-900 underline"
              >
                Clear
              </button>
            )}
          </div>
          <div className="mt-3 flex items-center gap-2 text-xs font-medium">
            <button
              type="button"
              onClick={() =>
                setSeverityFilter((cur) => (cur === 'Error' ? 'All' : 'Error'))
              }
              className={`rounded px-1.5 py-0.5 transition-colors ${
                severityFilter === 'Error'
                  ? 'bg-rose-100 text-rose-800 ring-1 ring-rose-300'
                  : 'text-rose-700 hover:bg-rose-50'
              }`}
            >
              Error {sev.Error}
            </button>
            <button
              type="button"
              onClick={() =>
                setSeverityFilter((cur) => (cur === 'Warning' ? 'All' : 'Warning'))
              }
              className={`rounded px-1.5 py-0.5 transition-colors ${
                severityFilter === 'Warning'
                  ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300'
                  : 'text-amber-700 hover:bg-amber-50'
              }`}
            >
              Warn {sev.Warning}
            </button>
            <button
              type="button"
              onClick={() =>
                setSeverityFilter((cur) => (cur === 'Info' ? 'All' : 'Info'))
              }
              className={`rounded px-1.5 py-0.5 transition-colors ${
                severityFilter === 'Info'
                  ? 'bg-sky-100 text-sky-900 ring-1 ring-sky-300'
                  : 'text-sky-700 hover:bg-sky-50'
              }`}
            >
              Info {sev.Info}
            </button>
          </div>
          <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="bg-rose-500 transition-all"
              style={{ width: `${(sev.Error / totalSev) * 100}%` }}
            />
            <div
              className="bg-amber-400 transition-all"
              style={{ width: `${(sev.Warning / totalSev) * 100}%` }}
            />
            <div
              className="bg-sky-400 transition-all"
              style={{ width: `${(sev.Info / totalSev) * 100}%` }}
            />
          </div>
        </div>
      </div>

      {/* Recent Scan Activity */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">Recent Scan Activity</h2>
          <Link
            href="/projects"
            className="text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            View all projects
          </Link>
        </div>

        {stats && stats.recent_scans.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Project</th>
                  <th className="px-5 py-2.5">Archive</th>
                  <th className="px-5 py-2.5">Status</th>
                  <th className="px-5 py-2.5">Findings</th>
                  <th className="px-5 py-2.5">Submitted</th>
                  <th className="px-5 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.recent_scans.map((scan) => (
                  <tr key={scan.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-5 py-3 font-medium text-slate-900">
                      <Link
                        href={`/projects/${scan.project_id}`}
                        className="hover:underline"
                      >
                        {scan.project_name || 'Project'}
                      </Link>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-600">
                      {scan.original_filename}
                    </td>
                    <td className="px-5 py-3">
                      <ScanStatusBadge status={scan.status} />
                    </td>
                    <td className="px-5 py-3 tabular-nums font-medium text-slate-700">
                      {scan.findings_count}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">
                      {formatRelativeTime(scan.created_at)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Link
                        href={`/scans/${scan.id}`}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        View scan
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-10 text-center space-y-3">
            <p className="text-sm text-slate-500">
              No scans yet. Upload a Node.js project ZIP to run Semgrep analysis.
            </p>
            <Link
              href="/projects#new-project"
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              <Upload className="h-3.5 w-3.5" />
              Create Project &amp; Scan
            </Link>
          </div>
        )}
      </section>

      {/* Detailed Findings Table */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Findings ({filteredFindings.length})
            </h2>
            <p className="text-xs text-slate-500">
              Click any row to open Semgrep context, AI explanation, and suggested code
              diff.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Filter file or rule..."
                value={fileQuery}
                onChange={(e) => setFileQuery(e.target.value)}
                className="w-52 rounded-md border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-slate-900 focus:outline-none"
            >
              <option value="All">All severities</option>
              <option value="Error">Error</option>
              <option value="Warning">Warning</option>
              <option value="Info">Info</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-slate-900 focus:outline-none"
            >
              <option value="All">All statuses</option>
              <option value="Open">Open</option>
              <option value="Resolved">Resolved</option>
              <option value="Ignored">Ignored</option>
            </select>
          </div>
        </div>

        {filteredFindings.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Severity</th>
                  <th className="px-5 py-2.5">Vulnerability &amp; Rule</th>
                  <th className="px-5 py-2.5">Location</th>
                  <th className="px-5 py-2.5">Project</th>
                  <th className="px-5 py-2.5">AI Insight</th>
                  <th className="px-5 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredFindings.map((finding) => (
                  <tr
                    key={finding.id}
                    onClick={() => setSelectedFinding(finding)}
                    className="cursor-pointer hover:bg-slate-50/90 transition-colors"
                  >
                    <td className="px-5 py-3.5 align-top">
                      <SeverityBadge severity={finding.severity} />
                    </td>
                    <td className="px-5 py-3.5 align-top max-w-xs">
                      <div className="font-medium text-slate-900">{finding.title}</div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                        {finding.rule_id}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 align-top">
                      <span className="inline-block rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                        {finding.file_path}:{finding.line_number}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 align-top text-xs text-slate-600">
                      {finding.project_name || '—'}
                    </td>
                    <td className="px-5 py-3.5 align-top">
                      <AiStatusBadge status={finding.ai_status} />
                    </td>
                    <td
                      className="px-5 py-3.5 align-top"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <select
                        value={finding.status}
                        onChange={(e) =>
                          handleQuickStatusChange(
                            finding,
                            e.target.value as FindingStatus
                          )
                        }
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 focus:border-slate-900 focus:outline-none"
                      >
                        <option value="Open">Open</option>
                        <option value="Resolved">Resolved</option>
                        <option value="Ignored">Ignored</option>
                      </select>
                    </td>
                    <td className="px-5 py-3.5 align-top text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedFinding(finding);
                        }}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            No findings match the current filters.
          </div>
        )}
      </section>

      <FindingDrawer
        finding={selectedFinding}
        onClose={() => setSelectedFinding(null)}
        onFindingUpdated={handleFindingUpdated}
      />
    </div>
  );
}
