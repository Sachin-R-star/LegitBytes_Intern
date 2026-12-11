'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FolderPlus, Upload } from 'lucide-react';
import {
  createProject,
  fetchProjects,
  formatRelativeTime,
  uploadProjectScan,
} from '@/lib/api';
import type { Project } from '@/lib/types';
import { ScanStatusBadge } from '@/components/StatusBadges';

export default function ProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadProjects = useCallback(async () => {
    try {
      const data = await fetchProjects();
      setProjects(data.projects);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load projects.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Project name is required.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const { project } = await createProject(name.trim(), description.trim());

      if (zipFile) {
        const { scan } = await uploadProjectScan(project.id, zipFile);
        router.push(`/scans/${scan.id}`);
        return;
      }

      setName('');
      setDescription('');
      setZipFile(null);
      await loadProjects();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Projects</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Create a project, upload a Node.js source archive (.zip), and review scan history.
        </p>
      </div>

      {error && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Create Project & Optional Upload */}
        <section
          id="new-project"
          className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-1 h-fit"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <FolderPlus className="h-4 w-4 text-slate-600" />
            New Project
          </div>

          <form onSubmit={handleCreate} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="project-name"
                className="block text-xs font-medium text-slate-700"
              >
                Project name
              </label>
              <input
                id="project-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. billing-service"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="project-desc"
                className="block text-xs font-medium text-slate-700"
              >
                Description
              </label>
              <textarea
                id="project-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Express REST API handling webhooks and invoices"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="project-zip"
                className="block text-xs font-medium text-slate-700"
              >
                Initial ZIP upload (optional)
              </label>
              <label
                htmlFor="project-zip"
                className="mt-1 flex cursor-pointer items-center justify-between rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-600 hover:border-slate-400"
              >
                <span className="truncate">
                  {zipFile ? zipFile.name : 'Choose a .zip archive to scan immediately'}
                </span>
                <Upload className="ml-2 h-4 w-4 shrink-0 text-slate-500" />
              </label>
              <input
                id="project-zip"
                type="file"
                accept=".zip,application/zip"
                className="hidden"
                onChange={(e) => setZipFile(e.target.files?.[0] || null)}
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {submitting
                ? 'Creating...'
                : zipFile
                ? 'Create Project & Start Scan'
                : 'Create Project'}
            </button>
          </form>
        </section>

        {/* Project List */}
        <section className="rounded-lg border border-slate-200 bg-white overflow-hidden lg:col-span-2">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Submitted Projects ({projects.length})
            </h2>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Loading projects...
            </div>
          ) : projects.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No projects submitted yet. Create your first project on the left.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {projects.map((project) => (
                <div
                  key={project.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50/70"
                >
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/projects/${project.id}`}
                      className="text-sm font-semibold text-slate-900 hover:underline"
                    >
                      {project.name}
                    </Link>
                    {project.description && (
                      <p className="mt-0.5 text-xs text-slate-500 line-clamp-2">
                        {project.description}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span>{project.scan_count || 0} scans</span>
                      <span>{project.open_findings_count || 0} open findings</span>
                      <span>Created {formatRelativeTime(project.created_at)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    {project.latest_scan_status && (
                      <ScanStatusBadge status={project.latest_scan_status} />
                    )}
                    <Link
                      href={`/projects/${project.id}`}
                      className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      History & Upload
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
