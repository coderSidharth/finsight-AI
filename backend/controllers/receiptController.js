const { uploadsDir, localFilename, clientReceipt, discardUpload } = require('../services/receiptFiles');
const { ReceiptError, isINR, requireINR } = require('../services/receiptInput');
const Receipt = require('../models/receipt');
const { evaluateDocument } = require('../services/documentRuleEngine.js');
const { detectAnomalies } = require('../services/anamolyEngine.js');
const { aggregateFinancials } = require('../services/aggregationEngine.js');

function mapReceiptRowToEngineDocument(row) {
  let items = [];
  try {
    items = Array.isArray(row.items) ? row.items : JSON.parse(row.items || '[]');
  } catch {
    items = [];
  }

  let docDate = row.receipt_date;
  if (docDate instanceof Date) {
    const year = docDate.getFullYear();
    const month = String(docDate.getMonth() + 1).padStart(2, '0');
    const day = String(docDate.getDate()).padStart(2, '0');
    docDate = `${year}-${month}-${day}`;
  } else if (typeof docDate === 'string' && docDate.includes('T')) {
    docDate = docDate.split('T')[0];
  }

  return {
    vendor: row.vendor,
    amount: row.amount,
    document_date: docDate,
    category: row.category,
    document_type: row.document_type || '',
    items,
    confidence_score: row.confidence_score,
    data: {
      amount: row.amount,
      category: row.category,
      document_date: docDate,
      currency: row.currency,
      confidence_score: row.confidence_score,
      items,
      vendor: row.vendor,
    },
  };
}

function canonicalizeCategory(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return null;

  if (raw === 'rent receipt' || raw.includes('rent') || raw.includes('hra')) return 'Rent Receipt';
  if (raw === 'form 16' || raw === 'form16' || raw.includes('form 16') || raw.includes('form16')) return 'Form 16';
  if (raw === 'investment proof' || raw.includes('invest') || raw.includes('80c') || raw.includes('proof')) return 'Investment Proof';
  if (raw === 'medical bills' || raw.includes('medical') || raw.includes('health') || raw.includes('hospital')) return 'Medical Bills';
  if (raw === 'bank statement' || raw.includes('bank') || raw.includes('statement')) return 'Bank Statement';
  if (raw === 'other') return 'Other';

  return null;
}

function normalizeCategory(parsedCategory, selectedCategory) {
  return canonicalizeCategory(selectedCategory) || canonicalizeCategory(parsedCategory) || 'Other';
}

async function uploadReceipt(req, res) {
  const filePath = req.file && req.file.path;

  if (!filePath) {
    return res.status(400).json({ success: false, error: 'No file uploaded' });
  }

  let saved = false;
  try {
    const { parseReceipt } = require('../services/geminiServices.js');
    const data = await parseReceipt(filePath, req.file.mimetype);
    const currency = requireINR(data);
    const { vendor, amount, receipt_date, timestamp, category, items, confidence_score } = data;
    const normalizedCategory = normalizeCategory(category, req.body?.category);

    const parsedDocument = {
      vendor,
      amount,
      currency,
      document_date: receipt_date,
      category: normalizedCategory,
      document_type: 'receipt',
      items,
      confidence_score,
    };

    const existingReceipts = await Receipt.findAll(req.user.id);
    const previousDocuments = existingReceipts.filter(row => isINR(row.currency)).map(mapReceiptRowToEngineDocument);
    const context = {
      historicalAmounts: previousDocuments.map((doc) => doc.amount),
      previousDocuments,
      knownVendors: previousDocuments.map((doc) => doc.vendor),
    };

    const documentAnalysis = evaluateDocument(parsedDocument);
    const anomalyAnalysis = detectAnomalies(parsedDocument, context);

    const currentEngineDocument = {
      classification: documentAnalysis.classification,
      data: {
        ...parsedDocument,
        amount,
        category: normalizedCategory,
        document_date: receipt_date,
        currency,
        confidence_score,
      },
      anomaly: anomalyAnalysis,
    };

    const aggregateDocuments = previousDocuments.map((doc) => ({
      classification: 'unknown',
      data: doc.data,
      anomaly: { risk_score: 0 },
    }));
    aggregateDocuments.push(currentEngineDocument);

    const financialAggregate = aggregateFinancials(aggregateDocuments);

    // OCR uses the absolute path. Persist only the relative local reference or remote URL.
    const result = await Receipt.create({
      user_id: req.user.id,
      org_id: req.user.org_id,
      file_path: req.file.destination ? `uploads/${req.file.filename}` : filePath,
      file_type: req.file.mimetype,
      vendor,
      amount,
      currency,
      receipt_date,
      timestamp,
      category: normalizedCategory,
      items,
      confidence_score,
      is_flagged: anomalyAnalysis.recommended_action !== 'accept',
      anomaly_reasons: anomalyAnalysis.anomalies,
      source: 'web',
      is_shared: false,
    });
    saved = true;

    return res.status(200).json({
      success: true,
      receipt: clientReceipt(result),
      extracted_data: data,
      document_analysis: documentAnalysis,
      anomaly_analysis: anomalyAnalysis,
      financial_aggregate: financialAggregate,
    });
  } catch (err) {
    if (!saved) await discardUpload(req.file).catch(() => console.warn('Local upload cleanup failed'));
    if (err instanceof ReceiptError) {
      return res.status(err.status).json({ success: false, type: err.type, error: err.message });
    }
    return res.status(500).json({ success: false, type: 'SERVER_ERROR', error: 'Receipt processing failed.' });
  }
}

async function downloadReceipt(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid receipt id' });
  }
  const receipt = await Receipt.findById(id, req.user.id);
  const name = localFilename(receipt?.file_path);
  if (!name) return res.status(404).json({ error: 'Receipt file not found' });
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(name, { root: uploadsDir, cacheControl: false }, err => {
    if (!err) return;
    if (err.code === 'ENOENT' && !res.headersSent) return res.status(404).json({ error: 'Receipt file not found' });
    next(err);
  });
}

async function deleteReceipt(req, res) {
  const receiptId = Number(req.params.id);
  if (Number.isNaN(receiptId)) {
    return res.status(400).json({ success: false, error: 'Invalid receipt id' });
  }

  try {
    const existing = await Receipt.findById(receiptId, req.user.id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Receipt not found' });
    }

    // Cloudinary files are hosted remotely. We could use cloudinary.uploader.destroy here
    // if we parsed the public_id from existing.file_path, but for now we'll just not
    // crash trying to run fs.unlink on a URL.
    
    await Receipt.deleteById(receiptId, req.user.id);
    return res.status(200).json({ success: true, message: 'Receipt deleted' });
  } catch (err) {
    console.error('Failed to delete receipt:', err);
    return res.status(500).json({ success: false, error: 'Failed to delete receipt' });
  }
}

async function getAllReceipts(req, res) {
  try {
    let receipts;
    if (req.user.role === 'admin') {
      const db = require('../config/db');
      const result = await db.query('SELECT r.*, u.name as user_name, u.email as user_email FROM receipts r LEFT JOIN users u ON r.user_id = u.id ORDER BY r.created_at DESC');
      receipts = result.rows;
    } else {
      receipts = await Receipt.findAll(req.user.id);
    }
    return res.status(200).json({ success: true, receipts: receipts.map(clientReceipt) });
  } catch (err) {
    console.error('Failed to fetch receipts:', err);
    return res.status(500).json({ success: false, error: 'Failed to fetch receipts' });
  }
}

module.exports = { uploadReceipt, getAllReceipts, deleteReceipt, downloadReceipt };
