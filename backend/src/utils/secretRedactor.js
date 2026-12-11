const REDACTION_TOKEN = '[REDACTED_SECRET]';

const SECRET_PATTERNS = [
  // PEM private keys
  {
    regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    replace: () => `-----BEGIN PRIVATE KEY-----\n${REDACTION_TOKEN}\n-----END PRIVATE KEY-----`,
  },
  // Connection strings with embedded password (e.g. postgres://user:pass@host)
  {
    regex: /\b((?:postgres|postgresql|mysql|mongodb(?:\+srv)?|redis|amqps?):\/\/[^:\s/'"]+):([^@\s/'"]+)@/gi,
    replace: (_, prefix) => `${prefix}:${REDACTION_TOKEN}@`,
  },
  // AWS access key IDs
  {
    regex: /\bAKIA[0-9A-Z]{16}\b/g,
    replace: () => REDACTION_TOKEN,
  },
  // Google API keys
  {
    regex: /\bAIza[0-9A-Za-z_-]{30,45}\b/g,
    replace: () => REDACTION_TOKEN,
  },
  // GitHub tokens
  {
    regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
    replace: () => REDACTION_TOKEN,
  },
  // OpenAI / OpenRouter / Stripe-style sk- keys
  {
    regex: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b|\bsk-(?:or-v1-|proj-)?[A-Za-z0-9_-]{20,}\b/g,
    replace: () => REDACTION_TOKEN,
  },
  // Slack tokens
  {
    regex: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g,
    replace: () => REDACTION_TOKEN,
  },
  // JWTs
  {
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    replace: () => REDACTION_TOKEN,
  },
  // Bearer tokens
  {
    regex: /\b(Bearer\s+)[A-Za-z0-9._~+/-]{12,}=*/gi,
    replace: (_, prefix) => `${prefix}${REDACTION_TOKEN}`,
  },
  // Generic secret/password/token/key string literals in JS/TS/JSON/env
  {
    regex: /(\b(?:password|passwd|pwd|secret|api_?key|apikey|token|access_?token|auth_?token|refresh_?token|private_?key|jwt_?secret|client_?secret|signing_?key|db_?pass(?:word)?|encryption_?key)\b\s*[:=]\s*)(['"`])([^'"`\n]{4,})\2/gi,
    replace: (_, lhs, quote) => `${lhs}${quote}${REDACTION_TOKEN}${quote}`,
  },
];

/**
 * Strips credentials, tokens, and API keys before code snippets are sent to an external LLM.
 */
function redactSecrets(input) {
  if (!input || typeof input !== 'string') {
    return { redactedText: '', redactedCount: 0 };
  }

  let text = input;
  let redactedCount = 0;

  for (const { regex, replace } of SECRET_PATTERNS) {
    text = text.replace(regex, (...args) => {
      redactedCount += 1;
      return replace(...args);
    });
  }

  return { redactedText: text, redactedCount };
}

module.exports = { redactSecrets, REDACTION_TOKEN };
