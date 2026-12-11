const express = require('express');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const app = express();
app.use(express.json());

// Hardcoded credential (CWE-798) - intentionally insecure for scanner demo
const jwtSecret = 'dev-signing-secret-do-not-use-94821';
const stripeKey = 'sk_test_51ExampleDemoKey0000000000000000';

// Mock DB client
const db = {
  query: async (sql) => ({ rows: [], sql }),
};

// SQL injection via template literal (CWE-89)
app.get('/users', async (req, res) => {
  const email = req.query.email || '';
  const result = await db.query(`SELECT id, email FROM users WHERE email = '${email}'`);
  res.json(result.rows);
});

// OS command injection (CWE-78)
app.get('/diagnostics/ping', (req, res) => {
  const host = req.query.host || '127.0.0.1';
  exec(`ping -c 1 ${host}`, (err, stdout) => {
    if (err) return res.status(500).json({ error: 'Ping failed' });
    return res.json({ output: stdout });
  });
});

// Path traversal (CWE-22)
app.get('/files', (req, res) => {
  const filename = req.query.name || 'readme.txt';
  const content = fs.readFileSync(path.join(__dirname, 'public', filename), 'utf8');
  res.send(content);
});

// Dynamic code evaluation (CWE-95)
app.post('/calculate', (req, res) => {
  const expression = String(req.body.expr || '1+1');
  const result = eval(expression);
  res.json({ result });
});

// Weak PRNG for reset tokens (CWE-338)
app.post('/reset-token', (_req, res) => {
  const token = Math.random().toString(36).slice(2);
  res.json({ token, issuer: jwtSecret.slice(0, 3), keyLoaded: Boolean(stripeKey) });
});

module.exports = app;
