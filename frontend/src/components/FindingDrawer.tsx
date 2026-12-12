'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { generateAiInsight, updateFindingStatus } from '@/lib/api';
import type { Finding, FindingStatus } from '@/lib/types';
import { CodeDiff } from './CodeDiff';
import { SeverityBadge } from './StatusBadges';

interface FindingDrawerProps {
  finding: Finding | null;
  onClose: () => void;
  onFindingUpdated: (updated: Finding) => void;
}

export function FindingDrawer({
  finding,
  onClose,
  onFindingUpdated,
}: FindingDrawerProps) {
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setLocalError(null);
    setAiLoading(false);
  }, [finding?.id]);

  useEffect(() => {
    if (!finding) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finding, onClose]);

  if (!finding) {
    return null;
  }

  const snippetLines = (finding.code_snippet || '').replace(/\r\n/g, '\n').split('\n');
  const startLine = finding.snippet_start_line || finding.line_number;

  async function handleStatusChange(nextStatus: FindingStatus) {
    if (!finding) return;
    setUpdatingStatus(true);
    setLocalError(null);
    try {
      const { finding: updated } = await updateFindingStatus(finding.id, nextStatus);
      onFindingUpdated({ ...finding, status: updated.status });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to update status.');
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleTriggerAi(mode: 'explain' | 'fix', force = false) {
    if (!finding) return;
    setAiLoading(true);
    setLocalError(null);
    try {
      const res = await generateAiInsight(finding.id, mode, force);
      const insight = res.insight;
      onFindingUpdated({
        ...finding,
        ai_status: insight.status,
        ai_provider: insight.provider,
        ai_model: insight.model,
        ai_explanation: insight.explanation,
        why_dangerous: insight.why_dangerous,
        attack_scenario: insight.attack_scenario,
        impact: insight.impact,
        ai_suggested_fix: insight.fixed_code,
        fix_rationale: insight.fix_rationale,
        ai_error: insight.error_message,
      });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'AI request failed.');
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl border-l border-slate-200"
        role="dialog"
        aria-label="Finding details"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50/70 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge severity={finding.severity} />
              <span className="truncate rounded bg-slate-200/70 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                {finding.rule_id}
              </span>
            </div>
            <h2 className="mt-2 text-lg font-semibold text-slate-900 leading-snug">
              {finding.title}
            </h2>
            <p className="mt-1 font-mono text-xs text-slate-600">
              {finding.file_path}:{finding.line_number}
              {finding.end_line > finding.line_number ? `-${finding.end_line}` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
            aria-label="Close drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {localError && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {localError}
            </div>
          )}

          {/* Remediation Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <div>
              <div className="text-xs font-semibold text-slate-800">Triage Status</div>
              <div className="text-[11px] text-slate-500">
                Update resolution state for this finding
              </div>
            </div>
            <div className="flex items-center gap-2">
              {(['Open', 'Resolved', 'Ignored'] as FindingStatus[]).map((st) => {
                const active = finding.status === st;
                return (
                  <button
                    key={st}
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => handleStatusChange(st)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium border transition-colors ${
                      active
                        ? st === 'Resolved'
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : st === 'Ignored'
                          ? 'border-slate-700 bg-slate-700 text-white'
                          : 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {st}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Semgrep Output */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <Terminal className="h-3.5 w-3.5" />
              Semgrep Detection
            </div>
            <p className="text-sm leading-relaxed text-slate-700">
              {finding.description}
            </p>

            {finding.code_snippet && (
              <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950 shadow-sm">
                <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/70 px-3.5 py-2 font-mono text-[11px] text-slate-400">
                  <span>{finding.file_path}</span>
                  <span>
                    Line {finding.line_number}
                    {finding.end_line > finding.line_number ? `–${finding.end_line}` : ''}
                  </span>
                </div>
                <div className="overflow-x-auto py-2.5 font-mono text-xs leading-5">
                  {snippetLines.map((line, i) => {
                    const lineNum = startLine + i;
                    const isFlagged =
                      lineNum >= finding.line_number && lineNum <= finding.end_line;
                    return (
                      <div
                        key={i}
                        className={`flex px-3.5 whitespace-pre ${
                          isFlagged
                            ? 'border-l-2 border-rose-500 bg-rose-950/60 text-rose-100'
                            : 'border-l-2 border-transparent text-slate-300'
                        }`}
                      >
                        <span className="w-9 shrink-0 select-none text-right pr-3 text-slate-500">
                          {lineNum}
                        </span>
                        <span>{line || ' '}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* AI Analysis & Fix */}
          <section className="space-y-4 border-t border-slate-200 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-slate-700" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  AI Explanation &amp; Remediation
                </h3>
              </div>

              {finding.ai_status === 'Completed' && (
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => handleTriggerAi('explain', true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${aiLoading ? 'animate-spin' : ''}`} />
                  Regenerate
                </button>
              )}
            </div>

            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
              <span>
                AI-generated analysis requires human review. Suggested fixes never modify
                your uploaded source files automatically.
              </span>
            </div>

            {aiLoading ? (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-5">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Analyzing redacted snippet and generating code diff...
                </div>
                <div className="h-3 w-4/5 rounded bg-slate-200 animate-pulse" />
                <div className="h-3 w-3/5 rounded bg-slate-200 animate-pulse" />
                <div className="h-20 w-full rounded bg-slate-200 animate-pulse" />
              </div>
            ) : finding.ai_status === 'Completed' ? (
              <div className="space-y-4">
                <div className="grid gap-3">
                  <div className="rounded-lg border border-slate-200 bg-white p-4">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      What this vulnerability is
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-800">
                      {finding.ai_explanation}
                    </p>
                  </div>

                  {finding.why_dangerous && (
                    <div className="rounded-lg border border-slate-200 bg-white p-4">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        Why this code is dangerous here
                      </div>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-800">
                        {finding.why_dangerous}
                      </p>
                    </div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-2">
                    {finding.attack_scenario && (
                      <div className="rounded-lg border border-slate-200 border-l-2 border-l-amber-500 bg-white p-4">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Attack scenario
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                          {finding.attack_scenario}
                        </p>
                      </div>
                    )}

                    {finding.impact && (
                      <div className="rounded-lg border border-slate-200 border-l-2 border-l-rose-500 bg-white p-4">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Potential impact
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                          {finding.impact}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {finding.ai_suggested_fix && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-semibold text-slate-800">
                        Proposed Code Fix
                      </div>
                      {finding.status !== 'Resolved' && (
                        <button
                          type="button"
                          disabled={updatingStatus}
                          onClick={() => handleStatusChange('Resolved')}
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Mark Resolved
                        </button>
                      )}
                    </div>
                    {finding.fix_rationale && (
                      <p className="text-xs leading-relaxed text-slate-600">
                        {finding.fix_rationale}
                      </p>
                    )}
                    <CodeDiff
                      beforeCode={finding.code_snippet || ''}
                      afterCode={finding.ai_suggested_fix}
                    />
                  </div>
                )}

                {finding.ai_provider && (
                  <p className="text-[11px] text-slate-400 font-mono">
                    Generated via {finding.ai_provider} ({finding.ai_model})
                  </p>
                )}
              </div>
            ) : finding.ai_status === 'Failed' ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <div>
                    <p className="text-sm font-medium text-rose-900">
                      AI unavailable, retry
                    </p>
                    <p className="mt-0.5 text-xs text-rose-700">
                      {finding.ai_error ||
                        'The AI provider timed out or reached its rate limit. Semgrep details remain available above.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleTriggerAi('explain', true)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-rose-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry AI Analysis
                </button>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center space-y-3">
                <p className="text-sm text-slate-600">
                  Generate a plain-language explanation and before/after code diff for this
                  finding.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleTriggerAi('explain', false)}
                    className="rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    Generate AI Explanation
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTriggerAi('fix', false)}
                    className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Generate Suggested Fix
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
