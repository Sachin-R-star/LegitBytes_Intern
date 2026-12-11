'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, RefreshCw, Search } from 'lucide-react';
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
  const [error, setError] = useState<string | null>(null);
  const [selectedFinding, setSelectedFinding] = useState<Finding | null>(null);

  const [severityFilter, setSeverityFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [fileQuery, setFileQuery] = useState<string>('');

  const loadStats = useCallback(async () => {
    try {
      const data = await fetchDashboardStats();
      setStats(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  // Auto-refresh while scans are active or AI insights are being generated
  useEffect(() => {
    if (!stats || stats.totals.active_scans === 0) return;
    const timer = setInterval(loadStats, 3000);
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
      <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Loading security dashboard...
      </div>
    );
  }

  if (error && !stats) {
    return (
      <div className="rounded-lg border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
        <p className="font-medium">Could not reach the CodeScan backend API.</p>
        <p className="mt-1 text-xs text-rose-700">{error}</p>
        <button
          type="button"
          onClick={loadStats}
          className="mt-3 rounded-md bg-rose-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-800"
        >
          Retry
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
          <h1 className="text-xl font-semibold text-slate-900">Security Overview</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Static analysis metrics, recent Semgrep scans, and remediations across your Node.js projects.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadStats}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <Link
            href="/projects"
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            Upload Project
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Top Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Total Projects</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
            {totals.projects}
          </div>
          <Link
            href="/projects"
            className="mt-2 inline-block text-xs text-slate-600 hover:text-slate-900 underline underline-offset-2"
          >
            Manage projects
          </Link>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Total Scans</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
            {totals.scans}
          </div>
          <div className="mt-2 flex items-center gap-3 text-xs">
            <span className="text-emerald-700">{totals.completed_scans} completed</span>
            <span className="text-rose-700">{totals.failed_scans} failed</span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Total Vulnerabilities</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
            {totals.vulnerabilities}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            {totals.open_vulnerabilities} open findings
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Severity Breakdown</div>
          <div className="mt-2.5 flex items-center justify-between text-xs font-medium">
            <span className="text-rose-700">Error: {sev.Error}</span>
            <span className="text-amber-700">Warn: {sev.Warning}</span>
            <span className="text-sky-700">Info: {sev.Info}</span>
          </div>
          <div className="mt-2.5 flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="bg-rose-500"
              style={{ width: `${(sev.Error / totalSev) * 100}%` }}
            />
            <div
              className="bg-amber-400"
              style={{ width: `${(sev.Warning / totalSev) * 100}%` }}
            />
            <div
              className="bg-sky-400"
              style={{ width: `${(sev.Info / totalSev) * 100}%` }}
            />
          </div>
        </div>
      </div>

      {/* Recent Scan Activity */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">Recent Scan Activity</h2>
          <Link href="/projects" className="text-xs font-medium text-slate-600 hover:text-slate-900">
            View all projects
          </Link>
        </div>

        {stats && stats.recent_scans.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Project</th>
                  <th className="px-5 py-2.5">Archive</th>
                  <th className="px-5 py-2.5">Status</th>
                  <th className="px-5 py-2.5">Findings</th>
                  <th className="px-5 py-2.5">Created</th>
                  <th className="px-5 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.recent_scans.map((scan) => (
                  <tr key={scan.id} className="hover:bg-slate-50/70">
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
                    <td className="px-5 py-3 tabular-nums text-slate-700">
                      {scan.findings_count}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">
                      {formatRelativeTime(scan.created_at)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Link
                        href={`/scans/${scan.id}`}
                        className="text-xs font-medium text-slate-700 hover:text-slate-950 underline underline-offset-2"
                      >
                        Open scan
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-5 py-8 text-center text-sm text-slate-500">
            No scans yet.{' '}
            <Link href="/projects" className="font-medium text-slate-900 underline">
              Create a project and upload a Node.js ZIP
            </Link>{' '}
            to start scanning.
          </div>
        )}
      </section>

      {/* Detailed Findings Table */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Findings</h2>
            <p className="text-xs text-slate-500">
              Select any finding to inspect Semgrep context, AI explanation, and suggested code diff.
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
                className="w-48 rounded-md border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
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
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Severity</th>
                  <th className="px-5 py-2.5">Vulnerability & Rule</th>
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
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="px-5 py-3 align-top">
                      <SeverityBadge severity={finding.severity} />
                    </td>
                    <td className="px-5 py-3 align-top max-w-xs">
                      <div className="font-medium text-slate-900">{finding.title}</div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                        {finding.rule_id}
                      </div>
                    </td>
                    <td className="px-5 py-3 align-top font-mono text-xs text-slate-700">
                      {finding.file_path}:{finding.line_number}
                    </td>
                    <td className="px-5 py-3 align-top text-xs text-slate-600">
                      {finding.project_name || '—'}
                    </td>
                    <td className="px-5 py-3 align-top">
                      <AiStatusBadge status={finding.ai_status} />
                    </td>
                    <td className="px-5 py-3 align-top">
                      <select
                        value={finding.status}
                        onChange={(e) =>
                          handleQuickStatusChange(
                            finding,
                            e.target.value as FindingStatus
                          )
                        }
                        className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 focus:border-slate-900 focus:outline-none"
                      >
                        <option value="Open">Open</option>
                        <option value="Resolved">Resolved</option>
                        <option value="Ignored">Ignored</option>
                      </select>
                    </td>
                    <td className="px-5 py-3 align-top text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedFinding(finding)}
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
