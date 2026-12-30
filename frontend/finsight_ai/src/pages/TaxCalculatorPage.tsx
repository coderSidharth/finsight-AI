import { api } from '../api';
import { useState } from 'react';
import axios from 'axios';
import type { HistoryEntry } from '../types/index.ts';
import ShareReport from '../components/ShareReports';

const fields = [
  ['annualIncome', 'Gross annual salary including HRA (up to ₹50 lakh)', 5000000],
  ['hraExemption', 'Eligible HRA exemption (not rent paid or HRA received)', 5000000],
  ['investments', 'Eligible section 80C deduction (up to ₹1,50,000)', 150000],
  ['otherDeductions', 'Other eligible old-regime deductions after all limits', 5000000],
] as const;
const rows = [
  ['standardDeduction', 'Standard deduction'], ['taxableIncome', 'Taxable income'],
  ['slabTax', 'Slab tax'], ['rebate', 'Less section 87A rebate'],
  ['marginalRelief', 'Less 87A marginal relief'], ['cess', 'Health & education cess (4%)'],
  ['tax', 'Estimated tax'],
] as const;
type Breakdown = Record<typeof rows[number][0], number>;
type Estimate = {
  oldRegime: Breakdown;
  newRegime: Breakdown;
  recommendation: string;
  savings: number;
  record?: HistoryEntry;
};
const money = (value: number) => '₹' + value.toLocaleString('en-IN');

export default function CalculatorScreen({ onAddHistory }: { onAddHistory: (e: HistoryEntry) => void }) {
  const [result, setResult] = useState<Estimate>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(form: HTMLFormElement, save: boolean) {
    const data = new FormData(form);
    const payload = {
      ...Object.fromEntries(fields.map(([key]) => [key, Number(data.get(key))])),
      residentUnder60SalaryOnly: data.has('confirmed'),
    };
    setBusy(true);
    setError('');
    try {
      const response = await axios.post<Estimate>(api + (save ? '/tax/save' : '/tax/calculate'), payload, {
        headers: { Authorization: 'Bearer ' + localStorage.getItem('token') },
      });
      setResult(response.data);
      if (response.data.record) onAddHistory(response.data.record);
    } catch (err) {
      setError((axios.isAxiosError(err) && err.response?.data?.error) || 'Request failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="screen">
    <div className="mesh-bg" />
    <div className="page-container">
      <h1 className="page-title">Salary tax · FY 2025–26 / AY 2026–27</h1>
      <div style={{ display: 'grid', gap: 20, gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,360px),1fr))' }}>
        <form className="calc-card" onChange={() => { setResult(undefined); setError(''); }}
          onSubmit={e => { e.preventDefault(); void submit(e.currentTarget, false); }}>
          <fieldset disabled={busy} style={{ border: 0, minWidth: 0 }}>
            <p>Enter whole rupees, including zero where applicable. Use verified eligible amounts only.
              The last three fields apply only to the old regime. Respect the combined ₹1,50,000 limit for 80C, 80CCC and 80CCD(1). Exclude duplicates and standard deductions.
              Receipts are never counted automatically.</p>
            {fields.map(([key, label, max]) => <label key={key} className="field-group" style={{ display: "block" }}>
              <span className="field-label">{label}</span>
              <input name={key} className="input" type="number" required min={0} max={max} step={1} />
            </label>)}
            <label><input type="checkbox" required name="confirmed" /> I am a resident individual under 60 throughout the year with ordinary salary only.
              No special-rate income, surcharge or additional new-regime deductions apply.</label>
            <button className="btn btn-primary" style={{ marginTop: 16, marginBottom: 12 }} type="submit">Calculate tax</button>
            {result && !result.record && <button type="button" className="btn btn-primary"
              onClick={e => void submit(e.currentTarget.form!, true)}>Save to history</button>}
          </fieldset>
          {busy && <p role="status">Processing…</p>}
          {error && <p role="alert">{error}</p>}
        </form>
        <section className="calc-card" aria-live="polite">
          <h2 className="calc-section-title">Regime comparison</h2>
          <p>Standard deduction up to ₹50,000 old or ₹75,000 new. Taxable income and estimated tax rounded to ₹10. Before TDS and other credits.</p>
          {result && <>
            <table style={{ width: '100%', textAlign: 'right' }}>
              <thead><tr><th></th><th>Old</th><th>New</th></tr></thead>
              <tbody>{rows.map(([key, label]) => <tr key={key}>
                <th style={{ textAlign: 'left', paddingBlock: 8 }}>{label}</th>
                <td>{money(result.oldRegime[key])}</td><td>{money(result.newRegime[key])}</td>
              </tr>)}</tbody>
            </table>
            <h3>{result.recommendation} · Difference {money(result.savings)}</h3>
            {result.record && <>
              <p>Saved to history</p>
              <ShareReport reportId={result.record.id} />
            </>}
          </>}
        </section>
      </div>
    </div>
  </div>;
}
