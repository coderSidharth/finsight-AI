const test = require('node:test');
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { readFile, mkdtemp, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { parseReceipt, parseExtraction } = require('./services/geminiServices');
const fixtures = require('../examples/receipts/fictional.json');

const example = name => join(__dirname, '../examples/receipts/fictional-' + name);
const asJson = extra => JSON.stringify({ ...fixtures[0], ...extra });

test('explicit INR and rupee symbols preserve amounts and unit prices exactly', () => {
  for (const currency of ['inr', ' INR ', '₹']) {
    const result = parseExtraction(asJson({ currency, amount: 1234.56 }));
    assert.equal(result.currency, 'INR');
    assert.equal(result.amount, 1234.56);
    assert.deepEqual(result.items, fixtures[0].items);
  }
  for (const amount of [null, 'USD 9', '1,2', '', false, 0, -1, 0.009]) {
    assert.throws(() => parseExtraction(asJson({ amount })), { type: 'INVALID_AMOUNT' });
  }
});

test('reject foreign, missing, ambiguous and mixed currency including conflicting line items', () => {
  for (const currency of ['USD', '$', 'AED', '€', 'Rs', 'MIXED', 'INR/USD', '', null, undefined, ['INR']]) {
    assert.throws(() => parseExtraction(asJson({ currency })), { status: 422, type: 'UNSUPPORTED_CURRENCY' });
  }
  for (const extra of [{ items: [{ price: 4, currency: 'EUR' }] }, { original_currency: 'USD' }]) {
    assert.throws(() => parseExtraction(asJson(extra)), { type: 'UNSUPPORTED_CURRENCY' });
  }
});

test('JPG and PNG go to vision unchanged with missing or failed OCR, never requesting conversion', async () => {
  for (const [idx, filename, type] of [[0, 'rent.png', 'image/png'], [1, 'clinic.jpg', 'image/jpeg']]) {
    const bytes = await readFile(example(filename));
    for (const ocr of [null, async () => { throw new Error('unavailable'); }]) {
      let content;
      const result = await parseReceipt(example(filename), type, {
        ocr, complete: input => { content = input; return JSON.stringify(fixtures[idx]); }
      });
      assert.match(content[0].text, /never convert/i);
      assert.equal(content[1].image_url.url, `data:${type};base64,${bytes.toString('base64')}`);
      assert.equal(result.amount, fixtures[idx].amount);
    }
  }
});

test('fictional USD image results in a clear rejection, no retries or exchange-rate call', async () => {
  let calls = 0;
  await assert.rejects(parseReceipt(example('usd.png'), 'image/png', {
    complete: () => { calls++; return asJson({ currency: 'USD', amount: 99 }); }
  }), { status: 422, type: 'UNSUPPORTED_CURRENCY', message: /INR/ });
  assert.equal(calls, 1);
});

test('unrenderable PDFs fail safely without OCR, successful OCR sends only text', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'finsight-ocr-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'synthetic.pdf');
  // A synthetic signature suffices because OCR is mocked.
  await writeFile(file, '%PDF-1.4\nFictional test data\n%%EOF');
  let calls = 0;
  const complete = () => { calls++; return asJson({}); };
  for (const ocr of [null, () => '   ', () => { throw new Error('offline'); }]) {
    await assert.rejects(parseReceipt(file, 'application/pdf', { ocr, complete }),
      { status: 422, type: 'PDF_PROCESSING_FAILED', message: 'We couldn’t process this PDF. Please try a clear PNG or JPG.' });
  }
  await assert.rejects(parseReceipt(file, 'image/png', { complete }), { status: 415 });
  assert.equal(calls, 0);
  let request, content;
  const result = await parseReceipt(file, 'application/pdf', {
    ocr: document => { request = document; return 'Fictional sample INR 12500'; },
    complete: input => { content = input; return asJson({}); },
  });
  assert.match(request.documentUrl, /^data:application\/pdf;base64,/);
  assert.equal(content.length, 1);
  assert.equal(content[0].type, 'text');
  assert.match(content[0].text, /Fictional sample INR 12500/);
  assert.doesNotMatch(content[0].text, /base64|image_url|application\/pdf/);
  assert.equal(result.amount, 12500);
});

