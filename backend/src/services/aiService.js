const crypto = require('crypto');
const { z } = require('zod');
const config = require('../config');
const { pool } = require('../db/pool');
const { redactSecrets } = require('../utils/secretRedactor');

const aiOutputSchema = z.object({
  explanation: z.string().trim().min(10, 'explanation is too short'),
  why_dangerous: z.string().trim().min(10, 'why_dangerous is too short'),
  attack_scenario: z.string().trim().min(10, 'attack_scenario is too short'),
  impact: z.string().trim().min(5, 'impact is too short'),
  fixed_code: z.string().trim().min(1, 'fixed_code is empty'),
  fix_rationale: z.string().trim().min(10, 'fix_rationale is too short'),
});

const inflightByFinding = new Map();

function getProviderConfig() {
  if (config.aiProvider === 'openrouter') {
    return {
      provider: 'openrouter',
      apiKey: config.openrouterApiKey,
      model: config.openrouterModel,
    };
  }
  return {
    provider: 'gemini',
    apiKey: config.geminiApiKey,
    model: config.geminiModel,
  };
}

function isAiConfigured() {
  const { apiKey } = getProviderConfig();
  return Boolean(
    apiKey &&
      !apiKey.startsWith('your_') &&
      apiKey !== 'changeme'
  );
}

function buildPrompts(finding, redactedMessage, redactedSnippet) {
  const systemPrompt = [
    'You are an application security engineer helping a junior Node.js developer understand and fix a static analysis finding.',
    'Respond ONLY with a valid JSON object matching this exact schema (no markdown fences, no extra text):',
    '{',
    '  "explanation": "Plain-language explanation of what the vulnerability is so a junior developer can follow.",',
    '  "why_dangerous": "Why the flagged code is dangerous in this specific context.",',
    '  "attack_scenario": "A concise, high-level scenario showing how an attacker could exploit this pattern.",',
    '  "impact": "Potential impact (e.g., data leak, remote code execution, account takeover).",',
    '  "fixed_code": "Corrected version of the provided snippet only, keeping surrounding structure minimal and accurate.",',
    '  "fix_rationale": "Short note explaining why the proposed change resolves the vulnerability."',
    '}',
  ].join('\n');

  const userPrompt = [
    `Semgrep Rule ID: ${finding.rule_id}`,
    `Severity: ${finding.severity}`,
    `File Path: ${finding.file_path} (flagged line ${finding.line_number})`,
    `Semgrep Message: ${redactedMessage}`,
    `Code Context (starting at line ${finding.snippet_start_line}):`,
    '```javascript',
    redactedSnippet || '// Snippet unavailable',
    '```',
  ].join('\n');

  return { systemPrompt, userPrompt };
}

