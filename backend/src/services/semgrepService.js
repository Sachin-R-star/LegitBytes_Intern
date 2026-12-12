const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const config = require('../config');

const SEVERITY_MAP = {
  ERROR: 'Error',
  WARNING: 'Warning',
  INFO: 'Info',
};

function formatRuleTitle(checkId, extra = {}) {
  const shortName = checkId.split('.').pop() || checkId;
  const cleaned = shortName
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();

  if (extra.metadata && Array.isArray(extra.metadata.cwe) && extra.metadata.cwe[0]) {
    const cweCode = String(extra.metadata.cwe[0]).split(':')[0].trim();
    if (cweCode && !cleaned.includes(cweCode)) {
      return `${cleaned} (${cweCode})`;
    }
  }
  return cleaned || checkId;
}

function readCodeContext(projectDir, relativeFilePath, startLine, endLine, contextRadius = 5) {
  const fullPath = path.resolve(projectDir, relativeFilePath);
  if (!fullPath.startsWith(path.resolve(projectDir) + path.sep)) {
    return { snippet: '', snippetStartLine: startLine };
  }

  try {
    const raw = fs.readFileSync(fullPath, 'utf8');
    const lines = raw.split(/\r?\n/);
    const from = Math.max(1, startLine - contextRadius);
    const to = Math.min(lines.length, Math.max(endLine, startLine) + contextRadius);
    const snippet = lines.slice(from - 1, to).join('\n');
    return { snippet, snippetStartLine: from };
  } catch {
    return { snippet: '', snippetStartLine: startLine };
  }
}

function buildConfigArgs(semgrepConfig) {
  const tokens = semgrepConfig
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    return ['--config', 'p/javascript'];
  }

  const backendRoot = path.resolve(__dirname, '../..');
  const args = [];
  for (const token of tokens) {
    const resolved =
      token.startsWith('./') || token.startsWith('../')
        ? path.resolve(backendRoot, token)
        : token;
    args.push('--config', resolved);
  }
  return args;
}

function runSemgrepCli(targetDir, options = {}) {
  const semgrepBin = options.semgrepBin || config.semgrepBin;
  const semgrepConfig = options.semgrepConfig || config.semgrepConfig;
  const timeoutMs = options.timeoutMs || config.scanTimeoutMs;

  const args = [
    'scan',
    '--json',
    '-j',
    '1',
    '--no-git-ignore',
    '--exclude',
    'node_modules',
    '--exclude',
    '.git',
    ...buildConfigArgs(semgrepConfig),
    targetDir,
  ];

  return new Promise((resolve, reject) => {
    const child = spawn(semgrepBin, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        SEMGREP_SEND_METRICS: 'off',
        SEMGREP_ENABLE_VERSION_CHECK: '0',
      },
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      if (err.code === 'ENOENT') {
        reject(
          new Error(
            `Semgrep CLI binary "${semgrepBin}" was not found. Install Semgrep or set SEMGREP_BIN in .env.`
          )
        );
        return;
      }
      reject(err);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        reject(new Error(`Semgrep scan timed out after ${timeoutMs / 1000}s.`));
        return;
      }

      if (!stdout.trim()) {
        reject(
          new Error(
            `Semgrep exited with code ${code} and produced no JSON output. ${stderr.trim()}`.trim()
          )
        );
        return;
      }

      let parsed;
      try {
        parsed = JSON.parse(stdout);
      } catch (parseErr) {
        reject(
          new Error(
            `Failed to parse Semgrep JSON output (exit ${code}): ${parseErr.message}`
          )
        );
        return;
      }

      // Semgrep exit code >= 2 indicates fatal configuration/CLI failure when no results exist
      if (code >= 2 && (!Array.isArray(parsed.results) || parsed.results.length === 0)) {
        const errorText =
          (parsed.errors && parsed.errors[0] && parsed.errors[0].message) ||
          stderr.trim() ||
          `Semgrep failed with exit code ${code}`;
        reject(new Error(errorText));
        return;
      }

      resolve(parsed);
    });
  });
}

function normalizeSemgrepFindings(semgrepOutput, targetDir) {
  const results = Array.isArray(semgrepOutput?.results) ? semgrepOutput.results : [];
  const resolvedBase = path.resolve(targetDir);

  return results.map((item) => {
    const rawPath = item.path || '';
    const relPath = path.isAbsolute(rawPath)
      ? path.relative(resolvedBase, rawPath)
      : rawPath;
    const cleanPath = relPath.replace(/\\/g, '/');

    const startLine = Math.max(1, Number(item.start?.line) || 1);
    const endLine = Math.max(startLine, Number(item.end?.line) || startLine);
    const ruleId = item.check_id || 'semgrep.unknown-rule';
    const rawSeverity = String(item.extra?.severity || 'WARNING').toUpperCase();
    const severity = SEVERITY_MAP[rawSeverity] || 'Warning';
    const description = item.extra?.message || 'Potential security issue detected by Semgrep.';
    const title = formatRuleTitle(ruleId, item.extra);

    const { snippet, snippetStartLine } = readCodeContext(
      resolvedBase,
      cleanPath,
      startLine,
      endLine
    );

    const fallbackSnippet = item.extra?.lines || '';
    const codeSnippet = snippet || fallbackSnippet;

    const fingerprint = crypto
      .createHash('sha256')
      .update(`${ruleId}|${cleanPath}|${startLine}|${codeSnippet.trim()}`)
      .digest('hex');

    return {
      ruleId,
      title,
      severity,
      filePath: cleanPath,
      lineNumber: startLine,
      endLine,
      description,
      codeSnippet,
      snippetStartLine,
      fingerprint,
    };
  });
}

module.exports = {
  runSemgrepCli,
  normalizeSemgrepFindings,
  formatRuleTitle,
};
