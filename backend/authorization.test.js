const test = require('node:test');
const assert = require('node:assert/strict');

// All identities and rows are fictional. Stub signing, credential handling and
// persistence before importing any application entry points.
const auth = {};
const users = {};
const db = {};
require.cache[require.resolve('./services/authService')] = { exports: auth };
require.cache[require.resolve('./models/user')] = { exports: users };
require.cache[require.resolve('./config/db')] = { exports: db };
require.cache[require.resolve('./middleware/upload')] = { exports: { single: () => function upload() {} } };

const { register } = require('./controllers/authController');
const { authenticate, authorize } = require('./middleware/authMiddleware');
const receipts = require('./controllers/receiptController');
const tax = require('./controllers/taxController');
const reports = require('./controllers/reportController');
const Receipt = require('./models/receipt');
const user = { id: 7, role: 'user' };
const admin = { id: 9, role: 'admin' };

function response() {
  return {
    code: 200,
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; },
    send(body) { this.body = body; },
  };
}

test('public registration refuses role escalation, including malformed roles, before user creation', async () => {
  const registrations = [];
  auth.register = data => { registrations.push(data); return { user }; };
  const body = { name: 'Fictional Demo', email: 'fictional@example.invalid' };
  for (const role of ['admin', 'Admin', 'owner', ['admin'], null]) {
    const res = response();
    await register({ body: { ...body, role } }, res);
    assert.equal(res.code, 403);
    assert.equal(res.body.user, undefined);
  }
  assert.equal(registrations.length, 0);
  const res = response();
  await register({ body: { ...body, role: 'user', org_role: 'admin', isAdmin: true } }, res);
  assert.equal(res.code, 201);
  assert.deepEqual(registrations, [{ ...body, password: undefined }]);
  assert.equal(res.body.user.role, 'user');
});

test('authentication rejects missing, invalid or stale identities, and trusts the current stored role', async () => {
  let lookup;
  auth.verifyToken = value => {
    if (value !== 'mock') throw new Error('invalid');
    return { id: 7, role: 'admin' };
  };
  users.findById = id => { assert.equal(id, 7); return lookup; };
  for (const header of [undefined, 'mock', 'Bearer invalid', 'Bearer mock']) {
    const res = response();
    let called = false;
    await authenticate({ header: () => header }, res, () => { called = true; });
    assert.equal(res.code, 401);
    assert.equal(called, false);
  }
  lookup = { ...user, name: 'Fictional User' };
  const req = { header: () => 'Bearer mock', body: { role: 'admin' } };
  let calls = 0;
  await authenticate(req, response(), () => calls++);
  assert.equal(calls, 1);
  assert.equal(req.user.role, 'user');
  const requireAdmin = authorize(['admin']);
  const denied = response();
  requireAdmin(req, denied, () => calls++);
  assert.equal(denied.code, 403);
  assert.equal(calls, 1);
  requireAdmin({ user: admin }, response(), () => calls++);
  assert.equal(calls, 2);
});

test('auth middleware runs first on all private tax, receipt and report routes', () => {
  for (const name of ['tax', 'receipt', 'report']) {
    const router = require('./routes/' + name + 'Routes');
    for (const { route } of router.stack) {
      if (name === 'report' && route.path === '/:id/public/:token/download') {
        assert.equal(route.stack[0].handle, reports.downloadPublicReport);
      } else {
        assert.equal(route.stack[0].handle, authenticate, route.path);
      }
    }
  }
});

test('regular lists are scoped even when role and owner are spoofed in the request, admin lists include attribution', async () => {
  for (const [handler, key] of [[receipts.getAllReceipts, 'receipts'], [tax.getHistory, 'history']]) {
    const rows = [user, admin].map(owner => ({ id: owner.id, user_id: owner.id, user_name: 'Demo ' + owner.id }));
    for (const actor of [user, admin]) {
      const res = response();
      db.query = (sql, args) => {
        if (actor === admin) {
          assert.match(sql, /LEFT JOIN users/);
          return { rows };
        }
        assert.match(sql, /WHERE user_id\s*=\s*\$1/);
        assert.deepEqual(args, [actor.id]);
        return { rows: rows.filter(r => r.user_id === args[0]) };
      };
      const spoof = { user_id: 9, role: 'admin' };
      await handler({ user: actor, body: spoof, query: spoof }, res);
      assert.equal(res.code, 200);
      assert.deepEqual(res.body[key].map(r => r.user_id), actor === admin ? [7, 9] : [7]);
    }
  }
  await assert.rejects(Receipt.findAll(undefined), /owner/);
});

test('cross-user PDF, share link, local file and deletes are denied even to an admin viewing history', async () => {
  for (const actor of [user, admin]) {
    const calls = [];
    db.query = (sql, args) => {
      calls.push({ sql, args });
      return { rows: [], rowCount: 0 };
    };
    const req = { user: actor, params: { id: '31' }, body: { user_id: 42 }, query: { user_id: 42 } };
    for (const handler of [reports.downloadReport, reports.createShareLink, receipts.downloadReceipt,
      receipts.deleteReceipt, tax.deleteTax]) {
      const res = response();
      await handler(req, res);
      assert.equal(res.code, 404);
      assert.equal(res.body.url, undefined);
    }
    assert.equal(calls.length, 5);
    for (const { sql, args } of calls) {
      assert.match(sql, /WHERE id\s*=\s*\$1 AND user_id\s*=\s*\$2/);
      assert.deepEqual(args, [31, actor.id]);
    }
    assert.equal(calls.filter(c => c.sql.startsWith('DELETE FROM receipts')).length, 0);
  }
});

test('owner can remove a receipt, and clearing history only deletes the authenticated owner’s records', async () => {
  const calls = [];
  db.query = (sql, args) => {
    calls.push({ sql, args });
    return { rows: [{ id: 31 }], rowCount: 1 };
  };
  const req = { user, params: { id: '31' }, body: { user_id: admin.id } };
  const res = response();
  await receipts.deleteReceipt(req, res);
  assert.equal(res.body.success, true);
  assert.match(calls[1].sql, /DELETE FROM receipts WHERE id = \$1 AND user_id = \$2/);
  assert.deepEqual(calls[1].args, [31, user.id]);
  await tax.clearHistory(req, res);
  assert.equal(res.body.deletedCount, 1);
  assert.match(calls[2].sql, /DELETE FROM transactions WHERE user_id=\$1/);
  assert.deepEqual(calls[2].args, [user.id]);
});
