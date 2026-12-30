import { api } from '../api';
import { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import type { Receipt } from '../types/index.ts';
const DOC_TYPES = ["Rent Receipt", "Form 16", "Investment Proof", "Medical Bills", "Bank Statement"];

function FilesScreen() {
  const [activeType, setActiveType] = useState("Rent Receipt");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchReceipts();
  }, []);

  const fetchReceipts = async () => {
    try {
      const response = await axios.get(api + '/receipts', {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setReceipts(response.data.receipts || []);
    } catch (err) {
      console.error('Failed to fetch receipts', err);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError("");
    if (e.target.files && e.target.files.length > 0) {
      setFile(e.target.files[0]);
    }
  };

  const handleTypeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setActiveType(e.target.value);
  };

  const handleUpload = async () => {
    if (!file) {
      setUploadError("Please browse and select a file first");
      return;
    }
    setLoading(true);
    setUploadError("");
    setToast("");

    const formData = new FormData();
    formData.append('receipt', file);
    formData.append('category', activeType);

    try {
      await axios.post(api + '/upload', formData, {
        timeout: 9500,
        headers: {
          'Content-Type': 'multipart/form-data',
          Authorization: `Bearer ${localStorage.getItem('token')}`
        },
      });
      setToast("Uploaded to vault successfully");
      setFile(null);
      setShowUploadModal(false);
      fetchReceipts();
    } catch (err) {
      const response = axios.isAxiosError(err) ? err.response : undefined;
      const reason = response?.data?.type;
      // Avoid presenting raw provider diagnostics from older API deployments.
      if (response?.status === 401) {
        setUploadError('Please sign in again before uploading.');
      } else if (reason === 'UNSUPPORTED_CURRENCY') {
        setUploadError('Only receipts clearly marked INR or ₹ are accepted. No currency conversion is available.');
      } else if (reason === 'INVALID_AMOUNT') {
        setUploadError('We couldn’t read a valid INR total. Please check the amount and try a clearer copy.');
      } else if (reason === 'FILE_TOO_LARGE') {
        setUploadError('Choose a file up to 10 MB.');
      } else if (reason === 'PDF_PAGE_LIMIT') {
        setUploadError('Please upload one receipt with at most three pages.');
      } else if (reason === 'PDF_PROCESSING_FAILED' || file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
        setUploadError('We couldn’t process this PDF. Please try a clear PNG or JPG.');
      } else if (reason === 'EXTRACTION_TIMEOUT' || (axios.isAxiosError(err) && err.code === 'ECONNABORTED')) {
        setUploadError('Receipt analysis timed out. Please try again.');
      } else if (reason === 'UNSUPPORTED_FILE') {
        setUploadError('Please select a PNG, JPG or PDF file.');
      } else {
        setUploadError('We couldn’t upload this receipt. Please check your connection and try again.');
      }
    } finally {
      setLoading(false);
      setTimeout(() => setToast(""), 3000);
    }
  };

  const openReceipt = async (receipt: Receipt, download: boolean) => {
    try {
      const local = receipt.file_path === `/api/receipts/${receipt.id}/file`;
      const url = local ? `${api}/receipts/${receipt.id}/file` : receipt.file_path;
      if (!local && !/^https:\/\//i.test(url)) throw new Error('Invalid receipt URL');
      const response = await fetch(url, {
        headers: local ? { Authorization: `Bearer ${localStorage.getItem('token')}` } : {},
        redirect: 'error',
      });
      if (!response.ok) throw new Error('Receipt unavailable');
      const blob = await response.blob();
      const type = blob.type === 'application/octet-stream' ? receipt.file_type : blob.type;
      const extensions: Record<string, string> = {
        'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png',
      };
      if (!Object.hasOwn(extensions, type)) throw new Error('Unsupported file type');
      const objectUrl = URL.createObjectURL(new Blob([blob], { type }));
      if (download) {
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = `receipt-${receipt.id}.${extensions[type]}`;
        link.click();
      } else {
        window.open(objectUrl, '_blank', 'noopener,noreferrer');
      }
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch {
      setToast('Could not open this receipt. Check file access and try again.');
      setTimeout(() => setToast(''), 3000);
    }
  };

  const handleDelete = async (receiptId: number) => {
    if (!window.confirm('Delete this file permanently?')) {
      return;
    }

    try {
      await axios.delete(`${api}/receipts/${receiptId}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setToast('File deleted successfully');
      fetchReceipts();
    } catch (err) {
      console.error('Delete error:', err);
      setToast((err as any)?.response?.data?.error || 'Failed to delete file');
    } finally {
      setTimeout(() => setToast(''), 3000);
    }
  };

  return (
    <div className="screen">
      <div className="history-wrapper">
        <div className="files-header">
          <div className="page-title" style={{ marginBottom: 0 }}>Files</div>
          <button
            onClick={() => { setFile(null); setUploadError(''); setShowUploadModal(true); }}
            className="table-btn table-btn-blue"
          >
            Upload Document
          </button>
        </div>

        {receipts.length > 0 ? (
          <div className="history-table-wrapper">
            <table className="history-table">
              <thead>
                <tr>
                  <th>Vendor</th>
                  <th>Amount</th>
                  <th>Category</th>
                  <th>Flags</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {receipts.map(r => (
                  <tr key={r.id}>
                    <td className="bold">{r.vendor}</td>
                    <td className="mono">{r.amount} {r.currency || 'Currency unknown'}</td>
                    <td>{r.category || 'Other'}</td>
                    <td>
                      {r.is_flagged ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          {r.anomaly_reasons && r.anomaly_reasons.length > 0 ? (
                            r.anomaly_reasons.map((reasonObj: any, idx: number) => {
                              let typeStr = '';
                              let severityStr = 'low';

                              if (typeof reasonObj === 'object' && reasonObj !== null) {
                                typeStr = reasonObj.type || reasonObj.message || 'Flagged';
                                severityStr = reasonObj.severity ? String(reasonObj.severity).toLowerCase() : 'low';
                              } else {
                                typeStr = String(reasonObj);
                                severityStr = typeStr.toLowerCase().includes('high') ? 'high' : typeStr.toLowerCase().includes('medium') ? 'medium' : 'low';
                              }

                              typeStr = typeStr.replace(/_/g, ' ')
                                .split(' - ')[0]
                                .split(':')[1]?.split(",")[0] || typeStr;
                              typeStr = typeStr.replace(/["'{}]/g, '').trim();
                              typeStr = typeStr.charAt(0).toUpperCase() + typeStr.slice(1);

                              const color = (severityStr === 'high' || severityStr === 'critical') ? '#dc2626'
                                : severityStr === 'medium' ? '#f97316'
                                  : '#ea580c';

                              return (
                                <div key={idx} style={{ fontSize: '0.8rem', color, fontWeight: 600 }}>
                                  <span className="capitalize">{typeStr.toString()}</span>
                                </div>
                              );
                            })
                          ) : (
                            <div style={{ fontSize: '0.8rem', color: '#e74c3c', fontWeight: 500 }}>
                              • Review needed
                            </div>
                          )}
                        </div>
                      ) : (
                        <div style={{ fontSize: '0.8rem', color: '#059669', fontWeight: 600 }}>✓ Clean</div>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button onClick={() => openReceipt(r, false)} title="Preview file" className="table-btn table-btn-blue">Preview</button>
                        <button onClick={() => openReceipt(r, true)} title="Download file" className="table-btn table-btn-green">Download</button>
                        <button onClick={() => handleDelete(r.id)} title="Delete file" className="table-btn table-btn-red">Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ padding: '60px', textAlign: 'center', color: 'var(--text-secondary)' }}>
            No documents uploaded yet. Click "Upload Document" to add your first document.
          </div>
        )}
      </div>

      {showUploadModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(17,24,39,0.6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1000,
          backdropFilter: 'blur(4px)'
        }}>
          <div className="card" style={{
            padding: '32px 40px',
            width: '100%', maxWidth: '440px',
            maxHeight: '92vh', overflowY: 'auto',
            boxShadow: 'var(--shadow-lg)'
          }}>
            <h3 style={{ marginBottom: '24px', textAlign: 'center', fontSize: '1.4rem', fontWeight: 600, color: 'var(--navy)' }}>
              Upload Document
            </h3>
            
            <div className="field-group">
              <span className="field-label">Document Category</span>
              <select className="select" value={activeType} onChange={handleTypeChange}>
                {DOC_TYPES.map(type => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <p><strong>INR or ₹ only.</strong> Foreign, mixed and unclear currencies are rejected. No conversion is performed.</p>
              <p>External providers receive images, rendered PDF pages or extracted text for analysis. Cloud storage and optional text recognition may also receive the original before we check its currency.</p>
              <span className="field-label">PDF (up to 3 pages), JPG or PNG · 10 MB max</span>
              <input
                type="file"
                ref={fileInputRef}
                disabled={loading}
                onChange={handleFileChange}
                accept=".pdf,.jpg,.jpeg,.png"
                className="input"
                style={{ padding: '10px 14px', background: 'var(--bg)' }}
              />
            </div>

            {uploadError && <p role="alert" style={{ color: '#b91c1c' }}>{uploadError}</p>}
            <div style={{ display: 'flex', gap: '12px', marginTop: '28px' }}>
              <button className="btn-primary" onClick={handleUpload} disabled={loading} style={{ margin: 0, flex: 1 }}>
                {loading ? 'Uploading...' : 'Upload'}
              </button>
              <button 
                onClick={() => setShowUploadModal(false)}
                disabled={loading}
                className="btn-primary"
                style={{ margin: 0, flex: 1, background: 'var(--border-light)', color: 'var(--navy)', border: '1px solid var(--border)' }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast" style={{
          background: toast.toLowerCase().includes('success') ? '#059669' : '#dc2626'
        }}>
          {toast}
        </div>
      )}
    </div>
  );
}

export default FilesScreen;
