const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { z } = require('zod');
const config = require('../config');
const { pool } = require('../db/pool');
const { enqueueScan } = require('../services/scanQueue');

const router = express.Router();

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const createProjectSchema = z.object({
  name: z.string().trim().min(2, 'Project name must be at least 2 characters').max(160),
  description: z.string().trim().max(2000).optional().default(''),
});

const uploadRoot = path.resolve(__dirname, '../../tmp/uploads');
fs.mkdirSync(uploadRoot, { recursive: true });

const upload = multer({
  dest: uploadRoot,
  limits: {
    fileSize: config.maxUploadBytes,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedMimes = [
      'application/zip',
      'application/x-zip-compressed',
      'application/octet-stream',
      'multipart/x-zip',
    ];
    if (ext !== '.zip' && !allowedMimes.includes(file.mimetype)) {
      const err = new Error('Only .zip archives are accepted.');
      err.status = 400;
      return cb(err);
    }
    return cb(null, true);
  },
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = createProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid project payload.',
      });
    }

    const id = crypto.randomUUID();
    const result = await pool.query(
      `INSERT INTO projects (id, name, description)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [id, parsed.data.name, parsed.data.description]
    );

    return res.status(201).json({ project: result.rows[0] });
  } catch (err) {
    return next(err);
  }
});

router.get('/', async (_req, res, next) => {
  try {
    const projectsRes = await pool.query(
      `SELECT id, name, description, created_at, updated_at
       FROM projects
       ORDER BY created_at DESC`
    );

    const scansRes = await pool.query(
      `SELECT id, project_id, status, findings_count, created_at
       FROM scans
       ORDER BY created_at DESC`
    );

    const openFindingsRes = await pool.query(
      `SELECT project_id, COUNT(*)::int AS open_count
       FROM findings
       WHERE status = 'Open'
       GROUP BY project_id`
    );

    const openMap = new Map(
      openFindingsRes.rows.map((r) => [r.project_id, Number(r.open_count)])
    );

    const scansByProject = new Map();
    for (const s of scansRes.rows) {
      if (!scansByProject.has(s.project_id)) {
        scansByProject.set(s.project_id, []);
      }
      scansByProject.get(s.project_id).push(s);
    }

    const projects = projectsRes.rows.map((p) => {
      const projectScans = scansByProject.get(p.id) || [];
      const latest = projectScans[0] || null;
      return {
        ...p,
        scan_count: projectScans.length,
        latest_scan_status: latest ? latest.status : null,
        latest_scan_at: latest ? latest.created_at : null,
        open_findings_count: openMap.get(p.id) || 0,
      };
    });

    return res.json({ projects });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const projectRes = await pool.query('SELECT * FROM projects WHERE id = $1', [id]);
    if (projectRes.rows.length === 0) {
      return res.status(404).json({ error: 'Project not found.' });
    }

    const scansRes = await pool.query(
      `SELECT *
       FROM scans
       WHERE project_id = $1
       ORDER BY created_at DESC`,
      [id]
    );

    return res.json({
      project: projectRes.rows[0],
      scans: scansRes.rows,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/scans', upload.single('file'), async (req, res, next) => {
  const uploadedFile = req.file;
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      if (uploadedFile) fs.rmSync(uploadedFile.path, { force: true });
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    if (!uploadedFile) {
      return res.status(400).json({ error: 'A .zip file field named "file" is required.' });
    }

    const projectRes = await pool.query('SELECT id FROM projects WHERE id = $1', [id]);
    if (projectRes.rows.length === 0) {
      fs.rmSync(uploadedFile.path, { force: true });
      return res.status(404).json({ error: 'Project not found.' });
    }

    const scanId = crypto.randomUUID();
    const semgrepCfg =
      typeof req.body?.semgrep_config === 'string' && req.body.semgrep_config.trim()
        ? req.body.semgrep_config.trim()
        : config.semgrepConfig;

    const scanRes = await pool.query(
      `INSERT INTO scans (
         id, project_id, status, original_filename, file_size_bytes, semgrep_config
       ) VALUES ($1, $2, 'Pending', $3, $4, $5)
       RETURNING *`,
      [
        scanId,
        id,
        uploadedFile.originalname || 'project.zip',
        uploadedFile.size,
        semgrepCfg,
      ]
    );

    const workspaceRoot = path.resolve(__dirname, '../../tmp/workspaces');
    fs.mkdirSync(workspaceRoot, { recursive: true });
    enqueueScan(scanId, uploadedFile.path, workspaceRoot);

    return res.status(202).json({ scan: scanRes.rows[0] });
  } catch (err) {
    if (uploadedFile) {
      fs.rmSync(uploadedFile.path, { force: true });
    }
    return next(err);
  }
});

module.exports = router;
