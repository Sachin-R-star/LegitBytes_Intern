'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Upload } from 'lucide-react';
import {
  fetchProjectDetail,
  formatBytes,
  formatRelativeTime,
  uploadProjectScan,
} from '@/lib/api';
import type { Project, Scan } from '@/lib/types';
import { ScanStatusBadge } from '@/components/StatusBadges';

export default function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();

  const [project, setProject] = useState<Project | null>(null);
  const [scans, setScans] = useState<Scan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const loadDetail = useCallback(async () => {
    try {
      const data = await fetchProjectDetail(id);
      setProject(data.project);
      setScans(data.scans);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load project.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    const hasActive = scans.some(
      (s) => s.status === 'Pending' || s.status === 'Running'
    );
    if (!hasActive) return;
    const timer = setInterval(loadDetail, 2500);
    return () => clearInterval(timer);
  }, [scans, loadDetail]);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) {
      setError('Select a .zip file to start a scan.');
      return;
    }

    setUploading(true);
    setError(null);

    try {
      const { scan } = await uploadProjectScan(id, selectedFile);
      setSelectedFile(null);
      router.push(`/scans/${scan.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Loading project details...
      </div>
    );
  }

  if (!project) {
    return (
      <div className="rounded-lg border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
        {error || 'Project not found.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/projects"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to projects
        </Link>
        <h1 className="mt-2 text-xl font-semibold text-slate-900">{project.name}</h1>
        {project.description && (
          <p className="mt-1 text-sm text-slate-600">{project.description}</p>
        )}
      </div>

      {error && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Upload Form */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-900">Run New Semgrep Scan</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Upload a ZIP archive containing your Node.js source code. Extraction enforces
          path-traversal and archive size limits.
        </p>

        <form onSubmit={handleUpload} className="mt-4 flex flex-wrap items-center gap-3">
          <label className="flex flex-1 min-w-[240px] cursor-pointer items-center justify-between rounded-md border border-dashed border-slate-300 bg-slate-50 px-4 py-2.5 text-xs text-slate-700 hover:border-slate-400">
            <span className="truncate">
              {selectedFile
                ? `${selectedFile.name} (${formatBytes(selectedFile.size)})`
                : 'Select .zip archive (max 25 MB)'}
            </span>
            <Upload className="ml-2 h-4 w-4 shrink-0 text-slate-500" />
            <input
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            />
          </label>

          <button
            type="submit"
            disabled={uploading || !selectedFile}
            className="rounded-md bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {uploading ? 'Uploading...' : 'Start Scan'}
          </button>
        </form>
      </section>

      {/* Scan History */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Scan History ({scans.length})
          </h2>
        </div>

        {scans.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No scans have been executed for this project yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Archive</th>
                  <th className="px-5 py-2.5">Size</th>
                  <th className="px-5 py-2.5">Status</th>
                  <th className="px-5 py-2.5">Findings</th>
                  <th className="px-5 py-2.5">Submitted</th>
                  <th className="px-5 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scans.map((scan) => (
                  <tr key={scan.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs text-slate-800">
                      {scan.original_filename}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">
                      {formatBytes(scan.file_size_bytes)}
                    </td>
                    <td className="px-5 py-3">
                      <ScanStatusBadge status={scan.status} />
                      {scan.error_message && (
                        <div className="mt-1 max-w-xs truncate text-[11px] text-rose-600">
                          {scan.error_message}
                        </div>
                      )}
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
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100"
                      >
                        View findings
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
