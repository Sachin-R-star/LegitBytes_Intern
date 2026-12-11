const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const AdmZip = require('adm-zip');

const { safeExtractZip, ZipSecurityError } = require('../src/utils/zipExtract');
const { redactSecrets, REDACTION_TOKEN } = require('../src/utils/secretRedactor');
const { extractJsonObject, aiOutputSchema } = require('../src/services/aiService');
const { normalizeSemgrepFindings } = require('../src/services/semgrepService');

test('safeExtractZip extracts normal files and skips node_modules', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'codescan-zip-'));
  try {
    const zip = new AdmZip();
    zip.addFile('src/index.js', Buffer.from('console.log("ok");'));
    zip.addFile('node_modules/pkg/index.js', Buffer.from('module.exports = {};'));
    const zipPath = path.join(tmpRoot, 'sample.zip');
    zip.writeZip(zipPath);

    const outDir = path.join(tmpRoot, 'out');
    const result = safeExtractZip(zipPath, outDir);

    assert.equal(result.extractedCount, 1);
    assert.equal(fs.existsSync(path.join(outDir, 'src/index.js')), true);
    assert.equal(fs.existsSync(path.join(outDir, 'node_modules/pkg/index.js')), false);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('safeExtractZip blocks zip-slip path traversal', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'codescan-slip-'));
  try {
    const zip = new AdmZip();
    zip.addFile('escape.txt', Buffer.from('pwned'));
    zip.getEntries()[0].entryName = '../../escape.txt';
    const zipPath = path.join(tmpRoot, 'evil.zip');
    zip.writeZip(zipPath);

    assert.throws(
      () => safeExtractZip(zipPath, path.join(tmpRoot, 'out')),
      ZipSecurityError
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('safeExtractZip enforces maxExtractedBytes limit', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'codescan-bomb-'));
  try {
    const zip = new AdmZip();
    zip.addFile('big.txt', Buffer.alloc(2048, 'a'));
    const zipPath = path.join(tmpRoot, 'big.zip');
    zip.writeZip(zipPath);

    assert.throws(
      () => safeExtractZip(zipPath, path.join(tmpRoot, 'out'), { maxExtractedBytes: 1024 }),
      ZipSecurityError
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('redactSecrets strips API keys, JWTs, DB URLs, and hardcoded passwords', () => {
  const input = [
    'const dbUrl = "postgresql://admin:superSecret99@db.internal:5432/prod";',
    'const awsKey = "AKIAIOSFODNN7EXAMPLE";',
    'const geminiKey = "AIzaSyD-1234567890abcdefghijklmnopqrstuvw";',
    'const password = "myPlaintextPassword123";',
    'const token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U";',
  ].join('\n');

  const { redactedText, redactedCount } = redactSecrets(input);
  assert.ok(redactedCount >= 5);
  assert.equal(redactedText.includes('superSecret99'), false);
  assert.equal(redactedText.includes('AKIAIOSFODNN7EXAMPLE'), false);
  assert.equal(redactedText.includes('AIzaSyD-1234567890abcdefghijklmnopqrstuvw'), false);
  assert.equal(redactedText.includes('myPlaintextPassword123'), false);
  assert.equal(redactedText.includes('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'), false);
  assert.equal(redactedText.includes(REDACTION_TOKEN), true);
});

test('extractJsonObject and aiOutputSchema parse fenced JSON and reject incomplete payloads', () => {
  const fenced = [
    '```json',
    JSON.stringify({
      explanation: 'User input is concatenated directly into a SQL query string.',
      why_dangerous: 'Attackers can alter SQL syntax to read or modify arbitrary rows.',
      attack_scenario: 'Passing "\' OR 1=1 --" in the query parameter dumps the users table.',
      impact: 'Unauthorized database read/write and potential full data breach.',
      fixed_code: 'db.query("SELECT * FROM users WHERE id = $1", [req.query.id]);',
      fix_rationale: 'Parameterized placeholders separate SQL structure from user-supplied values.',
    }),
    '```',
  ].join('\n');

  const parsed = aiOutputSchema.parse(extractJsonObject(fenced));
  assert.match(parsed.fixed_code, /\$1/);

  assert.throws(() => aiOutputSchema.parse({ explanation: 'short' }));
});

test('normalizeSemgrepFindings maps severities and extracts surrounding code context', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codescan-norm-'));
  try {
    const filePath = path.join(tmpDir, 'routes.js');
    fs.writeFileSync(
      filePath,
      ['line1', 'line2', 'line3', 'db.query(`SELECT * FROM u WHERE id=${id}`)', 'line5'].join(
        '\n'
      )
    );

    const normalized = normalizeSemgrepFindings(
      {
        results: [
          {
            check_id: 'nodejs.security.sql-injection',
            path: filePath,
            start: { line: 4 },
            end: { line: 4 },
            extra: {
              severity: 'ERROR',
              message: 'Unsanitized SQL query.',
              metadata: { cwe: ['CWE-89: SQL Injection'] },
            },
          },
        ],
      },
      tmpDir
    );

    assert.equal(normalized.length, 1);
    assert.equal(normalized[0].severity, 'Error');
    assert.equal(normalized[0].filePath, 'routes.js');
    assert.equal(normalized[0].lineNumber, 4);
    assert.match(normalized[0].title, /Sql Injection \(CWE-89\)/);
    assert.match(normalized[0].codeSnippet, /SELECT \* FROM u/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
