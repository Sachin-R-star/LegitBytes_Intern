const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const request = require('supertest');
const { newDb } = require('pg-mem');

const { setPool } = require('../src/db/pool');
const { createApp } = require('../src/app');
const config = require('../src/config');

function createInMemoryPool() {
  const db = newDb();
  const schemaSql = fs.readFileSync(
    path.resolve(__dirname, '../db/schema.sql'),
    'utf8'
  );
  db.public.none(schemaSql);
  const { Pool } = db.adapters.createPg();
  return new Pool();
}

test('Projects, scans, findings, dashboard stats, and cached AI endpoints work end-to-end', async () => {
  const memPool = createInMemoryPool();
  setPool(memPool);

  const app = createApp();

  // 1. Create project
  const createRes = await request(app)
    .post('/api/projects')
    .send({ name: 'payments-api', description: 'Internal Node service' })
    .expect(201);

  const projectId = createRes.body.project.id;
  assert.equal(createRes.body.project.name, 'payments-api');

  // 2. List projects
  const listRes = await request(app).get('/api/projects').expect(200);
  assert.equal(listRes.body.projects.length, 1);

  // 3. Seed a completed scan and finding directly to test scan/finding/AI endpoints
  const scanId = crypto.randomUUID();
  const findingId = crypto.randomUUID();

  await memPool.query(
    `INSERT INTO scans (id, project_id, status, original_filename, file_size_bytes, findings_count)
     VALUES ($1, $2, 'Completed', 'payments.zip', 1024, 1)`,
    [scanId, projectId]
  );

  await memPool.query(
    `INSERT INTO findings (
       id, scan_id, project_id, rule_id, title, severity,
       file_path, line_number, end_line, description, code_snippet,
       snippet_start_line, status, fingerprint
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'Open',$13)`,
    [
      findingId,
      scanId,
      projectId,
      'nodejs.security.command-injection-exec',
      'Command Injection Exec (CWE-78)',
      'Error',
      'src/routes/ping.js',
      12,
      12,
      'User input passed to exec().',
      'exec("ping -c 1 " + req.query.host);',
      10,
      'fp-123',
    ]
  );

  // 4. Project detail with scan history
  const projDetail = await request(app).get(`/api/projects/${projectId}`).expect(200);
  assert.equal(projDetail.body.scans.length, 1);

  // 5. Scan status & findings filter
  const scanRes = await request(app).get(`/api/scans/${scanId}`).expect(200);
  assert.equal(scanRes.body.severity_counts.Error, 1);

  const findingsRes = await request(app)
    .get(`/api/scans/${scanId}/findings?severity=Error&file=ping`)
    .expect(200);
  assert.equal(findingsRes.body.findings.length, 1);

  // 6. Update finding status
  const patchRes = await request(app)
    .patch(`/api/findings/${findingId}`)
    .send({ status: 'Resolved' })
    .expect(200);
  assert.equal(patchRes.body.finding.status, 'Resolved');

  // 7. AI explain + cache reuse across /fix
  const prevKey = config.geminiApiKey;
  const prevProvider = config.aiProvider;
  const prevFetch = global.fetch;

  let fetchCalls = 0;
  config.aiProvider = 'gemini';
  config.geminiApiKey = 'test-gemini-key-12345';
  global.fetch = async () => {
    fetchCalls += 1;
    return {
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    explanation: 'The endpoint passes raw user input to a shell command.',
                    why_dangerous: 'Shell metacharacters allow arbitrary command execution.',
                    attack_scenario: 'An attacker supplies "; cat /etc/passwd" as the host query.',
                    impact: 'Remote code execution on the application server.',
                    fixed_code: 'execFile("ping", ["-c", "1", host]);',
                    fix_rationale: 'execFile bypasses shell interpolation by passing arguments as an array.',
                  }),
                },
              ],
            },
          },
        ],
      }),
    };
  };

  try {
    const explainRes = await request(app)
      .post(`/api/findings/${findingId}/ai/explain`)
      .expect(200);
    assert.equal(explainRes.body.cached, false);
    assert.match(explainRes.body.explanation, /shell command/i);

    // Calling /fix should reuse the cached DB record and not invoke fetch again
    const fixRes = await request(app)
      .post(`/api/findings/${findingId}/ai/fix`)
      .expect(200);
    assert.equal(fixRes.body.cached, true);
    assert.match(fixRes.body.fixed_code, /execFile/);
    assert.equal(fetchCalls, 1);

    const storedAi = await request(app)
      .get(`/api/findings/${findingId}/ai`)
      .expect(200);
    assert.equal(storedAi.body.insight.status, 'Completed');
  } finally {
    config.geminiApiKey = prevKey;
    config.aiProvider = prevProvider;
    global.fetch = prevFetch;
  }

  // 8. Dashboard stats
  const statsRes = await request(app).get('/api/dashboard/stats').expect(200);
  assert.equal(statsRes.body.totals.projects, 1);
  assert.equal(statsRes.body.totals.completed_scans, 1);
  assert.equal(statsRes.body.totals.vulnerabilities, 1);
  assert.equal(statsRes.body.severity_breakdown.Error, 1);
});
