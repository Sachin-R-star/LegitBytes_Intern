const express = require('express');
const { pool } = require('../db/pool');

const router = express.Router();

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: 'Invalid scan ID.' });
    }

    const scanRes = await pool.query(
      `SELECT s.*, p.name AS project_name
       FROM scans s
       JOIN projects p ON p.id = s.project_id
       WHERE s.id = $1`,
      [id]
    );

    if (scanRes.rows.length === 0) {
      return res.status(404).json({ error: 'Scan not found.' });
    }

    const severityRes = await pool.query(
      `SELECT severity, COUNT(*)::int AS count
       FROM findings
       WHERE scan_id = $1
       GROUP BY severity`,
      [id]
    );

    const severityCounts = { Error: 0, Warning: 0, Info: 0 };
    for (const row of severityRes.rows) {
      severityCounts[row.severity] = Number(row.count);
    }

    return res.json({
      scan: scanRes.rows[0],
      severity_counts: severityCounts,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/findings', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: 'Invalid scan ID.' });
    }

    const scanExists = await pool.query('SELECT id FROM scans WHERE id = $1', [id]);
    if (scanExists.rows.length === 0) {
      return res.status(404).json({ error: 'Scan not found.' });
    }

    const conditions = ['f.scan_id = $1'];
    const params = [id];

    if (req.query.severity && ['Error', 'Warning', 'Info'].includes(req.query.severity)) {
      params.push(req.query.severity);
      conditions.push(`f.severity = $${params.length}`);
    }

    if (req.query.status && ['Open', 'Resolved', 'Ignored'].includes(req.query.status)) {
      params.push(req.query.status);
      conditions.push(`f.status = $${params.length}`);
    }

    if (req.query.file && String(req.query.file).trim()) {
      params.push(`%${String(req.query.file).trim().toLowerCase()}%`);
      conditions.push(`LOWER(f.file_path) LIKE $${params.length}`);
    }

    const queryText = `
      SELECT f.*,
             ai.status AS ai_status,
             ai.provider AS ai_provider,
             ai.model AS ai_model,
             ai.explanation AS ai_explanation,
             ai.why_dangerous,
             ai.attack_scenario,
             ai.impact,
             ai.fixed_code AS ai_suggested_fix,
             ai.fix_rationale,
             ai.error_message AS ai_error
      FROM findings f
      LEFT JOIN ai_insights ai ON ai.finding_id = f.id
      WHERE ${conditions.join(' AND ')}
      ORDER BY
        CASE f.severity
          WHEN 'Error' THEN 1
          WHEN 'Warning' THEN 2
          ELSE 3
        END,
        f.file_path ASC,
        f.line_number ASC
    `;

    const findingsRes = await pool.query(queryText, params);
    return res.json({ findings: findingsRes.rows });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
