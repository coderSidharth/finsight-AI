import { useEffect, useState } from 'react';
import { api } from '../api';

export default function ShareReport({ reportId }: { reportId: number }) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState('');

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  async function handle(action: 'preview' | 'download' | 'share') {
    setLoading(true);
    setMessage('');
    try {
      const response = await fetch(`${api}/reports/${reportId}/download`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        redirect: 'error',
        cache: 'no-store',
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || 'Unable to retrieve report.');
      }
      const blob = await response.blob();
      if (blob.type !== 'application/pdf') throw new Error('Expected a PDF report.');
      if (action === 'preview') {
        setPreview(URL.createObjectURL(blob));
      } else if (action === 'share') {
        const files = [new File([blob], 'report.pdf', { type: blob.type })];
        if (!navigator.canShare?.({ files })) {
          setMessage('File sharing is unavailable here. Use Download PDF instead.');
          return;
        }
        await navigator.share({ title: 'Tax estimate', files });
      } else {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'report.pdf';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setMessage(err instanceof Error ? err.message : 'Could not open the report.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="share-report-panel">
      <div className="share-report-grid">
        <button type="button" disabled={loading} className="run-pill share-report-button share-report-button-soft"
          onClick={() => preview ? setPreview('') : handle('preview')}>
          {preview ? 'Close preview' : 'Preview PDF'}
        </button>
        <button type="button" disabled={loading} className="run-pill share-report-button share-report-button-green"
          onClick={() => handle('download')}>Download PDF</button>
        {typeof navigator.share === 'function' &&
          <button type="button" disabled={loading} className="run-pill share-report-button share-report-button-primary"
            onClick={() => handle('share')}>Share a copy…</button>}
      </div>
      {preview && <iframe src={preview} title="Tax estimate preview" width="100%" height="460" />}
      <p role="status" className="share-report-message">{loading ? 'Preparing PDF…' : message}</p>
    </div>
  );
}
