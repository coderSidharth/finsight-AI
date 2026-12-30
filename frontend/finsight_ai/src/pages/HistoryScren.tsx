import { api } from '../api';
import { useEffect, useState } from 'react';
import axios from 'axios';
import type { HistoryEntry } from '../types/index.ts';
import ShareReport from '../components/ShareReports';

function HistoryScreen() {
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchHistory = async () => {
    setLoading(true);
    setError('');

    try {
      const token = localStorage.getItem('token');
      const response = await axios.get(api + '/tax/history', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setHistory(response.data.history || []);
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.error || 'Failed to load history from database');
    } finally {
      setLoading(false);
    }
  };

  const deleteEntry = async (id: number) => {
    try {
      const token = localStorage.getItem('token');
      await axios.delete(`${api}/tax/history/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setHistory(prev => prev.filter(entry => entry.id !== id));
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.error || 'Failed to delete entry');
    }
  };

  const clearAllHistory = async () => {
    if (!confirm('Are you sure you want to clear all tax history? This action cannot be undone.')) return;

    try {
      const token = localStorage.getItem('token');
      await axios.delete(api + '/tax/history', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setHistory([]);
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.error || 'Failed to clear history');
    }
  };

  useEffect(() => {
    fetchHistory();
  }, []);

  return (
    <div className="screen">
      <div className="history-wrapper">
        
        <div className="history-header">
          <button
            onClick={fetchHistory}
            disabled={loading}
            className="table-btn table-btn-blue"
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          <div className="page-title" style={{ marginBottom: 0 }}>Tax History</div>
          {history.length > 0 ? (
            <button
              onClick={clearAllHistory}
              className="table-btn table-btn-red"
            >
              Clear All
            </button>
          ) : (
            <div className="history-header-spacer" />
          )}
        </div>

        <div className="history-table-wrapper">
          <table className="history-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Annual income (₹)</th>
                <th>Old Regime</th>
                <th>New Regime</th>
                <th>Comparison</th>
                <th>Savings</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ padding: '30px', color: 'var(--text-secondary)', textAlign: 'center' }}>
                    Loading history...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={7} style={{ padding: '30px', color: '#dc2626', textAlign: 'center' }}>
                    {error}
                  </td>
                </tr>
              ) : history.length > 0 ? (
                history.map(entry => {
                  const d = new Date(entry.created_at);
                  return (
                    <tr key={entry.id}>
                      <td>{d.toLocaleDateString()}
                        {entry.tax_snapshot ? <details>
                          <summary>FY 2025–26 · Salary only</summary>
                          Resident under 60 · Tax includes cess<br />
                          HRA exemption ₹{entry.tax_snapshot.usedVariables.hraExemption}<br />
                          Eligible 80C ₹{entry.tax_snapshot.usedVariables.investments}<br />
                          Other deductions ₹{entry.tax_snapshot.usedVariables.otherDeductions}
                          {entry.can_download_report && <ShareReport reportId={entry.id} />}
                        </details> : <strong> Legacy · recalculate</strong>}
                      </td>
                      <td className="mono">{entry.annualincome?.toLocaleString()}</td>
                      <td className="mono">{entry.calculated_old_tax?.toLocaleString()}</td>
                      <td className="mono">{entry.calculated_new_tax?.toLocaleString()}</td>
                      <td className="bold" style={{ color: 'var(--primary)' }}>{entry.tax_snapshot ? entry.recommendation : 'Unverified'}</td>
                      <td className="mono bold" style={{ color: '#059669' }}>{entry.savings?.toLocaleString()}</td>
                      <td>
                        <button
                          onClick={() => deleteEntry(entry.id)}
                          className="table-btn table-btn-red"
                          style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} style={{ padding: '30px', color: 'var(--text-secondary)', textAlign: 'center' }}>
                    No history recorded yet. Run a tax analysis to see your past calculations here.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default HistoryScreen;
