const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { calculate } = require('./services/salaryTax');

// Run under node --test (isolated file). Never load the real database, auth
// configuration or a storage SDK. A new upload dependency must fail the test.
const db = {};
require.cache[require.resolve('./config/db')] = { exports: db };
require.cache[require.resolve('./config/cloudinary')] = {
  get exports() { throw new Error('Report generation must be independent of cloud storage'); }
};
require.cache[require.resolve('./middleware/authMiddleware')] = { exports: { authenticate() {} } };
const jwt = {};
require.cache[require.resolve('jsonwebtoken')] = { exports: jwt };
const { getHistory } = require('./controllers/taxController');
const reports = require('./controllers/reportController');
const routes = require('./routes/reportRoutes');

const snapshot = calculate({
  annualIncome: 1325000, investments: 50000, otherDeductions: 10000,
  hraExemption: 75000, residentUnder60SalaryOnly: true
});
const legacy = { id: 1, user_id: 8, rent_paid: '9000', calculated_old_tax: '123', tax_snapshot: null };
const current = { id: 2, user_id: 8, tax_snapshot: snapshot };
const req = { user: { id: 8, role: 'user' }, params: { id: '2' } };

function response() {
  return {
    code: 200, headers: {},
    status(code) { this.code = code; return this; },
    setHeader(name, value) { this.headers[name] = value; },
    json(data) { this.body = data; },
    send(data) { this.body = data; },
  };
}

test('standalone migration matches schema, with no backfill or destructive statements', () => {
  const migration = readFileSync(join(__dirname, '../database/migrations/001_tax_snapshot.sql'), 'utf8')
    .replace(/--.*$/gm, '').trim();
  assert.equal(migration, 'ALTER TABLE transactions ADD COLUMN IF NOT EXISTS tax_snapshot JSONB;');
  assert.ok(readFileSync(join(__dirname, '../database/schema.sql'), 'utf8').includes(migration));
});

test('mixed history preserves legacy totals and order without guessing inputs or exposing old report links', async () => {
  db.query = (sql, args) => {
    assert.match(sql, /WHERE user_id=\$1 ORDER BY created_at DESC/);
    assert.deepEqual(args, [8]);
    return { rows: [
      current, { ...legacy, report_url: 'obsolete' },
      { id: 3, user_id: 8 }, { id: 4, tax_snapshot: { version: snapshot.version } },
      { id: 5, tax_snapshot: { ...snapshot, version: 'unknown' } },
    ] };
  };
  const res = response();
  await getHistory(req, res);
  assert.equal(res.code, 200);
  const [first, ...older] = res.body.history;
  assert.deepEqual(first, { ...current, can_download_report: true });
  assert.deepEqual(older[0], { ...legacy, can_download_report: false });
  assert.deepEqual(older.map(r => r.id), [1, 3, 4, 5]);
  for (const row of older) {
    assert.equal(row.tax_snapshot, null);
    assert.equal(row.can_download_report, false);
  }
});

test('admin history preserves attribution without offering another user’s report', async () => {
  db.query = sql => {
    assert.match(sql, /LEFT JOIN users/);
    return { rows: [{ ...current, user_name: 'Fictional User' }, legacy] };
  };
  const res = response();
  await getHistory({ user: { id: 12, role: 'admin' } }, res);
  assert.equal(res.body.history[0].user_name, 'Fictional User');
  assert.equal(res.body.history[0].can_download_report, false);
  assert.equal(res.body.history[1].tax_snapshot, null);
});

test('missing, legacy and malformed records cannot be downloaded or linked', async () => {
  for (const [row, status] of [
    [undefined, 404], [legacy, 409], [{}, 409], [{ tax_snapshot: { version: 'other' } }, 409],
    [{ tax_snapshot: { ...snapshot, oldRegime: {} } }, 409],
  ]) {
    db.query = () => ({ rows: row ? [row] : [] });
    for (const handler of [reports.downloadReport, reports.createShareLink]) {
      const res = response();
      await handler(req, res);
      assert.equal(res.code, status);
      assert.equal(res.body.url, undefined);
      if (status === 409) assert.match(res.body.error, /recalculate/i);
    }
  }
});

test('owner PDF is generated in memory with a single scoped read and no cloud route', async () => {
  const calls = [];
  db.query = (sql, args) => {
    calls.push({ sql, args });
    return { rows: [current] };
  };
  const res = response();
  await reports.downloadReport(req, res);
  assert.equal(res.code, 200);
  assert.equal(res.headers['Content-Type'], 'application/pdf');
  assert.match(res.headers['Cache-Control'], /no-store/);
  assert.equal(res.body.subarray(0, 5).toString(), '%PDF-');
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /^SELECT .* WHERE id=\$1 AND user_id=\$2/);
  assert.deepEqual(calls[0].args, [2, 8]);
  assert.ok(!routes.stack.some(layer => layer.route.path.includes('cloudinary')));
});

test('bad identifiers fail before database access', async () => {
  db.query = () => { throw new Error('unexpected database call'); };
  for (const id of ['0', '-1', '2x', '1.5']) {
    const res = response();
    await reports.downloadReport({ ...req, params: { id } }, res);
    assert.equal(res.code, 400);
  }
});

test('explicit public links enforce the signed purpose, owner and report, including for legacy rows', async () => {
  const original = process.env;
  process.env = {}; // Never use real signing configuration in this isolated test.
  try {
    const payload = { purpose: 'report-share', reportId: 2, userId: 8 };
    const publicReq = { params: { id: '2', token: 'mock' } };
    const publicDownload = async () => {
      const res = response();
      await reports.downloadPublicReport(publicReq, res);
      return res;
    };
    let reads = 0;
    db.query = (sql, args) => {
      reads++;
      assert.deepEqual(args, [2, 8]);
      return { rows: [legacy] };
    };
    for (const invalid of [{ ...payload, purpose: 'other' }, { ...payload, reportId: 9 }, {}]) {
      jwt.verify = () => invalid;
      assert.equal((await publicDownload()).code, 403);
    }
    jwt.verify = () => { throw new Error('expired'); };
    assert.equal((await publicDownload()).code, 403);
    assert.equal(reads, 0);
    jwt.verify = () => payload;
    assert.equal((await publicDownload()).code, 409);
    assert.equal(reads, 1);
    db.query = () => ({ rows: [current] });
    assert.equal((await publicDownload()).headers['Content-Type'], 'application/pdf');
  } finally {
    process.env = original;
  }
});
