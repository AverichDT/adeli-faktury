import { useEffect, useState } from 'react';
import { Download, FileText, RefreshCw } from 'lucide-react';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { errorMessage } from '../../domain/errors';
import { downloadBlob } from '../../lib/download';
import { createInvoicePdfBlob } from '../../pdf/invoicePdf';
import type { InvoicePdfInput } from '../../pdf/types';

interface PdfPreviewDialogProps {
  invoice: InvoicePdfInput;
  title: string;
  fileName: string;
  onClose: () => void;
}

type PreviewState =
  | { status: 'loading' }
  | { status: 'ready'; url: string; blob: Blob }
  | { status: 'error'; message: string };

/**
 * Modal with an in-browser PDF preview and a download button (used by the
 * editor). Mount it only while open so every opening starts with a fresh
 * "loading" state.
 */
export function PdfPreviewDialog({ invoice, title, fileName, onClose }: PdfPreviewDialogProps) {
  const { notify } = useToast();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; state: PreviewState } | null>(null);

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    createInvoicePdfBlob(invoice)
      .then((blob) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setResult({ attempt, state: { status: 'ready', url: createdUrl, blob } });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setResult({
          attempt,
          state: {
            status: 'error',
            message: errorMessage(error, 'Náhled PDF se nepodařilo vytvořit. Zkuste to prosím znovu.'),
          },
        });
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [invoice, attempt]);

  const state: PreviewState =
    result && result.attempt === attempt ? result.state : { status: 'loading' };

  const handleDownload = () => {
    if (state.status !== 'ready') return;
    downloadBlob(state.blob, fileName);
    notify('PDF bylo staženo do složky Stažené soubory.');
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      size="xl"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Zavřít
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleDownload}
            disabled={state.status !== 'ready'}
          >
            <Download size={17} aria-hidden="true" />
            Stáhnout PDF
          </button>
        </>
      }
    >
      <div className="pdf-preview-body" data-testid="pdf-preview">
        {state.status === 'loading' ? (
          <div className="pdf-preview-state" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <p className="pdf-preview-title">Vytvářím náhled PDF…</p>
            <p className="pdf-preview-text">Vše se počítá přímo ve vašem prohlížeči.</p>
          </div>
        ) : state.status === 'error' ? (
          <div className="pdf-preview-state" role="alert">
            <FileText size={30} aria-hidden="true" />
            <p className="pdf-preview-title">Náhled se nepodařilo vytvořit</p>
            <p className="pdf-preview-text">{state.message}</p>
            <button type="button" className="btn btn-secondary" onClick={() => setAttempt((value) => value + 1)}>
              <RefreshCw size={16} aria-hidden="true" />
              Zkusit znovu
            </button>
          </div>
        ) : (
          <iframe className="pdf-frame" src={state.url} title="Náhled PDF faktury" />
        )}
      </div>
    </Modal>
  );
}
