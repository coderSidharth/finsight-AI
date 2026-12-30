const db = require('../config/db');
const { calculate, readSnapshot, InputError } = require('../services/salaryTax');

function taxEndpoint(save) {
    return async (req, res) => {
        try {
            const estimate = calculate(req.body);
            if (!save) return res.json(estimate);

            const { annualIncome, investments, otherDeductions, hraExemption } = estimate.usedVariables;
            const result = await db.query(
                `INSERT INTO transactions (
                    user_id, financial_year, annualIncome, investments_80C, other_deductions,
                    hra_exemption, calculated_old_tax, calculated_new_tax, final_tax,
                    savings, recommendation, tax_snapshot
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
                [req.user.id, estimate.financialYear, annualIncome, investments, otherDeductions,
                    hraExemption, estimate.oldRegime.tax, estimate.newRegime.tax, estimate.finalTax,
                    estimate.savings, estimate.recommendation, estimate]
            );
            const record = result.rows[0];
            return res.json({ ...estimate, record, transaction: record });
        } catch (error) {
            if (error instanceof InputError) return res.status(400).json({ error: error.message });
            return res.status(500).json({ error: 'Could not process tax estimate.' });
        }
    };
}

exports.calculateTax = taxEndpoint(false);
exports.saveTax = taxEndpoint(true);

exports.getHistory = async (req, res) => {
    try {
        const user = req.user;
        let result;
        if (user.role === 'admin') {
            result = await db.query("SELECT t.*, u.name as user_name, u.email as user_email FROM transactions t LEFT JOIN users u ON t.user_id = u.id ORDER BY t.created_at DESC");
        } else {
            result = await db.query("SELECT * FROM transactions WHERE user_id=$1 ORDER BY created_at DESC", [user.id]);
        }
        res.json({
            history: result.rows.map(({ report_url, ...row }) => {
                const snapshot = readSnapshot(row.tax_snapshot);
                return {
                    ...row, tax_snapshot: snapshot,
                    can_download_report: !!snapshot && String(row.user_id) === String(user.id)
                };
            })
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).send("Error retrieving history");
    }
};

exports.deleteTax = async (req, res) => {
    try {
        const user = req.user;
        const id = Number(req.params.id);
        if (!Number.isSafeInteger(id) || id <= 0) {
            return res.status(400).json({ error: 'Invalid transaction id' });
        }

        const result = await db.query("DELETE FROM transactions WHERE id=$1 AND user_id=$2 RETURNING *", [id, user.id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Transaction not found or not authorized' });
        }

        res.json({
            message: 'Tax analysis deleted successfully',
            deleted: result.rows[0]
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Error deleting tax analysis');
    }
};

exports.clearHistory = async (req, res) => {
    try {
        const user = req.user;

        const result = await db.query("DELETE FROM transactions WHERE user_id=$1", [user.id]);

        res.json({
            message: 'All tax history cleared successfully',
            deletedCount: result.rowCount
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Error clearing tax history');
    }
};
