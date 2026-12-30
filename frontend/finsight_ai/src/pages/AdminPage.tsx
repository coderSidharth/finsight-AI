import { api } from '../api';
import { isINR } from '../utils/receiptCurrency';
import { useState, useEffect } from 'react';
import axios from 'axios';

interface Receipt {
  id: number;
  vendor: string;
  amount: number;
  currency?: string;
  receipt_date: string;
  is_flagged: boolean;
  image_url: string;
  created_at: string;
  user_id: number;
  user_name?: string;
  user_email?: string;
}

interface TaxHistory {
  id: number;
  user_id: number;
  annualincome: number;
  calculated_old_tax: number;
  calculated_new_tax: number;
  savings: number;
  recommendation: string;
  tax_snapshot?: unknown;
  user_name?: string;
  user_email?: string;
  created_at: string;
}

function AdminPage() {
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [taxHistory, setTaxHistory] = useState<TaxHistory[]>([]);

  useEffect(() => {
    fetchReceipts();
    fetchTaxHistory();
  }, []);

  const fetchReceipts = async () => {
    try {
      const response = await axios.get(api + '/receipts', {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setReceipts(response.data.receipts || response.data);
    } catch (error) {
      console.error('Error fetching receipts:', error);
    }
  };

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

  const totalExpense = receipts.filter(r => isINR(r.currency)).reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const flaggedCount = receipts.filter(receipt => receipt.is_flagged).length;

  return (
    <div className="container mx-auto p-4">
      <h1 className="text-2xl font-bold mb-4">Admin Dashboard</h1>
      <div className="mb-4 grid grid-cols-2 gap-4">
        <div className="bg-blue-100 p-4 rounded">
          <h2 className="text-lg font-semibold">Total expenses · INR only</h2>
          <p className="text-2xl">₹{totalExpense.toFixed(2)}</p>
        </div>
        <div className="bg-red-100 p-4 rounded">
          <h2 className="text-lg font-semibold">Flagged Receipts</h2>
          <p className="text-2xl">{flaggedCount}</p>
        </div>
      </div>
      <div className="bg-white rounded shadow overflow-x-auto">
        <table className="min-w-full">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Vendor</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Amount</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">User</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Flagged</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {Array.isArray(receipts) && receipts.map((receipt) => (
              <tr key={receipt.id} className={receipt.is_flagged ? 'bg-red-50' : ''}>
                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{receipt.vendor}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{Number(receipt.amount || 0).toFixed(2)} {receipt.currency || 'Currency unknown'}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{receipt.receipt_date ? new Date(receipt.receipt_date).toLocaleDateString() : 'N/A'}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{receipt.user_name || receipt.user_email || `ID: ${receipt.user_id}`}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                  {receipt.is_flagged ? 'Yes' : 'No'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {(!Array.isArray(receipts) || receipts.length === 0) && (
          <p className="p-4 text-gray-500">No receipts found.</p>
        )}
      </div>

      <h1 className="text-2xl font-bold mt-8 mb-4">Tax Calculation History</h1>
      <div className="bg-white rounded shadow overflow-x-auto mb-8">
        <table className="min-w-full">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">User</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Income</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Old Tax</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">New Tax</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Recommendation</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {Array.isArray(taxHistory) && taxHistory.map((tax) => (
              <tr key={tax.id}>
                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{tax.user_name || tax.user_email || `ID: ${tax.user_id}`}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">₹{Number(tax.annualincome).toFixed(2)}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">₹{Number(tax.calculated_old_tax).toFixed(2)}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">₹{Number(tax.calculated_new_tax).toFixed(2)}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-green-600 font-semibold">{tax.tax_snapshot ? tax.recommendation : 'Legacy · recalculate'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {(!Array.isArray(taxHistory) || taxHistory.length === 0) && (
          <p className="p-4 text-gray-500">No tax history found.</p>
        )}
      </div>
    </div>
  );
}

export default AdminPage;
