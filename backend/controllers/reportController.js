const db = require('../config/db');
const { generateTaxPdf } = require('../services/pdfService');
const { readSnapshot } = require('../services/salaryTax');
const jwt = require('jsonwebtoken');

function shareSecret() {
  return process.env.REPORT_SHARE_SECRET || process.env.JWT_SECRET;
}

function reportId(req) {
  const id = Number(req.params.id);
  return /^[1-9]\d*$/.test(req.params.id) && Number.isSafeInteger(id) ? id : null;
}

async function loadSnapshot(id, userId, res) {
  const { rows } = await db.query(
    'SELECT * FROM transactions WHERE id=$1 AND user_id=$2',
    [id, userId]
  );
  if (!rows.length) {
    res.status(404).json({ error: 'Report not found.' });
    return null;
  }
  const snapshot = readSnapshot(rows[0].tax_snapshot);
  if (!snapshot) {
    res.status(409).json({ error: 'Legacy or unsupported estimate. Recalculate and save before reporting.' });
  }
  return snapshot;
}

async function sendReport(id, userId, res) {
  try {
    const snapshot = await loadSnapshot(id, userId, res);
    if (!snapshot) return;
    const pdf = await generateTaxPdf({ ...snapshot, ...snapshot.usedVariables });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="report.pdf"');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(pdf);
  } catch {
    res.status(500).json({ error: 'Unable to generate the report.' });
  }
}

exports.downloadReport = (req, res) => {
  const id = reportId(req);
  if (!id) return res.status(400).json({ error: 'Invalid report id.' });
  return sendReport(id, req.user.id, res);
};

// Explicit, expiring links remain available for existing API clients. Neither
// saving a calculation nor downloading its PDF creates a link.
exports.createShareLink = async (req, res) => {
  const id = reportId(req);
  if (!id) return res.status(400).json({ error: 'Invalid report id.' });
  try {
    if (!await loadSnapshot(id, req.user.id, res)) return;
    const expiresIn = process.env.REPORT_SHARE_EXPIRES_IN || '7d';
    const token = jwt.sign(
      { reportId: id, userId: req.user.id, purpose: 'report-share' },
      shareSecret(),
      { expiresIn }
    );
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ url: `${baseUrl}/api/reports/${id}/public/${token}/download`, expiresIn });
  } catch {
    res.status(500).json({ error: 'Unable to create report share link.' });
  }
};

exports.downloadPublicReport = (req, res) => {
  const id = reportId(req);
  if (!id) return res.status(400).json({ error: 'Invalid report id.' });
  let payload;
  try {
    payload = jwt.verify(req.params.token, shareSecret());
  } catch {
    return res.status(403).json({ error: 'Report share link is invalid or expired.' });
  }
  if (payload?.purpose !== 'report-share' || Number(payload.reportId) !== id || !payload.userId) {
    return res.status(403).json({ error: 'Invalid report share link.' });
  }
  return sendReport(id, payload.userId, res);
};
