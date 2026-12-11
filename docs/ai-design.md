# AI Design Notes

This document summarizes how CodeScan integrates an LLM (Gemini free tier or OpenRouter `:free` models) to generate plain-language vulnerability explanations and code fixes while keeping latency, quota usage, and secret exposure under control.

## 1. Context Minimization

Full repositories are never sent to the LLM. For each Semgrep finding, the scanner extracts only the flagged lines plus 5 surrounding lines (`readCodeContext` in `backend/src/services/semgrepService.js`) and stores that slice on the `findings` row.

Only the following fields are included in the LLM request:
- `rule_id`
- `severity`
- `file_path` and `line_number`
- Redacted Semgrep message
- Redacted code snippet (`snippet_start_line` onward)

## 2. Secret Redaction Before External Calls

Before any prompt is constructed or any cache key is hashed, `redactSecrets()` in `backend/src/utils/secretRedactor.js` strips sensitive material and replaces it with `[REDACTED_SECRET]`:
- PEM private key blocks (`-----BEGIN ... PRIVATE KEY-----`)
- Connection strings with embedded credentials (`postgres://user:pass@host`)
- Cloud & API tokens (`AKIA...`, `AIza...`, `ghp_...`, `sk-...`, `xox...`)
- JWTs (`eyJ...`) and `Bearer` headers
- String literals assigned to sensitive identifiers (`password`, `secret`, `apiKey`, `token`, `jwtSecret`, `privateKey`, etc.)

The raw snippet remains stored locally in PostgreSQL for user inspection in the UI, while external LLM requests receive only the redacted text.

## 3. Prompt Design

Prompts are built in `buildPrompts()` (`backend/src/services/aiService.js`):

**System prompt:**
```text
You are an application security engineer helping a junior Node.js developer understand and fix a static analysis finding.
Respond ONLY with a valid JSON object matching this exact schema (no markdown fences, no extra text):
{
  "explanation": "Plain-language explanation of what the vulnerability is so a junior developer can follow.",
  "why_dangerous": "Why the flagged code is dangerous in this specific context.",
  "attack_scenario": "A concise, high-level scenario showing how an attacker could exploit this pattern.",
  "impact": "Potential impact (e.g., data leak, remote code execution, account takeover).",
  "fixed_code": "Corrected version of the provided snippet only, keeping surrounding structure minimal and accurate.",
  "fix_rationale": "Short note explaining why the proposed change resolves the vulnerability."
}
```

**User prompt:**
```text
Semgrep Rule ID: <rule_id>
Severity: <severity>
File Path: <file_path> (flagged line <line_number>)
Semgrep Message: <redacted_message>
Code Context (starting at line <snippet_start_line>):
```javascript
<redacted_snippet>
```
```

Generating both the explanation and fix in one structured response halves API call volume on free-tier quotas while keeping the explanation and diff aligned.

## 4. Output Validation & Error Handling

1. **JSON extraction**: `extractJsonObject()` strips optional Markdown code fences and slices from the first `{` to the last `}` before `JSON.parse`.
2. **Schema validation**: Every response is validated with `zod` (`aiOutputSchema`) to enforce non-empty strings for all 6 fields before saving to `ai_insights`.
3. **Timeouts & retries**: HTTP requests use an `AbortController` timeout (`AI_TIMEOUT_MS`, default `25000` ms). Transient errors (`429`, `502`, `503`, timeouts) retry up to `AI_MAX_RETRIES` times with exponential backoff (1s, 2s, 4s).
4. **Isolation from scans**: Background enrichment runs after a scan is already marked `Completed`. If the AI provider fails or no API key is configured, `ai_insights.status` is set to `Failed` with the error message, and the UI shows the full Semgrep output alongside an `"AI unavailable, retry"` control.

## 5. Persistence & Caching

- Every completed AI insight is persisted in `ai_insights` (unique per `finding_id`).
- A deterministic `cache_key` (`SHA-256(rule_id | redacted_snippet)`) allows subsequent scans with the same vulnerable pattern to reuse the stored insight without hitting the LLM again.
- Concurrent requests to `/ai/explain` and `/ai/fix` for the same `finding_id` share a single in-flight promise (`inflightByFinding`).
- All AI responses are labeled in the UI as AI-generated and requiring human review; uploaded source code is never modified automatically.
