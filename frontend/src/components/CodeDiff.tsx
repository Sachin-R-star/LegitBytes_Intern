'use client';

import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface DiffLine {
  type: 'same' | 'remove' | 'add';
  text: string;
}

function computeLineDiff(before: string, after: string): DiffLine[] {
  const a = before.replace(/\r\n/g, '\n').split('\n');
  const b = after.replace(/\r\n/g, '\n').split('\n');
  const n = a.length;
  const m = b.length;

  const dp: number[][] = Array.from({ length: n + 1 }, () =>
    Array<number>(m + 1).fill(0)
  );

  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      result.push({ type: 'same', text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: 'remove', text: a[i] });
      i += 1;
    } else {
      result.push({ type: 'add', text: b[j] });
      j += 1;
    }
  }
  while (i < n) {
    result.push({ type: 'remove', text: a[i] });
    i += 1;
  }
  while (j < m) {
    result.push({ type: 'add', text: b[j] });
    j += 1;
  }

  return result;
}

export function CodeDiff({
  beforeCode,
  afterCode,
}: {
  beforeCode: string;
  afterCode: string;
}) {
  const [view, setView] = useState<'diff' | 'suggested'>('diff');
  const [copied, setCopied] = useState(false);

  const diffLines = useMemo(
    () => computeLineDiff(beforeCode || '', afterCode || ''),
    [beforeCode, afterCode]
  );

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(afterCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be blocked in non-HTTPS contexts
    }
  }

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2">
        <div className="flex items-center gap-1 text-xs">
          <button
            type="button"
            onClick={() => setView('diff')}
            className={`rounded px-2.5 py-1 font-medium transition-colors ${
              view === 'diff'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Before / After Diff
          </button>
          <button
            type="button"
            onClick={() => setView('suggested')}
            className={`rounded px-2.5 py-1 font-medium transition-colors ${
              view === 'suggested'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Suggested Snippet
          </button>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5 text-slate-500" />
              Copy fix
            </>
          )}
        </button>
      </div>

      {view === 'diff' ? (
        <div className="overflow-x-auto bg-slate-950 py-2 font-mono text-xs leading-5 text-slate-200">
          {diffLines.map((line, idx) => {
            const bg =
              line.type === 'remove'
                ? 'bg-rose-950/65 text-rose-200'
                : line.type === 'add'
                ? 'bg-emerald-950/65 text-emerald-200'
                : 'text-slate-300';
            const prefix =
              line.type === 'remove' ? '-' : line.type === 'add' ? '+' : ' ';
            const prefixColor =
              line.type === 'remove'
                ? 'text-rose-400'
                : line.type === 'add'
                ? 'text-emerald-400'
                : 'text-slate-500';

            return (
              <div key={idx} className={`flex px-3 whitespace-pre ${bg}`}>
                <span className={`w-5 shrink-0 select-none ${prefixColor}`}>
                  {prefix}
                </span>
                <span>{line.text || ' '}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <pre className="overflow-x-auto bg-slate-950 p-3 font-mono text-xs leading-5 text-slate-100">
          <code>{afterCode}</code>
        </pre>
      )}
    </div>
  );
}
