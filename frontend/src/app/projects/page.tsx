'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, FolderGit2, FolderPlus } from 'lucide-react';
import {
  createProject,
  fetchProjects,
  formatRelativeTime,
  uploadProjectScan,
} from '@/lib/api';
import type { Project } from '@/lib/types';
import { ScanStatusBadge } from '@/components/StatusBadges';
import { ZipDropzone } from '@/components/ZipDropzone';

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
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Projects</h1>
        <p className="mt-1 text-sm text-slate-500">
          Create a project, upload a Node.js source archive (.zip), and review scan
          history.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <section
          id="new-project"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-1 h-fit"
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
              <span className="mb-1.5 block text-xs font-medium text-slate-700">
                Initial ZIP upload (optional)
              </span>
              <ZipDropzone
                id="project-zip"
                file={zipFile}
                onFileSelect={setZipFile}
                label="Drop Node.js .zip here or click to browse"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-slate-800 disabled:opacity-50"
            >
              {submitting
                ? 'Creating...'
                : zipFile
                ? 'Create Project & Start Scan'
                : 'Create Project'}
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden lg:col-span-2">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Submitted Projects ({projects.length})
            </h2>
          </div>

          {loading ? (
            <div className="divide-y divide-slate-100">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-20 px-5 py-4 animate-pulse bg-slate-50/40" />
              ))}
            </div>
          ) : projects.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                <FolderGit2 className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-slate-700">No projects yet</p>
              <p className="text-xs text-slate-500">
                Create your first project on the left and upload a `.zip` archive to
                scan.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {projects.map((project) => {
                const openCount = project.open_findings_count || 0;
                return (
                  <div
                    key={project.id}
                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2.5">
                        <Link
                          href={`/projects/${project.id}`}
                          className="text-sm font-semibold text-slate-900 hover:underline"
                        >
                          {project.name}
                        </Link>
                        {project.latest_scan_status && (
                          <ScanStatusBadge status={project.latest_scan_status} />
                        )}
                      </div>

                      {project.description && (
                        <p className="mt-1 text-xs text-slate-500 line-clamp-2">
                          {project.description}
                        </p>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                        <span>{project.scan_count || 0} scans</span>
                        <span className="text-slate-300">·</span>
                        <span
                          className={
                            openCount > 0 ? 'font-medium text-rose-700' : 'text-slate-500'
                          }
                        >
                          {openCount} open findings
                        </span>
                        <span className="text-slate-300">·</span>
                        <span>Created {formatRelativeTime(project.created_at)}</span>
                      </div>
                    </div>

                    <Link
                      href={`/projects/${project.id}`}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
                    >
                      History &amp; Upload
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
