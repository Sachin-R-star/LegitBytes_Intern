const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../config');
const { pool } = require('../db/pool');
const { safeExtractZip } = require('../utils/zipExtract');
const { runSemgrepCli, normalizeSemgrepFindings } = require('./semgrepService');
const { enrichScanFindings } = require('./aiService');

/**
 * Queues a scan job on the next event-loop tick so HTTP upload handlers never block.
 */
function enqueueScan(scanId, zipPath, workspaceRoot) {
  setImmediate(() => {
    processScanJob(scanId, zipPath, workspaceRoot).catch((err) => {
      console.error(`[scanQueue] Unhandled error for scan ${scanId}:`, err);
    });
  });
}

async function processScanJob(scanId, zipPath, workspaceRoot) {
  const extractDir = path.join(workspaceRoot, `scan-${scanId}`);

  try {
    const scanUpdate = await pool.query(
      `UPDATE scans
       SET status = 'Running', started_at = NOW()
       WHERE id = $1
       RETURNING id, project_id, semgrep_config`,
      [scanId]
    );

    if (scanUpdate.rows.length === 0) {
      return;
    }

    const scan = scanUpdate.rows[0];

    safeExtractZip(zipPath, extractDir, {
      maxExtractedBytes: config.maxExtractedBytes,
      maxExtractedFiles: config.maxExtractedFiles,
    });

    const semgrepOutput = await runSemgrepCli(extractDir, {
      semgrepConfig: scan.semgrep_config,
    });

    const findings = normalizeSemgrepFindings(semgrepOutput, extractDir);

    const client = await pool.connect();
    const insertedFindingIds = [];
    try {
      await client.query('BEGIN');

      for (const finding of findings) {
        const findingId = crypto.randomUUID();
        insertedFindingIds.push(findingId);

        await client.query(
          `INSERT INTO findings (
             id, scan_id, project_id, rule_id, title, severity,
             file_path, line_number, end_line, description,
             code_snippet, snippet_start_line, status, fingerprint
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'Open',$13)`,
          [
            findingId,
            scan.id,
            scan.project_id,
            finding.ruleId,
            finding.title,
            finding.severity,
            finding.filePath,
            finding.lineNumber,
            finding.endLine,
            finding.description,
            finding.codeSnippet,
            finding.snippetStartLine,
            finding.fingerprint,
          ]
        );
      }

      await client.query(
        `UPDATE scans
         SET status = 'Completed',
             findings_count = $2,
             completed_at = NOW(),
             error_message = NULL
         WHERE id = $1`,
        [scan.id, findings.length]
      );

      await client.query('COMMIT');
    } catch (dbErr) {
      await client.query('ROLLBACK');
      throw dbErr;
    } finally {
      client.release();
    }

    // Trigger non-blocking AI enrichment after the scan is marked Completed
    if (config.aiAutoEnrich && insertedFindingIds.length > 0) {
      setImmediate(() => {
        enrichScanFindings(insertedFindingIds).catch((err) => {
          console.error(`[aiEnrich] Background enrichment failed for scan ${scanId}:`, err.message);
        });
      });
    }
  } catch (err) {
    console.error(`[scanQueue] Scan ${scanId} failed:`, err.message);
    await pool
      .query(
        `UPDATE scans
         SET status = 'Failed',
             error_message = $2,
             completed_at = NOW()
         WHERE id = $1`,
        [scanId, err.message.slice(0, 1000)]
      )
      .catch((updateErr) => {
        console.error(`[scanQueue] Failed to update scan ${scanId} failure status:`, updateErr);
      });
  } finally {
    fs.rmSync(zipPath, { force: true });
    fs.rmSync(extractDir, { recursive: true, force: true });
  }
}

module.exports = { enqueueScan, processScanJob };