test('configuration and upstream errors return safe messages without document or provider content', async () => {
  const file = example('rent.png');
  await assert.rejects(parseReceipt(file, 'image/png', {}), { status: 503 });
  for (const complete of [() => 'private marker', () => { throw new Error('private marker'); }]) {
    await assert.rejects(parseReceipt(file, 'image/png', { complete }),
      err => err.status === 502 && !err.message.includes('private marker'));
  }
});

const { verifiedTools, renderPdf } = require('./services/pdfRenderer');
const friendly = 'We couldn’t process this PDF. Please try a clear PNG or JPG.';

async function fictionalPdf(t, pages) {
  const PDFDocument = require('pdfkit');
  const dir = await mkdtemp(join(tmpdir(), 'receipt-render-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'fictional.pdf');
  const doc = new PDFDocument({ autoFirstPage: false });
  const chunks = [];
  doc.on('data', chunk => chunks.push(chunk));
  const done = require('node:events').once(doc, 'end');
  for (let i = 1; i <= pages; i++) {
    doc.addPage().fontSize(18).text('FICTIONAL TEST RECEIPT ' + i);
    if (i === pages) doc.text('Total INR 12500');
  }
  doc.end();
  await done;
  await writeFile(file, Buffer.concat(chunks));
  return file;
}

test('verified Poppler renders all pages in order, no Mistral or raw PDF sent to Groq', async t => {
  try { await verifiedTools(); } catch { return t.skip('No verified Poppler installation'); }
  const file = await fictionalPdf(t, 2);
  let content;
  const result = await parseReceipt(file, 'application/pdf', {
    complete: input => { content = input; return asJson({}); },
  });
  assert.equal(result.amount, 12500);
  assert.equal(content.length, 3);
  assert.doesNotMatch(JSON.stringify(content), /application\/pdf/);
  for (const item of content.slice(1)) {
    assert.equal(item.type, 'image_url');
    assert.match(item.image_url.url, /^data:image\/jpeg;base64,\/9j/);
  }
  assert.notEqual(content[1].image_url.url, content[2].image_url.url);
  const large = await fictionalPdf(t, 4);
  await assert.rejects(parseReceipt(large, 'application/pdf', { complete: () => assert.fail() }),
    { type: 'PDF_PAGE_LIMIT' });
});

test('missing or unverified tools fail closed without invoking vision or blocking JPEG processing', async t => {
  const file = await fictionalPdf(t, 1);
  let calls = 0;
  for (const directory of [join(file, 'missing'), require('node:path').dirname(file)]) {
    const render = (bytes, signal) => renderPdf(bytes, signal, { directory, pdfinfo: 'wrong' });
    const providers = { renderPdf: render, complete: () => { calls++; return asJson({}); } };
    await assert.rejects(parseReceipt(file, 'application/pdf', providers), { status: 422, message: friendly });
    const result = await parseReceipt(example('clinic.jpg'), 'image/jpeg', providers);
    assert.equal(result.currency, 'INR');
  }
  assert.equal(calls, 2);
});

test('stalled optional OCR is aborted and falls back to local rendering', async t => {
  const file = await fictionalPdf(t, 1);
  let aborted = false;
  const result = await parseReceipt(file, 'application/pdf', {
    ocr: (_, signal) => new Promise(() => signal.addEventListener('abort', () => { aborted = true; })),
    renderPdf: async () => [await readFile(example('clinic.jpg'))],
    complete: () => asJson({}),
  }, { ocr: 20 });
  assert.ok(aborted);
  assert.equal(result.currency, 'INR');
});

test('vision, renderer and overall timeout abort stalled work with friendly PDF errors', { timeout: 3000 }, async t => {
  const file = await fictionalPdf(t, 1);
  for (const stage of ['vision', 'render', 'total']) {
    let signal;
    const stall = (_, child) => { signal = child; return new Promise(() => {}); };
    const providers = {
      renderPdf: stage === 'render' ? stall : async () => [await readFile(example('clinic.jpg'))],
      complete: stall,
    };
    await assert.rejects(parseReceipt(file, 'application/pdf', providers, { [stage]: 60 }),
      { status: 504, message: friendly });
    assert.equal(signal.aborted, true);
  }
});
