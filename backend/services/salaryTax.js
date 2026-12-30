// FY 2025-26, AY 2026-27. Bands are lower bounds and marginal percentages.
const oldBands = [[250000, 5], [500000, 20], [1000000, 30]];
const newBands = [[400000, 5], [800000, 10], [1200000, 15], [1600000, 20],
    [2000000, 25], [2400000, 30]];
const amounts = ['annualIncome', 'investments', 'otherDeductions', 'hraExemption'];
const version = 'salary-2025-26-v1';

class InputError extends Error {}

function regime(salary, deductions, isNew) {
    const standardDeduction = Math.min(salary, isNew ? 75000 : 50000);
    // Sections 288A and 288B. Keep slab arithmetic in paise until cess is applied.
    const taxableIncome = Math.round((salary - standardDeduction - deductions) / 10) * 10;
    const bands = isNew ? newBands : oldBands;
    const slabPaise = bands.reduce((sum, [floor, rate], i) => {
        const ceiling = bands[i + 1]?.[0] ?? Infinity;
        return sum + Math.max(0, Math.min(taxableIncome, ceiling) - floor) * rate;
    }, 0);
    const excess = taxableIncome - (isNew ? 1200000 : 500000);
    const rebate = excess <= 0 ? Math.min(slabPaise / 100, isNew ? 60000 : 12500) : 0;
    const marginalRelief = isNew && excess > 0 ? Math.max(0, slabPaise / 100 - excess) : 0;
    const netPaise = slabPaise - (rebate + marginalRelief) * 100;
    const cessPaise = Math.round(netPaise * 4 / 100);
    return {
        standardDeduction, taxableIncome, slabTax: slabPaise / 100, rebate, marginalRelief,
        cess: cessPaise / 100, tax: Math.round((netPaise + cessPaise) / 1000) * 10
    };
}

function calculate(input) {
    if (!input || input.residentUnder60SalaryOnly !== true ||
        Object.keys(input).some(k => !amounts.includes(k) && k !== 'residentUnder60SalaryOnly')) {
        throw new InputError('Only resident individuals under 60 with ordinary salary alone are supported. Use the current form.');
    }
    for (const key of amounts) {
        if (!Number.isSafeInteger(input[key]) || input[key] < 0) {
            throw new InputError('Enter every amount in non-negative whole rupees.');
        }
    }
    const { annualIncome, investments, otherDeductions, hraExemption } = input;
    if (annualIncome > 5000000) throw new InputError('Gross salary above ₹50 lakh is outside this estimate.');
    if (investments > 150000) throw new InputError('Eligible 80C deduction cannot exceed ₹1,50,000.');
    const salary = annualIncome - hraExemption;
    if (salary < 0 || investments + otherDeductions > Math.max(0, salary - 50000)) {
        throw new InputError('Check HRA and deductions. Claims exceed available salary after exemptions and standard deduction.');
    }
    const oldRegime = regime(salary, investments + otherDeductions, false);
    const newRegime = regime(annualIncome, 0, true);
    const difference = oldRegime.tax - newRegime.tax;
    return {
        version, financialYear: '2025-2026', assessmentYear: '2026-27',
        usedVariables: { ...input }, oldRegime, newRegime,
        finalTax: Math.min(oldRegime.tax, newRegime.tax), savings: Math.abs(difference),
        recommendation: difference === 0 ? 'Equal tax' : difference < 0 ? 'Old Regime' : 'New Regime'
    };
}

// Do not infer missing values or re-price old transactions under current rules.
function readSnapshot(snapshot) {
    const isAmount = n => Number.isFinite(n) && n >= 0;
    if (snapshot?.version !== version || snapshot.usedVariables?.residentUnder60SalaryOnly !== true ||
        !amounts.every(key => isAmount(snapshot.usedVariables[key])) ||
        ![snapshot.oldRegime, snapshot.newRegime].every(r => isAmount(r?.taxableIncome) && isAmount(r?.tax)) ||
        !isAmount(snapshot.savings) || !isAmount(snapshot.finalTax) ||
        !['Old Regime', 'New Regime', 'Equal tax'].includes(snapshot.recommendation)) return null;
    return snapshot;
}

module.exports = { calculate, readSnapshot, InputError };
