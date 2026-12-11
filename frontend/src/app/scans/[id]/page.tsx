'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, RefreshCw, Search } from 'lucide-react';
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
  const [error, setError] = useState<string | null>(null);
  const [selectedFinding, setSelectedFinding] = useState<Finding | null>(null);

  const [severityFilter, setSeverityFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [fileQuery, setFileQuery] = useState('');

  const loadScanData = useCallback(async () => {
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
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load scan.');
    } finally {
      setLoading(false);
    }
  }, [id, severityFilter, statusFilter, fileQuery]);

  useEffect(() => {
    loadScanData();
  }, [loadScanData]);

  // Poll while scan is in progress or while background AI enrichment is populating
  useEffect(() => {
    if (!scan) return;
    const isRunning = scan.status === 'Pending' || scan.status === 'Running';
    if (!isRunning) return;
    const timer = setInterval(loadScanData, 2000);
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
      <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Loading scan results...
      </div>
    );
  }

  if (!scan) {
    return (
      <div className="rounded-lg border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
        {error || 'Scan not found.'}
      </div>
    );
  }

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
          <div className="mt-1 flex flex-wrap items-center gap-4 text-xs text-slate-500">
            <span>Size: {formatBytes(scan.file_size_bytes)}</span>
            <span>Config: {scan.semgrep_config}</span>
            <span>Submitted: {formatRelativeTime(scan.created_at)}</span>
            {scan.completed_at && (
              <span>Completed: {formatRelativeTime(scan.completed_at)}</span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={loadScanData}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {scan.status === 'Failed' && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <div className="font-semibold">Scan failed</div>
          <p className="mt-1 font-mono text-xs text-rose-700">
            {scan.error_message || 'Semgrep exited unexpectedly.'}
          </p>
        </div>
      )}

      {(scan.status === 'Pending' || scan.status === 'Running') && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
          Scan is currently <span className="font-semibold">{scan.status}</span>. Results
          will appear automatically when Semgrep finishes.
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Total Findings</div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums text-slate-900">
            {scan.findings_count}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-rose-700">Error</div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums text-slate-900">
            {severityCounts.Error}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-amber-700">Warning</div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums text-slate-900">
            {severityCounts.Warning}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-sky-700">Info</div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums text-slate-900">
            {severityCounts.Info}
          </div>
        </div>
      </div>

      {/* Findings Table */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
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
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Severity</th>
                  <th className="px-5 py-2.5">Title & Rule ID</th>
                  <th className="px-5 py-2.5">File & Line</th>
                  <th className="px-5 py-2.5">AI Insight</th>
                  <th className="px-5 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {findings.map((finding) => (
                  <tr key={finding.id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3 align-top">
                      <SeverityBadge severity={finding.severity} />
                    </td>
                    <td className="px-5 py-3 align-top max-w-sm">
                      <div className="font-medium text-slate-900">{finding.title}</div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                        {finding.rule_id}
                      </div>
                    </td>
                    <td className="px-5 py-3 align-top font-mono text-xs text-slate-700">
                      {finding.file_path}:{finding.line_number}
                    </td>
                    <td className="px-5 py-3 align-top">
                      <AiStatusBadge status={finding.ai_status} />
                    </td>
                    <td className="px-5 py-3 align-top">
                      <select
                        value={finding.status}
                        onChange={(e) =>
                          handleStatusChange(finding, e.target.value as FindingStatus)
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
                        Open AI & Diff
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
