class ReceiptError extends Error {
  constructor(status, type, message) {
    super(message);
    this.status = status;
    this.type = type;
  }
}

function isINR(value) {
  if (typeof value !== 'string') return false;
  const printed = value.trim().toUpperCase();
  return printed === 'INR' || printed === '₹';
}

function requireINR(receipt) {
  const conflictingItem = Array.isArray(receipt?.items) &&
    receipt.items.some(item => item?.currency != null && !isINR(item.currency));
  if (!isINR(receipt?.currency) || conflictingItem ||
      (receipt.original_currency != null && !isINR(receipt.original_currency))) {
    throw new ReceiptError(422, 'UNSUPPORTED_CURRENCY',
      'Only receipts clearly marked INR or ₹ are accepted. Foreign, mixed or unclear currencies cannot be converted.');
  }
  return 'INR';
}

const pdfError = (status = 422) => new ReceiptError(status, 'PDF_PROCESSING_FAILED',
  'We couldn’t process this PDF. Please try a clear PNG or JPG.');

module.exports = { ReceiptError, isINR, requireINR, pdfError };
