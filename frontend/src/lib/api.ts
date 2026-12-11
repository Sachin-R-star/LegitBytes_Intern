import type {
  AiInsight,
  DashboardStats,
  Finding,
  FindingStatus,
  Project,
  Scan,
  Severity,
} from './types';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');

function apiUrl(path: string): string {
  return API_BASE ? `${API_BASE}${path}` : path;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(path), {
    ...init,
    cache: 'no-store',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`) as Error & {
      status?: number;
      payload?: unknown;
    };
    err.status = res.status;
    err.payload = data;
    throw err;
  }

  return data as T;
}

export function fetchDashboardStats(): Promise<DashboardStats> {
  return apiFetch<DashboardStats>('/api/dashboard/stats');
}

export function fetchProjects(): Promise<{ projects: Project[] }> {
  return apiFetch<{ projects: Project[] }>('/api/projects');
}

export function createProject(name: string, description: string): Promise<{ project: Project }> {
  return apiFetch<{ project: Project }>('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, description }),
  });
}

export function fetchProjectDetail(
  id: string
): Promise<{ project: Project; scans: Scan[] }> {
  return apiFetch<{ project: Project; scans: Scan[] }>(`/api/projects/${id}`);
}

export async function uploadProjectScan(
  projectId: string,
  file: File
): Promise<{ scan: Scan }> {
  const formData = new FormData();
  formData.append('file', file);

  return apiFetch<{ scan: Scan }>(`/api/projects/${projectId}/scans`, {
    method: 'POST',
    body: formData,
  });
}

export function fetchScanDetail(
  scanId: string
): Promise<{ scan: Scan; severity_counts: Record<Severity, number> }> {
  return apiFetch<{ scan: Scan; severity_counts: Record<Severity, number> }>(
    `/api/scans/${scanId}`
  );
}

export function fetchScanFindings(
  scanId: string,
  filters?: { severity?: string; status?: string; file?: string }
): Promise<{ findings: Finding[] }> {
  const params = new URLSearchParams();
  if (filters?.severity && filters.severity !== 'All') {
    params.set('severity', filters.severity);
  }
  if (filters?.status && filters.status !== 'All') {
    params.set('status', filters.status);
  }
  if (filters?.file?.trim()) {
    params.set('file', filters.file.trim());
  }
  const qs = params.toString();
  return apiFetch<{ findings: Finding[] }>(
    `/api/scans/${scanId}/findings${qs ? `?${qs}` : ''}`
  );
}

export function updateFindingStatus(
  findingId: string,
  status: FindingStatus
): Promise<{ finding: Finding }> {
  return apiFetch<{ finding: Finding }>(`/api/findings/${findingId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
}

export interface AiGenerateResponse {
  finding_id: string;
  cached: boolean;
  insight: AiInsight;
  disclaimer: string;
  error?: string;
}

export async function generateAiInsight(
  findingId: string,
  mode: 'explain' | 'fix',
  force = false
): Promise<AiGenerateResponse> {
  const res = await fetch(
    apiUrl(`/api/findings/${findingId}/ai/${mode}${force ? '?force=true' : ''}`),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ force }),
    }
  );
  const data = (await res.json().catch(() => ({}))) as AiGenerateResponse;
  if (!res.ok && !data.insight) {
    throw new Error(data.error || `AI request failed (${res.status})`);
  }
  return data;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / 1024 ** i;
  return `${val.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
