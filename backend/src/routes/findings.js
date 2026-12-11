const express = require('express');
const { z } = require('zod');
const { pool } = require('../db/pool');
const { generateOrGetInsight, getStoredInsight } = require('../services/aiService');

const router = express.Router();

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const updateStatusSchema = z.object({
  status: z.enum(['Open', 'Resolved', 'Ignored']),
});

const AI_DISCLAIMER =
  'AI-generated explanation and suggested fix. Review carefully before applying to production code.';

router.patch('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: 'Invalid finding ID.' });
    }

    const parsed = updateStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Status must be one of: Open, Resolved, Ignored.',
      });
    }

    const updated = await pool.query(
      `UPDATE findings
       SET status = $2, updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [id, parsed.data.status]
    );

    if (updated.rows.length === 0) {
      return res.status(404).json({ error: 'Finding not found.' });
    }

    return res.json({ finding: updated.rows[0] });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/ai', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: 'Invalid finding ID.' });
    }

    const findingRes = await pool.query('SELECT id FROM findings WHERE id = $1', [id]);
    if (findingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Finding not found.' });
    }

    const insight = await getStoredInsight(id);
    return res.json({
      finding_id: id,
      insight,
      disclaimer: AI_DISCLAIMER,
    });
  } catch (err) {
    return next(err);
  }
});

async function handleAiGeneration(req, res, next, mode) {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ error: 'Invalid finding ID.' });
    }

    const force = req.query.force === 'true' || req.body?.force === true;
    const result = await generateOrGetInsight(id, { force });
    if (!result) {
      return res.status(404).json({ error: 'Finding not found.' });
    }

    const { insight, cached } = result;
    if (insight.status === 'Failed') {
      return res.status(503).json({
        error: insight.error_message || 'AI explanation unavailable. Please retry.',
        finding_id: id,
        cached: false,
        insight,
        disclaimer: AI_DISCLAIMER,
      });
    }

    const payload = {
      finding_id: id,
      cached,
      insight,
      disclaimer: AI_DISCLAIMER,
    };

    if (mode === 'explain') {
      payload.explanation = insight.explanation;
      payload.why_dangerous = insight.why_dangerous;
      payload.attack_scenario = insight.attack_scenario;
      payload.impact = insight.impact;
    } else if (mode === 'fix') {
      payload.fixed_code = insight.fixed_code;
      payload.fix_rationale = insight.fix_rationale;
    }

    return res.json(payload);
  } catch (err) {
    return next(err);
  }
}

router.post('/:id/ai/explain', (req, res, next) =>
  handleAiGeneration(req, res, next, 'explain')
);

router.post('/:id/ai/fix', (req, res, next) =>
  handleAiGeneration(req, res, next, 'fix')
);

module.exports = router;
