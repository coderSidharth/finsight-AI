import { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import type { HistoryEntry } from '../types/index.ts';
import ShareReport from '../components/ShareReports';

interface ReceiptRow {
  id: number;
  vendor: string;
  amount: number;
  category: string;
  is_flagged: boolean;
}

function CalculatorScreen({ onAddHistory }: { onAddHistory: (e: HistoryEntry) => void }) {
  const [basic, setBasic] = useState({ income: "", investments80c: "", rent: "" });
  const [advanced, setAdvanced] = useState({ medical: "", nps: "", eduLoan: "" });
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [publicReportUrl, setPublicReportUrl] = useState("");
  const [receipts, setReceipts] = useState<ReceiptRow[]>([]);

  // Fetch receipts on mount so user sees what will be included
  useEffect(() => {
    const fetchReceipts = async () => {
      try {
        const resp = await axios.get((import.meta.env.VITE_API_URL || 'https://finsightai.onrender.com') + '/api/receipts', {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
        const data = Array.isArray(resp.data) ? resp.data : (resp.data?.receipts || []);
        setReceipts(data);
      } catch (e) {
        console.error('Failed to fetch receipts for calculator:', e);
      }
    };
    fetchReceipts();
  }, []);

  // Summarize valid (non-flagged) receipts by category
  const receiptSummary = useMemo(() => {
    const valid = receipts.filter(r => !r.is_flagged);
    const total = valid.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    return { count: valid.length, total };
  }, [receipts]);

  const handleCompute = async () => {
    if (!basic.income || Number(basic.income) <= 0) {
      setError("Please enter a valid annual income");
      return;
    }

    setLoading(true);
    setError("");
    setSuccess("");
    try {
      const payload = {
        annualIncome: Number(basic.income) || 0,
        investments: Number(basic.investments80c) || 0,
        otherDeductions: (Number(advanced.medical) || 0) + (Number(advanced.eduLoan) || 0) + (Number(advanced.nps) || 0),
        rentPaid: Number(basic.rent) || 0,
        includeReceipts: true
      };

      const resp = await axios.post((import.meta.env.VITE_API_URL || 'https://finsightai.onrender.com') + '/api/tax/calculate', payload, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });

      const data = resp.data;

      const mappedResult: any = {
        oldRegimeTax: data.oldRegime?.tax || 0,
        newRegimeTax: data.newRegime?.tax || 0,
        recommendation: data.recommendation || 'New Regime',
        savings: data.savings || 0,
        finalTax: data.finalTax || Math.min(data.oldRegime?.tax || 0, data.newRegime?.tax || 0),
        payload_record: payload
      };

      try {
        const saveResponse = await axios.post((import.meta.env.VITE_API_URL || 'https://finsightai.onrender.com') + '/api/tax/save', {
          annualIncome: payload.annualIncome,
          investments: payload.investments,
          otherDeductions: payload.otherDeductions,
          rentPaid: payload.rentPaid,
          includeReceipts: payload.includeReceipts
        }, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });

        mappedResult.savedRecord = saveResponse.data.record || saveResponse.data.transaction;
        if (mappedResult.savedRecord?.id) {
           try {
             const cResp = await axios.get(`${import.meta.env.VITE_API_URL || 'https://finsightai.onrender.com'}/api/reports/${mappedResult.savedRecord.id}/cloudinary`, {
                headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
             });
             setPublicReportUrl(cResp.data.url);
           } catch(e) { console.error('Failed fetching cloudinary link', e); }
        }
        if (mappedResult.savedRecord) {
          onAddHistory({
            id: mappedResult.savedRecord?.id || Date.now(),
            created_at: new Date().toISOString(),
            annualincome: mappedResult.savedRecord.annualincome ?? payload.annualIncome,
            calculated_old_tax: mappedResult.savedRecord.calculated_old_tax ?? mappedResult.oldRegimeTax,
            calculated_new_tax: mappedResult.savedRecord.calculated_new_tax ?? mappedResult.newRegimeTax,
            recommendation: mappedResult.savedRecord.recommendation ?? mappedResult.recommendation,
            savings: mappedResult.savedRecord.savings ?? mappedResult.savings
          });
        }
      } catch (saveErr) {
        console.error('Failed to save analysis for report sharing:', saveErr);
      }

      setResult(mappedResult);
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.error || "Failed to calculate tax");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveResult = async () => {
    if (!result) return;
    if (result.savedRecord?.id) {
      try {
        const cResp = await axios.get(`${import.meta.env.VITE_API_URL || 'https://finsightai.onrender.com'}/api/reports/${result.savedRecord.id}/cloudinary`, {
           headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
        setPublicReportUrl(cResp.data.url);
      } catch(e) { console.error('Failed fetching cloudinary link', e); }
      setSuccess("Tax analysis saved successfully.");
      setTimeout(() => { setSuccess(""); }, 2000);
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const payload = {
        annualIncome: result.payload_record?.annualIncome || Number(basic.income) || 0,
        investments: result.payload_record?.investments || Number(basic.investments80c) || 0,
        otherDeductions: result.payload_record?.otherDeductions || (Number(advanced.medical) || 0) + (Number(advanced.eduLoan) || 0) + (Number(advanced.nps) || 0),
        rentPaid: result.payload_record?.rentPaid || Number(basic.rent) || 0,
        oldRegimeTax: result.oldRegimeTax,
        newRegimeTax: result.newRegimeTax,
        finalTax: result.finalTax,
        savings: result.savings,
        recommendation: result.recommendation,
        includeReceipts: result.payload_record?.includeReceipts ?? true,
      };

      const response = await axios.post((import.meta.env.VITE_API_URL || 'https://finsightai.onrender.com') + '/api/tax/save', payload, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const savedRecord = response.data.record || response.data.transaction;
      setResult((prev: any) => ({ ...prev, savedRecord }));

      onAddHistory({
        id: savedRecord?.id || Date.now(),
        created_at: new Date().toISOString(),
        annualincome: payload.annualIncome,
        calculated_old_tax: payload.oldRegimeTax,
        calculated_new_tax: payload.newRegimeTax,
        recommendation: payload.recommendation,
        savings: payload.savings
      });

      try {
        const cResp = await axios.get(`${import.meta.env.VITE_API_URL || 'https://finsightai.onrender.com'}/api/reports/${savedRecord.id}/cloudinary`, {
           headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
        setPublicReportUrl(cResp.data.url);
      } catch(e) { console.error('Failed fetching cloudinary link', e); }

      setSuccess("Tax analysis saved successfully.");
      setTimeout(() => { setSuccess(""); }, 2000);
    } catch (err) {
      console.error(err);
      setError((err as any)?.response?.data?.error || "Failed to save tax analysis");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="screen">
      <div className="mesh-bg" />
      <div className="page-container">
        <div className="page-title">Tax Calculator</div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', alignItems: 'start' }}>
          {/* Left Column */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="calc-card">
              <div className="calc-section-title">Basic Details</div>
              <div className="field-group">
                <span className="field-label">Annual Income</span>
                <input className="input" placeholder="e.g. 800000" type="number" value={basic.income} onChange={e => setBasic({ ...basic, income: e.target.value })} />
              </div>
              <div className="field-group">
                <span className="field-label">80C Investments</span>
                <input className="input" placeholder="e.g. 150000" type="number" value={basic.investments80c} onChange={e => setBasic({ ...basic, investments80c: e.target.value })} />
              </div>
              <div className="field-group">
                <span className="field-label">Rent Paid (HRA)</span>
                <input className="input" placeholder="e.g. 120000" type="number" value={basic.rent} onChange={e => setBasic({ ...basic, rent: e.target.value })} />
              </div>
            </div>

            <div className="calc-card">
              <div className="calc-section-title">Advanced Deductions</div>
              <div className="field-group">
                <span className="field-label">Medical</span>
                <input className="input" placeholder="0" type="number" value={advanced.medical} onChange={e => setAdvanced({ ...advanced, medical: e.target.value })} />
              </div>
              <div className="field-group">
                <span className="field-label">NPS</span>
                <input className="input" placeholder="0" type="number" value={advanced.nps} onChange={e => setAdvanced({ ...advanced, nps: e.target.value })} />
              </div>
              <div className="field-group">
                <span className="field-label">Education Loan</span>
                <input className="input" placeholder="0" type="number" value={advanced.eduLoan} onChange={e => setAdvanced({ ...advanced, eduLoan: e.target.value })} />
              </div>
            </div>

            <button
              className="btn-primary"
              onClick={handleCompute}
              disabled={loading}
              style={{ marginTop: 0 }}
            >
              {loading ? 'Analyzing...' : 'Run Tax Analysis'}
            </button>
          </div>

          {/* Right Column */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="calc-card" style={{ minHeight: '300px' }}>
              <div className="calc-section-title">Tax Result</div>
              {result ? (
                <div style={{ display: 'grid', gap: '16px' }}>
                  <div>
                    <div className="field-label">Old Regime Tax</div>
                    <div className="mono bold" style={{ fontSize: '1.15rem' }}>{(result.oldRegimeTax || 0).toLocaleString('en-IN')} Rs</div>
                  </div>
                  <div>
                    <div className="field-label">New Regime Tax</div>
                    <div className="mono bold" style={{ fontSize: '1.15rem' }}>{(result.newRegimeTax || 0).toLocaleString('en-IN')} Rs</div>
                  </div>
                  <div>
                    <div className="field-label" style={{ color: 'var(--primary)' }}>Recommendation</div>
                    <div className="bold" style={{ color: 'var(--primary)' }}>{result.recommendation || "New Regime"}</div>
                  </div>
                  <div>
                    <div className="field-label" style={{ color: '#059669' }}>Total Savings</div>
                    <div className="mono bold" style={{ fontSize: '1.15rem', color: '#059669' }}>{(result.savings || 0).toLocaleString('en-IN')} Rs</div>
                  </div>

                  <div style={{ display: 'flex', gap: '10px', marginTop: '12px' }}>
                    <button className="run-pill" onClick={handleSaveResult} disabled={saving} style={{ flex: 1 }}>
                      {saving ? 'Saving...' : 'Save Analysis'}
                    </button>
                    <button className="run-pill" onClick={() => { setResult(null); setError(""); setSuccess(""); setPublicReportUrl(""); }} style={{ flex: 1 }}>
                      Recalculate
                    </button>
                  </div>
                  {(publicReportUrl || result.savedRecord?.id) && (
                    <ShareReport fileUrl={publicReportUrl || `${import.meta.env.VITE_API_URL || 'https://finsightai.onrender.com'}/api/reports/${result.savedRecord?.id}/download`} />
                  )}
                </div>
              ) : (
                <div style={{ color: 'var(--text-secondary)', lineHeight: 1.7, fontSize: '0.9rem' }}>
                  Enter your income details and click "Run Tax Analysis" to see your results here.
                </div>
              )}
            </div>

            {/* Status messages */}
            <div className="calc-card" style={{ padding: '16px 20px' }}>
              {error ? (
                <div style={{ color: '#dc2626', textAlign: 'center', fontWeight: 600, fontSize: '0.88rem' }}>{error}</div>
              ) : success ? (
                <div style={{ color: '#059669', textAlign: 'center', fontWeight: 600, fontSize: '0.88rem' }}>{success}</div>
              ) : (
                <div style={{ color: 'var(--text-secondary)', textAlign: 'center', fontSize: '0.85rem' }}>
                  Status updates will appear here.
                </div>
              )}
            </div>

            {receiptSummary.count > 0 && (
              <div className="calc-card" style={{ padding: '14px 20px', background: 'rgba(13,148,136,0.05)', borderColor: 'rgba(13,148,136,0.15)' }}>
                <span style={{ fontSize: '0.88rem', color: 'var(--navy)' }}>
                  <strong>{receiptSummary.count}</strong> receipt{receiptSummary.count > 1 ? 's' : ''} worth <strong>{receiptSummary.total.toLocaleString('en-IN')} Rs</strong> will be auto-included in deductions
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default CalculatorScreen;
