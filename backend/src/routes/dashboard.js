const express = require('express');
const { pool } = require('../db/pool');

const router = express.Router();

router.get('/stats', async (_req, res, next) => {
  try {
    const [
      projectCountRes,
      scansRes,
      findingsSeverityRes,
      findingsStatusRes,
      recentScansRes,
      recentFindingsRes,
    ] = await Promise.all([
      pool.query('SELECT COUNT(*)::int AS count FROM projects'),
      pool.query('SELECT status, COUNT(*)::int AS count FROM scans GROUP BY status'),
      pool.query('SELECT severity, COUNT(*)::int AS count FROM findings GROUP BY severity'),
      pool.query('SELECT status, COUNT(*)::int AS count FROM findings GROUP BY status'),
      pool.query(
        `SELECT s.id, s.project_id, p.name AS project_name, s.status,
                s.original_filename, s.findings_count, s.error_message,
                s.created_at, s.started_at, s.completed_at
         FROM scans s
         JOIN projects p ON p.id = s.project_id
         ORDER BY s.created_at DESC
         LIMIT 8`
      ),
      pool.query(
        `SELECT f.*, p.name AS project_name,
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
         JOIN projects p ON p.id = f.project_id
         LEFT JOIN ai_insights ai ON ai.finding_id = f.id
         ORDER BY f.created_at DESC,
                  CASE f.severity
                    WHEN 'Error' THEN 1
                    WHEN 'Warning' THEN 2
                    ELSE 3
                  END
         LIMIT 50`
      ),
    ]);

    const scanCounts = { Pending: 0, Running: 0, Completed: 0, Failed: 0 };
    for (const row of scansRes.rows) {
      scanCounts[row.status] = Number(row.count);
    }

    const severityBreakdown = { Error: 0, Warning: 0, Info: 0 };
    for (const row of findingsSeverityRes.rows) {
      severityBreakdown[row.severity] = Number(row.count);
    }

    const statusBreakdown = { Open: 0, Resolved: 0, Ignored: 0 };
    for (const row of findingsStatusRes.rows) {
      statusBreakdown[row.status] = Number(row.count);
    }

    const totalScans =
      scanCounts.Pending +
      scanCounts.Running +
      scanCounts.Completed +
      scanCounts.Failed;

    const totalVulnerabilities =
      severityBreakdown.Error + severityBreakdown.Warning + severityBreakdown.Info;

    return res.json({
      totals: {
        projects: Number(projectCountRes.rows[0]?.count || 0),
        scans: totalScans,
        completed_scans: scanCounts.Completed,
        failed_scans: scanCounts.Failed,
        active_scans: scanCounts.Pending + scanCounts.Running,
        vulnerabilities: totalVulnerabilities,
        open_vulnerabilities: statusBreakdown.Open,
      },
      severity_breakdown: severityBreakdown,
      status_breakdown: statusBreakdown,
      recent_scans: recentScansRes.rows,
      recent_findings: recentFindingsRes.rows,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
