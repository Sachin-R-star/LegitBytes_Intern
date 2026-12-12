import type { AiStatus, FindingStatus, ScanStatus, Severity } from '@/lib/types';

export function SeverityBadge({ severity }: { severity: Severity }) {
  const styles: Record<Severity, { badge: string; dot: string }> = {
    Error: {
      badge: 'bg-rose-50 text-rose-700 border-rose-200',
      dot: 'bg-rose-500',
    },
    Warning: {
      badge: 'bg-amber-50 text-amber-800 border-amber-200',
      dot: 'bg-amber-500',
    },
    Info: {
      badge: 'bg-sky-50 text-sky-700 border-sky-200',
      dot: 'bg-sky-500',
    },
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${styles[severity].badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${styles[severity].dot}`} />
      {severity}
    </span>
  );
}

export function ScanStatusBadge({ status }: { status: ScanStatus }) {
  const styles: Record<ScanStatus, string> = {
    Pending: 'bg-slate-100 text-slate-700 border-slate-200',
    Running: 'bg-blue-50 text-blue-700 border-blue-200',
    Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Failed: 'bg-rose-50 text-rose-700 border-rose-200',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${styles[status]}`}
    >
      {(status === 'Pending' || status === 'Running') && (
        <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
      )}
      {status}
    </span>
  );
}

export function FindingStatusBadge({ status }: { status: FindingStatus }) {
  const styles: Record<FindingStatus, string> = {
    Open: 'bg-slate-100 text-slate-800 border-slate-300',
    Resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Ignored: 'bg-zinc-100 text-zinc-500 border-zinc-200',
  };

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function AiStatusBadge({ status }: { status: AiStatus }) {
  if (status === 'Completed') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        Ready
      </span>
    );
  }
  if (status === 'Failed') {
    return (
      <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">
        Unavailable
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-500">
      On demand
    </span>
  );
}
