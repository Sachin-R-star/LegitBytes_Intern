'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Loader2, RefreshCw, Search } from 'lucide-react';
import {
  fetchScanDetail,
  fetchScanFindings,
  formatBytes,
  formatRelativeTime,
  updateFindingStatus,
} from '@/lib/api';
import type { Finding, FindingStatus, Scan, Severity } from '@/lib/types';
import {
  AiStatusBadge,
  ScanStatusBadge,
  SeverityBadge,
} from '@/components/StatusBadges';
import { FindingDrawer } from '@/components/FindingDrawer';

export default function ScanDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  const [scan, setScan] = useState<Scan | null>(null);
  const [severityCounts, setSeverityCounts] = useState<Record<Severity, number>>({
    Error: 0,
    Warning: 0,
    Info: 0,
  });
  const [findings, setFindings] = useState<Finding[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedFinding, setSelectedFinding] = useState<Finding | null>(null);

  const [severityFilter, setSeverityFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [fileQuery, setFileQuery] = useState('');

  const loadScanData = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const [detail, list] = await Promise.all([
        fetchScanDetail(id),
        fetchScanFindings(id, {
          severity: severityFilter,
          status: statusFilter,
          file: fileQuery,
        }),
      ]);
      setScan(detail.scan);
      setSeverityCounts(detail.severity_counts);
      setFindings(list.findings);
      setLastUpdated(new Date());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load scan.');
    } finally {
      setLoading(false);
      if (isManual) setRefreshing(false);
    }
  }, [id, severityFilter, statusFilter, fileQuery]);

  useEffect(() => {
    loadScanData(false);
  }, [loadScanData]);

  useEffect(() => {
    if (!scan) return;
    const isRunning = scan.status === 'Pending' || scan.status === 'Running';
    if (!isRunning) return;
    const timer = setInterval(() => loadScanData(false), 2000);
    return () => clearInterval(timer);
  }, [scan, loadScanData]);

  async function handleStatusChange(finding: Finding, nextStatus: FindingStatus) {
    try {
      await updateFindingStatus(finding.id, nextStatus);
      setFindings((prev) =>
        prev.map((f) => (f.id === finding.id ? { ...f, status: nextStatus } : f))
      );
      if (selectedFinding?.id === finding.id) {
        setSelectedFinding({ ...selectedFinding, status: nextStatus });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  }

  function handleFindingUpdated(updated: Finding) {
    setSelectedFinding(updated);
    setFindings((prev) =>
      prev.map((f) => (f.id === updated.id ? { ...f, ...updated } : f))
    );
  }

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="h-10 w-64 rounded bg-slate-200 animate-pulse" />
        <div className="grid gap-4 sm:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 rounded-xl border border-slate-200 bg-white animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-xl border border-slate-200 bg-white animate-pulse" />
      </div>
    );
  }

  if (!scan) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800 space-y-3">
        <p>{error || 'Scan not found.'}</p>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => loadScanData(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-rose-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-800 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Retrying...' : 'Retry'}
        </button>
      </div>
    );
  }

  const isRunning = scan.status === 'Pending' || scan.status === 'Running';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href={`/projects/${scan.project_id}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to {scan.project_name || 'project'}
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-semibold text-slate-900 font-mono">
              {scan.original_filename}
            </h1>
            <ScanStatusBadge status={scan.status} />
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-4 text-xs text-slate-500">
            <span>Size: {formatBytes(scan.file_size_bytes)}</span>
            <span>Config: {scan.semgrep_config}</span>
            <span>Submitted: {formatRelativeTime(scan.created_at)}</span>
            {scan.completed_at && (
              <span>Completed: {formatRelativeTime(scan.completed_at)}</span>
            )}
          </div>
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
            onClick={() => loadScanData(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {scan.status === 'Failed' && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <div className="font-semibold">Scan failed</div>
          <p className="mt-1 font-mono text-xs text-rose-700">
            {scan.error_message || 'Semgrep exited unexpectedly.'}
          </p>
        </div>
      )}

      {isRunning && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-blue-900">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            <span>
              {scan.status === 'Pending'
                ? 'Queued for extraction and Semgrep analysis...'
                : 'Running Semgrep static security analysis...'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-[11px] font-medium">
            <div className="flex items-center gap-1.5 text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Archive uploaded
            </div>
            <div
              className={`flex items-center gap-1.5 ${
                scan.status === 'Running' ? 'text-blue-700' : 'text-slate-400'
              }`}
            >
              <Loader2
                className={`h-3.5 w-3.5 ${scan.status === 'Running' ? 'animate-spin' : ''}`}
              />
              Semgrep scan
            </div>
            <div className="text-slate-400">Findings &amp; AI enrichment</div>
          </div>
        </div>
      )}

      {/* Summary Cards (Clickable Severity Filters) */}
      <div className="grid gap-4 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => setSeverityFilter('All')}
          className={`rounded-xl border bg-white p-4 text-left shadow-sm transition-all ${
            severityFilter === 'All'
              ? 'border-slate-900 ring-1 ring-slate-900'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-xs font-medium text-slate-500">Total Findings</div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums text-slate-900">
            {scan.findings_count}
          </div>
        </button>

        {(['Error', 'Warning', 'Info'] as Severity[]).map((sev) => {
          const active = severityFilter === sev;
          const labelColor =
            sev === 'Error'
              ? 'text-rose-700'
              : sev === 'Warning'
              ? 'text-amber-700'
              : 'text-sky-700';
          return (
            <button
              key={sev}
              type="button"
              onClick={() => setSeverityFilter(active ? 'All' : sev)}
              className={`rounded-xl border bg-white p-4 text-left shadow-sm transition-all ${
                active
                  ? 'border-slate-900 ring-1 ring-slate-900'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className={`text-xs font-medium ${labelColor}`}>{sev}</div>
              <div className="mt-1.5 text-2xl font-semibold tabular-nums text-slate-900">
                {severityCounts[sev]}
              </div>
            </button>
          );
        })}
      </div>

      {/* Findings Table */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Detected Vulnerabilities ({findings.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Filter by file path..."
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

        {findings.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            {scan.status === 'Completed'
              ? 'No findings match your current filters.'
              : 'Findings will populate once the scan completes.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Severity</th>
                  <th className="px-5 py-2.5">Title &amp; Rule ID</th>
                  <th className="px-5 py-2.5">File &amp; Line</th>
                  <th className="px-5 py-2.5">AI Insight</th>
                  <th className="px-5 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {findings.map((finding) => (
                  <tr
                    key={finding.id}
                    onClick={() => setSelectedFinding(finding)}
                    className="cursor-pointer hover:bg-slate-50/90 transition-colors"
                  >
                    <td className="px-5 py-3.5 align-top">
                      <SeverityBadge severity={finding.severity} />
                    </td>
                    <td className="px-5 py-3.5 align-top max-w-sm">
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
                          handleStatusChange(finding, e.target.value as FindingStatus)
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
                        Open AI &amp; Diff
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
