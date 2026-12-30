const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
const { Readable } = require('node:stream');
const fixtures = require('../examples/receipts/fictional.json');
const files = require('./services/receiptFiles');

const model = {};
const extractor = {};
require.cache[require.resolve('./models/receipt')] = { exports: model };
require.cache[require.resolve('./services/geminiServices')] = { exports: extractor };
require.cache[require.resolve('./config/cloudinary')] = {
  get exports() { throw new Error('No cloud storage expected'); }
};
const controller = require('./controllers/receiptController');

function middlewareFor(directory) {
  const original = process.env;
  const factory = files.localStorage;
  try {
    process.env = {};
    files.localStorage = () => factory(directory);
    return require('./middleware/upload').single('receipt');
  } finally {
    files.localStorage = factory;
    process.env = original;
  }
}

// Exercise multipart parsing entirely in memory with a temporary disk destination.
async function upload(middleware, bytes, extension = 'png', type = 'image/png') {
  const body = Buffer.concat([
    Buffer.from(`--demo\r\nContent-Disposition: form-data; name="receipt"; filename="fictional.${extension}"\r\n` +
      `Content-Type: ${type}\r\n\r\n`), bytes, Buffer.from('\r\n--demo--\r\n')
  ]);
  const req = Readable.from([body]);
  req.headers = { 'content-type': 'multipart/form-data; boundary=demo', 'content-length': String(body.length) };
  req.user = { id: 14 };
  await new Promise((resolve, reject) => middleware(req, {}, err => err ? reject(err) : resolve()));
  return req;
}

function response() {
  return {
    status(code) { this.code = code; return this; },
    json(data) { this.body = data; },
    setHeader() {},
    sendFile(name, options) { this.file = { name, options }; },
  };
}

test('fresh clone creates missing directories, handles simultaneous uploads and recreates a removed directory', async t => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'finsight-fixtures-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const dir = path.join(temp, 'backend', 'uploads');
  const middleware = middlewareFor(dir);
  await assert.rejects(fs.access(dir), { code: 'ENOENT' });
  const pdf = await upload(middleware, Buffer.from('%PDF-'), 'pdf', 'application/pdf');
  assert.equal(pdf.file.mimetype, 'application/pdf');
  await fs.unlink(pdf.file.path);
  const images = await Promise.all(['rent.png', 'clinic.jpg'].map(key =>
    fs.readFile(path.join(__dirname, '..', 'examples', 'receipts', `fictional-${key}`))));
  const requests = await Promise.all([upload(middleware, images[0]), upload(middleware, images[1], 'jpg', 'image/jpeg')]);
  assert.notEqual(requests[0].file.filename, requests[1].file.filename);
  for (const [i, req] of requests.entries()) {
    assert.equal(req.file.destination, dir);
    assert.match(req.file.filename, /^[a-f0-9-]+\.(png|jpg)$/);
    assert.deepEqual(await fs.readFile(req.file.path), images[i]);
    await fs.unlink(req.file.path);
  }
  await fs.rmdir(dir);
  const repeat = await upload(middleware, images[0]);
  assert.deepEqual(await fs.readFile(repeat.file.path), images[0]);
});

test('fictional inputs reach the analysis pipeline without OCR, a database or financial services', async () => {
  for (const [i, fixture] of fixtures.entries()) {
    assert.match(fixture.vendor, /^Fictional /);
    assert.equal(fixture.items.reduce((total, item) => total + item.quantity * item.price, 0), fixture.amount);
    const filename = `demo-${i}.pdf`;
    const file = { filename, destination: 'test/uploads', path: 'test/uploads/' + filename, mimetype: 'application/pdf' };
    extractor.parseReceipt = (location, type) => {
      assert.equal(location, file.path);
      assert.equal(type, 'application/pdf');
      return fixture;
    };
    model.findAll = user => {
      assert.equal(user, 14);
      return [fixture, { ...fixture, currency: 'USD' }, { ...fixture, currency: null }];
    };
    model.create = row => {
      assert.equal(row.file_path, 'uploads/' + filename);
      return { ...row, id: i + 1 };
    };
    const res = response();
    await controller.uploadReceipt({ file, user: { id: 14 }, body: { category: fixture.category } }, res);
    assert.equal(res.code, 200);
    assert.equal(res.body.receipt.file_path, `/api/receipts/${i + 1}/file`);
    assert.equal(res.body.receipt.category, fixture.category);
    assert.equal(res.body.receipt.amount, fixture.amount);
    assert.equal(res.body.financial_aggregate.category_breakdown[fixture.category], 2 * fixture.amount);
    assert.ok(res.body.anomaly_analysis.anomalies.some(a => a.type === 'duplicate_document'));
  }
});

test('foreign or unclear currency is rejected before any receipt lookup or write', async () => {
  let calls = 0;
  model.findAll = model.create = () => { calls++; };
  for (const currency of ['USD', 'EUR', '', null, undefined]) {
    extractor.parseReceipt = () => ({ ...fixtures[0], currency });
    const res = response();
    await controller.uploadReceipt({ file: { path: 'mock' }, user: { id: 14 } }, res);
    assert.equal(res.code, 422);
    assert.equal(res.body.type, 'UNSUPPORTED_CURRENCY');
    assert.match(res.body.error, /INR/);
  }
  assert.equal(calls, 0);
});

test('local preview uses owner lookup and a confined filename for legacy and new records', async () => {
  for (const [location, expected] of [
    ['C:\\demo\\uploads\\123.jpg', '123.jpg'], ['/demo/uploads/123.png', '123.png'],
    ['uploads/fictional.pdf', 'fictional.pdf'], ['uploads/../outside.pdf', null],
    ['uploads/file.html', null], ['https://storage.invalid/uploads/123.png', null], [null, null]
  ]) {
    model.findById = (id, owner) => {
      assert.deepEqual([id, owner], [11, 14]);
      return location ? { id, file_path: location } : undefined;
    };
    const res = response();
    await controller.downloadReceipt({ user: { id: 14 }, params: { id: '11' } }, res);
    if (expected) {
      assert.equal(res.file.name, expected);
      assert.equal(res.file.options.root, path.resolve(__dirname, 'uploads'));
    } else {
      assert.equal(res.code, 404);
      assert.equal(res.file, undefined);
    }
  }
});

test('receipt paths sent to the browser omit local host paths, keeping configured cloud URLs intact', () => {
  assert.equal(files.clientReceipt({ id: 4, file_path: '/demo/uploads/test.jpg' }).file_path, '/api/receipts/4/file');
  const remote = { id: 5, file_path: 'https://storage.invalid/fictional.pdf' };
  assert.deepEqual(files.clientReceipt(remote), remote);
});