function extractJsonObject(rawText) {
  const trimmed = String(rawText || '').trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('LLM response did not contain a valid JSON object.');
  }

  const jsonSlice = candidate.slice(firstBrace, lastBrace + 1);
  return JSON.parse(jsonSlice);
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`AI request timed out after ${timeoutMs / 1000}s.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini(systemPrompt, userPrompt, apiKey, model) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    },
    config.aiTimeoutMs
  );

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = new Error(`Gemini API error (${res.status}): ${body.slice(0, 300)}`);
    err.status = res.status;
    throw err;
  }

  const payload = await res.json();
  const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Gemini API returned an empty response.');
  }
  return text;
}

async function callOpenRouter(systemPrompt, userPrompt, apiKey, model) {
  const res = await fetchWithTimeout(
    'https://openrouter.ai/api/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': config.openrouterSiteUrl,
        'X-Title': config.openrouterAppName,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    },
    config.aiTimeoutMs
  );

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = new Error(`OpenRouter API error (${res.status}): ${body.slice(0, 300)}`);
    err.status = res.status;
    throw err;
  }

  const payload = await res.json();
  const text = payload?.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error('OpenRouter API returned an empty response.');
  }
  return text;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const OPENROUTER_FALLBACK_MODELS = [
  'google/gemma-4-26b-a4b-it:free',
  'openrouter/free',
  'google/gemma-4-31b-it:free',
  'nvidia/nemotron-3.5-lightning:free',
];

async function callProviderWithRetry(systemPrompt, userPrompt, providerCfg) {
  const maxAttempts = Math.max(1, config.aiMaxRetries);
  let lastError;
  let usedModel = providerCfg.model;

  const openrouterCandidates =
    providerCfg.provider === 'openrouter'
      ? Array.from(new Set([providerCfg.model, ...OPENROUTER_FALLBACK_MODELS]))
      : [providerCfg.model];

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const currentModel =
      providerCfg.provider === 'openrouter'
        ? openrouterCandidates[Math.min(attempt - 1, openrouterCandidates.length - 1)]
        : providerCfg.model;
    usedModel = currentModel;

    try {
      const rawText =
        providerCfg.provider === 'openrouter'
          ? await callOpenRouter(
              systemPrompt,
              userPrompt,
              providerCfg.apiKey,
              currentModel
            )
          : await callGemini(
              systemPrompt,
              userPrompt,
              providerCfg.apiKey,
              currentModel
            );

      const parsedJson = extractJsonObject(rawText);
      const validated = aiOutputSchema.parse(parsedJson);
      return { validated, usedModel };
    } catch (err) {
      lastError = err;
      const retryable =
        err.status === 404 ||
        err.status === 429 ||
        err.status === 503 ||
        err.status === 502 ||
        /timed out|fetch failed|ECONNRESET|JSON/i.test(err.message);

      if (!retryable || attempt === maxAttempts) {
        break;
      }

      const backoffMs = err.status === 404 ? 200 : Math.min(8000, 1000 * 2 ** (attempt - 1));
      await sleep(backoffMs);
    }
  }

  throw lastError;
}

function computeCacheKey(ruleId, redactedSnippet) {
  return crypto
    .createHash('sha256')
    .update(`${ruleId}|${redactedSnippet.trim()}`)
    .digest('hex');
}

async function upsertInsightRecord(findingId, data) {
  const existing = await pool.query(
    'SELECT id FROM ai_insights WHERE finding_id = $1',
    [findingId]
  );

  if (existing.rows.length > 0) {
    const res = await pool.query(
      `UPDATE ai_insights
       SET cache_key = $2,
           provider = $3,
           model = $4,
           status = $5,
           explanation = $6,
           why_dangerous = $7,
           attack_scenario = $8,
           impact = $9,
           fixed_code = $10,
           fix_rationale = $11,
           error_message = $12,
           updated_at = NOW()
       WHERE finding_id = $1
       RETURNING *`,
      [
        findingId,
        data.cache_key,
        data.provider,
        data.model,
        data.status,
        data.explanation || null,
        data.why_dangerous || null,
        data.attack_scenario || null,
        data.impact || null,
        data.fixed_code || null,
        data.fix_rationale || null,
        data.error_message || null,
      ]
    );
    return res.rows[0];
  }

  const res = await pool.query(
    `INSERT INTO ai_insights (
       id, finding_id, cache_key, provider, model, status,
       explanation, why_dangerous, attack_scenario, impact,
       fixed_code, fix_rationale, error_message
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     RETURNING *`,
    [
      crypto.randomUUID(),
      findingId,
      data.cache_key,
      data.provider,
      data.model,
      data.status,
      data.explanation || null,
      data.why_dangerous || null,
      data.attack_scenario || null,
      data.impact || null,
      data.fixed_code || null,
      data.fix_rationale || null,
      data.error_message || null,
    ]
  );
  return res.rows[0];
}

/**
 * Generates (or returns cached) AI explanation and suggested fix for a finding.
 * Never throws on provider failure unless the finding itself does not exist.
 */
async function generateOrGetInsight(findingId, options = {}) {
  const forceRetry = Boolean(options.force);

  const findingRes = await pool.query('SELECT * FROM findings WHERE id = $1', [findingId]);
  if (findingRes.rows.length === 0) {
    return null;
  }
  const finding = findingRes.rows[0];

  if (!forceRetry) {
    const existingRes = await pool.query(
      'SELECT * FROM ai_insights WHERE finding_id = $1',
      [findingId]
    );
    if (existingRes.rows.length > 0 && existingRes.rows[0].status === 'Completed') {
      return { insight: existingRes.rows[0], cached: true };
    }
  }

  if (inflightByFinding.has(findingId)) {
    return inflightByFinding.get(findingId);
  }

  const work = (async () => {
    const { redactedText: redactedSnippet } = redactSecrets(finding.code_snippet || '');
    const { redactedText: redactedMessage } = redactSecrets(finding.description || '');
    const cacheKey = computeCacheKey(finding.rule_id, redactedSnippet);
    const providerCfg = getProviderConfig();

    // Reuse cached insight from another scan/finding if identical rule + redacted code
    if (!forceRetry) {
      const cachedRes = await pool.query(
        `SELECT * FROM ai_insights
         WHERE cache_key = $1 AND status = 'Completed'
         ORDER BY updated_at DESC
         LIMIT 1`,
        [cacheKey]
      );
      if (cachedRes.rows.length > 0) {
        const hit = cachedRes.rows[0];
        const saved = await upsertInsightRecord(findingId, {
          cache_key: cacheKey,
          provider: hit.provider,
          model: hit.model,
          status: 'Completed',
          explanation: hit.explanation,
          why_dangerous: hit.why_dangerous,
          attack_scenario: hit.attack_scenario,
          impact: hit.impact,
          fixed_code: hit.fixed_code,
          fix_rationale: hit.fix_rationale,
          error_message: null,
        });
        return { insight: saved, cached: true };
      }
    }

    if (!isAiConfigured()) {
      const saved = await upsertInsightRecord(findingId, {
        cache_key: cacheKey,
        provider: providerCfg.provider,
        model: providerCfg.model,
        status: 'Failed',
        error_message: `AI provider "${providerCfg.provider}" API key is not configured.`,
      });
      return { insight: saved, cached: false };
    }

    try {
      const { systemPrompt, userPrompt } = buildPrompts(
        finding,
        redactedMessage,
        redactedSnippet
      );
      const { validated, usedModel } = await callProviderWithRetry(
        systemPrompt,
        userPrompt,
        providerCfg
      );

      const saved = await upsertInsightRecord(findingId, {
        cache_key: cacheKey,
        provider: providerCfg.provider,
        model: usedModel,
        status: 'Completed',
        explanation: validated.explanation,
        why_dangerous: validated.why_dangerous,
        attack_scenario: validated.attack_scenario,
        impact: validated.impact,
        fixed_code: validated.fixed_code,
        fix_rationale: validated.fix_rationale,
        error_message: null,
      });

      return { insight: saved, cached: false };
    } catch (err) {
      const saved = await upsertInsightRecord(findingId, {
        cache_key: cacheKey,
        provider: providerCfg.provider,
        model: providerCfg.model,
        status: 'Failed',
        error_message: err.message.slice(0, 800),
      });
      return { insight: saved, cached: false };
    }
  })();

  inflightByFinding.set(findingId, work);
  try {
    return await work;
  } finally {
    inflightByFinding.delete(findingId);
  }
}

async function getStoredInsight(findingId) {
  const res = await pool.query('SELECT * FROM ai_insights WHERE finding_id = $1', [
    findingId,
  ]);
  return res.rows[0] || null;
}

/**
 * Sequentially enriches findings after a scan completes to stay friendly to free-tier rate limits.
 */
async function enrichScanFindings(findingIds) {
  if (!isAiConfigured()) {
    return;
  }

  for (const id of findingIds) {
    await generateOrGetInsight(id, { force: false });
    await sleep(400);
  }
}

module.exports = {
  aiOutputSchema,
  buildPrompts,
  extractJsonObject,
  generateOrGetInsight,
  getStoredInsight,
  enrichScanFindings,
  isAiConfigured,
  computeCacheKey,
};
