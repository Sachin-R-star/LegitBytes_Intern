const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const toInt = (val, fallback) => {
  const parsed = Number.parseInt(val, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const config = {
  port: toInt(process.env.PORT, 4000),
  databaseUrl:
    process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/codescan',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:3000',

  maxUploadBytes: toInt(process.env.MAX_UPLOAD_MB, 25) * 1024 * 1024,
  maxExtractedBytes: toInt(process.env.MAX_EXTRACTED_MB, 100) * 1024 * 1024,
  maxExtractedFiles: toInt(process.env.MAX_EXTRACTED_FILES, 5000),
  scanTimeoutMs: toInt(process.env.SCAN_TIMEOUT_MS, 120000),

  semgrepBin: process.env.SEMGREP_BIN || 'semgrep',
  semgrepConfig: (process.env.SEMGREP_CONFIG || 'p/javascript p/nodejs').trim(),

  aiProvider: (process.env.AI_PROVIDER || 'gemini').toLowerCase(),
  aiAutoEnrich: (process.env.AI_AUTO_ENRICH || 'true').toLowerCase() !== 'false',
  aiTimeoutMs: toInt(process.env.AI_TIMEOUT_MS, 25000),
  aiMaxRetries: toInt(process.env.AI_MAX_RETRIES, 3),

  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',

  openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
  openrouterModel:
    process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct:free',
  openrouterSiteUrl: process.env.OPENROUTER_SITE_URL || 'http://localhost:3000',
  openrouterAppName: process.env.OPENROUTER_APP_NAME || 'CodeScan',
};

module.exports = config;
