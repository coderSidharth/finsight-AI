import { api } from '../api';
import { isINR } from '../utils/receiptCurrency';
import { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { SpendingChart } from '../components/SpendingChart.tsx';
import {useAuth} from "../contexts/AuthContext.tsx";

type ReceiptRow = {
  amount?: number | string;
  currency?: string;
  category?: string;
  receipt_date?: string;
  created_at?: string;
  is_flagged?: boolean;
};

type TaxHistoryRow = {
  annualincome?: number;
  investments_80c?: number;
  other_deductions?: number;
  hra_exemption?: number;
  tax_snapshot?: unknown;
  created_at?: string;
};

function HomeScreen() {
  const navigate = useNavigate();
  const [receipts, setReceipts] = useState<ReceiptRow[]>([]);
  const [taxHistory, setTaxHistory] = useState<TaxHistoryRow[]>([]);
  const { user } = useAuth();

  useEffect(() => {
    const fetchReceipts = async () => {
      try {
        const response = await axios.get(api + '/receipts', {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
        const receiptsData = Array.isArray(response.data) ? response.data : (response.data?.receipts || []);
        setReceipts(receiptsData);
      } catch (error) {
        console.error('Error fetching receipts:', error);
      }
    };
    fetchReceipts();
  }, []);

  useEffect(() => {
    const fetchTaxHistory = async () => {
      try {
        const response = await axios.get(api + '/tax/history', {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
        setTaxHistory(response.data.history || []);
      } catch (error) {
        console.error('Error fetching tax history:', error);
      }
    };
    fetchTaxHistory();
  }, []);

  const inrReceipts = useMemo(() => receipts.filter(r => isINR(r.currency)), [receipts]);
  const totalSpent = useMemo(() => inrReceipts.reduce((sum, r) => sum + (Number(r.amount) || 0), 0), [inrReceipts]);

  const flagsCount = useMemo(() => receipts.filter((r) => Boolean(r.is_flagged)).length, [receipts]);

  const latestTaxEntry = useMemo(() => {
    if (!taxHistory.length) return null;
    return [...taxHistory].sort((a, b) =>
      new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    )[0];
  }, [taxHistory]);

  const latestAnnualIncome = Number(latestTaxEntry?.annualincome || 0);

  const chartSeries = useMemo(() => {
    const monthKeys = Array.from({ length: 7 }, (_, idx) => {
      const d = new Date();
      d.setMonth(d.getMonth() - (6 - idx));
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    });

    const monthLabels = Array.from({ length: 7 }, (_, idx) => {
      const d = new Date();
      d.setMonth(d.getMonth() - (6 - idx));
      return d.toLocaleString('en-US', { month: 'short' });
    });

    const receiptTotalsByMonth: Record<string, number> = Object.fromEntries(monthKeys.map(m => [m, 0]));

    inrReceipts.forEach((r) => {
      const rawDate = r.receipt_date || r.created_at;
      if (!rawDate) {
        // Receipts with no date go to latest month
        receiptTotalsByMonth[monthKeys[monthKeys.length - 1]] += Number(r.amount || 0);
        return;
      }
      const d = new Date(rawDate);
      if (Number.isNaN(d.getTime())) {
        // Bad date format: add to latest month
        receiptTotalsByMonth[monthKeys[monthKeys.length - 1]] += Number(r.amount || 0);
        return;
      }
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (key in receiptTotalsByMonth) {
        receiptTotalsByMonth[key] += Number(r.amount || 0);
      } else {
        // Receipt outside 7-month window: add to latest month
        receiptTotalsByMonth[monthKeys[monthKeys.length - 1]] += Number(r.amount || 0);
      }
    });

    const expenseSeries = monthKeys.map(m => receiptTotalsByMonth[m] || 0);

    const monthlyIncome = latestAnnualIncome > 0 ? latestAnnualIncome / 12 : 0;
    const incomeSeries = monthKeys.map(() => monthlyIncome);

    return { incomeSeries, expenseSeries, labels: monthLabels };
  }, [inrReceipts, latestAnnualIncome]);

  return (
    <div className="home-wrapper">
      <div className="dashboard-header">
        <div className="dashboard-greeting">
          <h1><span className="bold">Welcome</span> Back!<br/><span className="bold capitalize">{user?.name || user?.email?.split('@')[0] || 'User'}</span></h1>
          <p>Here is your financial snapshot.</p>
        </div>

        <div className="stat-cards-container">
          <div className="top-stat-card">
            <div className="top-stat-label">Receipt total · INR only</div>
            <div className="top-stat-value">{totalSpent.toLocaleString('en-IN')} Rs</div>
          </div>
          <div className="top-stat-card">
            <div className="top-stat-label">Latest eligible claims (old)</div>
            <div className="top-stat-value">{latestTaxEntry?.tax_snapshot ? (Number(latestTaxEntry.investments_80c) + Number(latestTaxEntry.other_deductions) + Number(latestTaxEntry.hra_exemption)).toLocaleString('en-IN') + ' Rs' : '—'}</div>
          </div>
          <div className="top-stat-card" style={flagsCount > 0 ? { background: '#fef2f2', borderColor: '#fecaca' } : {}}>
            <div className="top-stat-label">Audit Flags</div>
            <div className="top-stat-value" style={flagsCount > 0 ? { color: '#dc2626' } : { color: '#059669' }}>
              {flagsCount > 0 ? `⚠ ${flagsCount}` : `✓ 0`}
            </div>
          </div>
        </div>
      </div>

      {inrReceipts.some(r => r.is_flagged) && (
        <p role="note" style={{ color: '#92400e', marginBottom: 16 }}>
          The receipt total and expense chart include flagged receipts. Possible duplicates count separately.
        </p>
      )}

      <div className="home-body-grid">
        <div className="chart-box">
          <h3>Spending Breakdown</h3>
          <small>{latestTaxEntry
            ? 'Each month shows the same income estimate based on your latest saved annual salary divided by 12.'
            : 'Save an annual salary to estimate monthly income.'}</small>
          <div style={{ position: 'relative', height: '260px' }}>
            <SpendingChart
              title="Estimated monthly income vs expenses (INR only)"
              incomeSeries={chartSeries.incomeSeries}
              expenseSeries={chartSeries.expenseSeries}
              labels={chartSeries.labels}
            />
          </div>
        </div>

        <div className="action-pills">
          <button className="home-action-btn" onClick={() => navigate("/calculator")}>
            Calculate Tax
          </button>
          <button className="home-action-btn" onClick={() => navigate("/files")}>
            Upload Receipt
          </button>
          <button className="home-action-btn" onClick={() => navigate("/history")}>
            View History
          </button>
        </div>
      </div>
    </div>
  );
}

export default HomeScreen;
