const test = require('node:test');
const assert = require('node:assert/strict');
const { calculate, InputError } = require('./services/salaryTax');

function salary(annualIncome, extra = {}) {
    return { annualIncome, investments: 0, otherDeductions: 0, hraExemption: 0,
        residentUnder60SalaryOnly: true, ...extra };
}

// Fixed expectations from the AY 2026-27 salaried individual rate table.
// Each tuple is gross salary, tax before rebate, rounded tax including cess.
test('new regime bands and rebate', () => {
    for (const [gross, slab, tax] of [
        [475000, 0, 0], [475010, 0.5, 0], [875000, 20000, 0], [875010, 20001, 0],
        [1275000, 60000, 0], [1675000, 120000, 124800], [1675010, 120002, 124800],
        [2075000, 200000, 208000], [2075010, 200002.5, 208000],
        [2475000, 300000, 312000], [2475010, 300003, 312000], [2575000, 330000, 343200]
    ]) {
        const result = calculate(salary(gross)).newRegime;
        assert.deepEqual([result.slabTax, result.tax], [slab, tax], String(gross));
    }
    assert.equal(calculate(salary(1275000)).newRegime.rebate, 60000);
});

test('old regime bands, rebate cliff and cess', () => {
    for (const [gross, slab, rebate, tax] of [
        [300000, 0, 0, 0], [300010, 0.5, 0.5, 0], [550000, 12500, 12500, 0],
        [550004, 12500, 12500, 0], [550005, 12502, 0, 13000],
        [1050000, 112500, 0, 117000], [1050010, 112503, 0, 117000]
    ]) {
        const result = calculate(salary(gross)).oldRegime;
        assert.deepEqual([result.slabTax, result.rebate, result.tax], [slab, rebate, tax]);
    }
});

test('87A relief limits pre-cess tax to excess income until the crossover', () => {
    for (const [gross, relief, cess, tax] of [
        [1275010, 59991.5, 0.4, 10], [1325000, 17500, 2000, 52000],
        [1345580, 7, 2823.2, 73400], [1345590, 0, 2823.54, 73410]
    ]) {
        const r = calculate(salary(gross)).newRegime;
        assert.deepEqual([r.rebate, r.marginalRelief, r.cess, r.tax], [0, relief, cess, tax]);
    }
});

test('salary limits and old-only eligible claims', () => {
    const low = calculate(salary(30000, { hraExemption: 2000 }));
    assert.equal(low.oldRegime.standardDeduction, 28000);
    assert.equal(low.newRegime.standardDeduction, 30000);
    assert.equal(low.recommendation, 'Equal tax');
    const r = calculate(salary(1325000, { investments: 150000, hraExemption: 325000, otherDeductions: 300000 }));
    assert.equal(r.oldRegime.taxableIncome, 500000);
    assert.equal(r.newRegime.taxableIncome, 1250000);
    assert.equal(r.recommendation, 'Old Regime');
    assert.equal(r.savings, 52000);
    assert.equal(r.finalTax, 0);
    assert.equal(calculate(salary(5000000)).newRegime.tax, 1099800);
});

test('reject invalid or unsupported inputs', () => {
    for (const extra of [
        { investments: 150001 }, { hraExemption: -1 }, { annualIncome: 5000001 },
        { annualIncome: Infinity }, { annualIncome: '100000' }, { investments: null },
        { hraExemption: undefined }, { otherDeductions: 0.1 }, { otherDeductions: 50001 },
        { hraExemption: 100001 }, { residentUnder60SalaryOnly: false }, { rentPaid: 1 },
        { includeReceipts: true }, { specialRateIncome: 1 }, { oldTax: 0 }
    ]) assert.throws(() => calculate(salary(100000, extra)), InputError);
});

test('calculate and save agree, no receipt reads or invalid writes', async () => {
    const calls = [];
    // Stub before loading the controller, so database configuration never executes.
    require.cache[require.resolve('./config/db')] = { exports: {
        query(sql, args) {
            calls.push({ sql, args });
            return { rows: [{ id: 1, tax_snapshot: args[11] }] };
        }
    }};
    const controller = require('./controllers/taxController');
    const req = { user: { id: 42 }, body: salary(1325000, {
        investments: 150000, hraExemption: 100000, otherDeductions: 25000
    }) };
    const res = { status(code) { this.code = code; return this; }, json(data) { return data; } };
    const result = await controller.calculateTax(req, res);
    assert.equal(calls.length, 0);
    const saved = await controller.saveTax(req, res);
    assert.deepEqual(saved.record.tax_snapshot, result);
    assert.match(calls[0].sql, /INSERT INTO transactions[\s\S]*hra_exemption[\s\S]*tax_snapshot/);
    assert.doesNotMatch(calls[0].sql, /rent_paid|receipts/);
    assert.deepEqual(calls[0].args, [42, '2025-2026', 1325000, 150000, 25000, 100000,
        117000, 52000, 52000, 65000, 'New Regime', result]);
    req.body.includeReceipts = true;
    for (const handler of [controller.calculateTax, controller.saveTax]) {
        res.code = 200;
        await handler(req, res);
        assert.equal(res.code, 400);
    }
    assert.equal(calls.length, 1);
});

test('synthetic saved estimate renders a PDF in memory', async () => {
    const { generateTaxPdf } = require('./services/pdfService');
    const snapshot = calculate(salary(1325000, { hraExemption: 75000 }));
    const pdf = await generateTaxPdf({ ...snapshot, ...snapshot.usedVariables });
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
});
