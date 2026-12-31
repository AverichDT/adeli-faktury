import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  Bell,
  CircleCheck,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  FileText,
  Mail,
  RefreshCw,
  Receipt,
  RotateCcw,
  Send,
} from 'lucide-react';
import { useInvoice } from '../../data/hooks';
import {
  duplicateInvoiceAsDraft,
  recordInvoiceEmailSent,
  setInvoicePaid,
  voidInvoice,
} from '../../data/repositories';
import { formatDateCs, formatDateTimeCs } from '../../domain/dates';
import {
  buildInvoiceEmailDraft,
  buildInvoiceReminderDraft,
  buildPdfFileName,
  type InvoiceEmailKind,
} from '../../domain/email';
import { errorMessage, ValidationError } from '../../domain/errors';
import { calculateLineAmountHaler, formatMoney, formatPriceCs, formatQuantityCs } from '../../domain/money';
import type { Invoice } from '../../domain/types';
import { createInvoicePdfBlob, openPdfInNewTab, downloadBlob } from '../../pdf/invoicePdf';
import { pdfInputFromInvoice } from '../../pdf/types';
import { preloadGoogleIdentityServices } from '../../lib/gmail/client';
import { getGmailClientId } from '../../lib/gmail/config';
import { sendInvoiceEmailViaGmail } from '../../lib/gmail/sendInvoiceEmail';
import { Alert, EmptyState, InvoiceSentBadge, LoadingBlock, StatusBadge } from '../../components/ui';
import { ConfirmDialog, Modal } from '../../components/Modal';
import { useToast } from '../../components/Toast';

/* ------------------------------------------------------------------ */
/* Route component                                                     */
/* ------------------------------------------------------------------ */

export function InvoiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const invoice = useInvoice(id);

  if (invoice === undefined) {
    return <LoadingBlock label="Načítám fakturu…" />;
  }
  if (invoice === null) {
    return (
      <EmptyState
        icon={<Receipt size={30} />}
        title="Faktura nebyla nalezena"
        description="Možná je odkaz nesprávný, nebo byla data obnovena z jiné zálohy."
        action={
          <Link to="/faktury" className="btn btn-primary">
            Zpět na faktury
          </Link>
        }
      />
    );
  }
  if (invoice.status === 'draft') {
    return <Navigate to={`/faktury/${invoice.id}/upravit`} replace />;
  }
  return <InvoiceDetail key={invoice.id} invoice={invoice} />;
}

/* ------------------------------------------------------------------ */
/* Detail                                                              */
/* ------------------------------------------------------------------ */

type PdfState =
  | { status: 'loading' }
  | { status: 'ready'; url: string; blob: Blob }
  | { status: 'error'; message: string };

function InvoiceDetail({ invoice }: { invoice: Invoice }) {
  const navigate = useNavigate();
  const { notify } = useToast();

  const number = invoice.number ?? '—';
  const buyer = invoice.buyer;
  const supplier = invoice.supplier;
  const totalHaler = invoice.totalHaler ?? 0;

  /* ------------------------------ PDF ------------------------------- */

  const pdfInput = useMemo(() => pdfInputFromInvoice(invoice), [invoice]);
  const [pdfAttempt, setPdfAttempt] = useState(0);
  const [pdfResult, setPdfResult] = useState<{ key: string; state: PdfState } | null>(null);
  const pdfKey = `${invoice.id}:${invoice.status}:${invoice.updatedAt}:${pdfAttempt}`;

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;
    createInvoicePdfBlob(pdfInput)
      .then((blob) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setPdfResult({ key: pdfKey, state: { status: 'ready', url: createdUrl, blob } });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setPdfResult({
          key: pdfKey,
          state: {
            status: 'error',
            message: errorMessage(error, 'PDF se nepodařilo vytvořit. Zkuste to prosím znovu.'),
          },
        });
      });
    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [pdfInput, pdfKey]);

  const pdfState: PdfState =
    pdfResult && pdfResult.key === pdfKey ? pdfResult.state : { status: 'loading' };

  const handleDownload = () => {
    if (pdfState.status !== 'ready') return;
    downloadBlob(pdfState.blob, buildPdfFileName(invoice.number));
    notify('PDF bylo staženo do složky Stažené soubory.');
  };

  const handleOpenPdf = () => {
    if (pdfState.status !== 'ready') return;
    openPdfInNewTab(pdfState.blob);
  };

  /* ------------------------ Duplicate / void ------------------------ */

  const [duplicating, setDuplicating] = useState(false);
  const [paidBusy, setPaidBusy] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [voidBusy, setVoidBusy] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);

  const handleTogglePaid = async () => {
    if (paidBusy) return;
    const wasPaid = invoice.status === 'paid';
    setPaidBusy(true);
    try {
      await setInvoicePaid(invoice.id, !wasPaid);
      notify(
        wasPaid
          ? `Faktura č. ${number} už není označená jako zaplacená.`
          : `Faktura č. ${number} byla označena jako zaplacená.`,
      );
    } catch (error) {
      notify(errorMessage(error, 'Stav zaplacení se nepodařilo změnit.'), 'error');
    } finally {
      setPaidBusy(false);
    }
  };

  const handleDuplicate = async () => {
    setDuplicating(true);
    try {
      const draft = await duplicateInvoiceAsDraft(invoice.id);
      notify('Byl vytvořen nový koncept podobné faktury. Zkontrolujte údaje a vystavte ho.');
      navigate(`/faktury/${draft.id}/upravit`);
    } catch (error) {
      notify(errorMessage(error, 'Podobnou fakturu se nepodařilo vytvořit.'), 'error');
    } finally {
      setDuplicating(false);
    }
  };

  const openVoidDialog = () => {
    setVoidReason('');
    setVoidError(null);
    setVoidOpen(true);
  };

  const handleVoid = async () => {
    setVoidBusy(true);
    setVoidError(null);
    try {
      await voidInvoice(invoice.id, voidReason);
      setVoidOpen(false);
      setVoidReason('');
      notify(`Faktura č. ${number} byla stornována. Číslo zůstává v archivu zachované.`);
    } catch (error) {
      if (error instanceof ValidationError) {
        setVoidError(error.issues.map((issue) => issue.message).join(' '));
      } else {
        setVoidError(errorMessage(error, 'Fakturu se nepodařilo stornovat.'));
      }
    } finally {
      setVoidBusy(false);
    }
  };

  /* ------------------------------ Email ----------------------------- */

  const [emailMode, setEmailMode] = useState<InvoiceEmailKind | null>(null);
  const [emailSending, setEmailSending] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailRecordWarning, setEmailRecordWarning] = useState<string | null>(null);
  const [emailSent, setEmailSent] = useState<{ to: string; mode: InvoiceEmailKind } | null>(null);
  const gmailConfigured = Boolean(getGmailClientId());
  const emailOpen = emailMode !== null;
  const emailInput = useMemo(
    () => ({
      customerEmail: buyer?.email ?? '',
      invoiceNumber: number,
      totalHaler,
      dueDate: invoice.dueDate,
      supplierName: supplier?.name ?? '',
    }),
    [buyer?.email, number, totalHaler, invoice.dueDate, supplier?.name],
  );
  const emailDraft = useMemo(
    () =>
      emailMode === 'reminder'
        ? buildInvoiceReminderDraft(emailInput)
        : buildInvoiceEmailDraft(emailInput),
    [emailInput, emailMode],
  );

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(`Předmět: ${emailDraft.subject}\n\n${emailDraft.body}`);
      notify('Text e-mailu byl zkopírován do schránky.');
    } catch {
      notify('Text se nepodařilo zkopírovat. Označte ho prosím myší a zkopírujte ručně.', 'error');
    }
  };

  const openEmailDialog = (mode: InvoiceEmailKind) => {
    setEmailMode(mode);
    setEmailError(null);
    setEmailRecordWarning(null);
    setEmailSent(null);
    if (gmailConfigured) preloadGoogleIdentityServices();
  };

  const closeEmailDialog = () => {
    setEmailMode(null);
    setEmailError(null);
    setEmailRecordWarning(null);
  };

  const handleSendGmail = async () => {
    if (emailSending || pdfState.status !== 'ready' || !emailMode) return;
    const mode = emailMode;
    setEmailError(null);
    setEmailRecordWarning(null);
    setEmailSent(null);
    setEmailSending(true);
    try {
      await sendInvoiceEmailViaGmail({
        to: emailDraft.to,
        subject: emailDraft.subject,
        body: emailDraft.body,
        fromName: supplier?.name ?? '',
        replyTo: supplier?.email ?? '',
        attachment: {
          fileName: buildPdfFileName(invoice.number),
          blob: pdfState.blob,
          contentType: 'application/pdf',
        },
      });
      let recordWarning: string | null = null;
      try {
        await recordInvoiceEmailSent(invoice.id, mode);
      } catch (error) {
        recordWarning = errorMessage(
          error,
          'Datum odeslání se nepodařilo uložit do místních dat.',
        );
      }
      setEmailSent({ to: emailDraft.to, mode });
      setEmailRecordWarning(recordWarning);
      notify(
        mode === 'reminder'
          ? `Upomínka k faktuře č. ${number} byla odeslána na ${emailDraft.to}.`
          : `E-mail s fakturou č. ${number} byl odeslán na ${emailDraft.to}.`,
      );
      if (recordWarning) {
        notify(`E-mail byl odeslán, ale datum odeslání se nepodařilo uložit: ${recordWarning}`, 'error');
      }
    } catch (error) {
      const message = errorMessage(error, 'E-mail se nepodařilo odeslat přes Gmail.');
      setEmailError(message);
      notify(message, 'error');
    } finally {
      setEmailSending(false);
    }
  };

  /* ------------------------------ Render ---------------------------- */

  const isVoided = invoice.status === 'voided';
  const isPaid = invoice.status === 'paid';
  const isIssued = invoice.status === 'issued';
  const isFinalized = isIssued || isPaid;
  const hasCustomerEmail = Boolean(buyer?.email);

  return (
    <div className="detail-page">
      <Link to="/faktury" className="back-link">
        <ArrowLeft size={17} aria-hidden="true" />
        Zpět na faktury
      </Link>

      <div className="page-header">
        <div>
          <p className="eyebrow">
            {isVoided ? 'Stornovaná faktura' : isPaid ? 'Zaplacená faktura' : 'Vystavená faktura'}
          </p>
          <div className="title-line">
            <h1 className="page-title">Faktura č. {number}</h1>
            <StatusBadge status={invoice.status} />
            <InvoiceSentBadge sentAt={invoice.sentAt} />
          </div>
          <p className="page-subtitle">
            {invoice.studentName ? `${invoice.studentName} · ` : ''}
            {buyer?.name ?? 'Odběratel'} · {formatMoney(totalHaler)} · splatnost {formatDateCs(invoice.dueDate)}
          </p>
        </div>
      </div>

      <div className="detail-actions actions-row">
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleDownload}
          disabled={pdfState.status !== 'ready'}
        >
          <Download size={17} aria-hidden="true" />
          Stáhnout PDF
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleOpenPdf}
          disabled={pdfState.status !== 'ready'}
          title="Otevře PDF v nové kartě prohlížeče, odkud ho můžete vytisknout."
        >
          <ExternalLink size={17} aria-hidden="true" />
          Otevřít pro tisk
        </button>
        {isFinalized ? (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => openEmailDialog('invoice')}
            disabled={!hasCustomerEmail}
            title={hasCustomerEmail ? undefined : 'Odběratel nemá vyplněný e-mail. Doplňte ho v jeho kartě.'}
          >
            <Mail size={17} aria-hidden="true" />
            E-mail
          </button>
        ) : null}
        {isIssued ? (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => openEmailDialog('reminder')}
            disabled={!hasCustomerEmail}
            title={
              hasCustomerEmail
                ? 'Znovu odešle fakturu jako upomínku úhrady.'
                : 'Odběratel nemá vyplněný e-mail. Doplňte ho v jeho kartě.'
            }
            data-testid="invoice-send-reminder"
          >
            <Bell size={17} aria-hidden="true" />
            Poslat upomínku
          </button>
        ) : null}
        {isFinalized ? (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleTogglePaid}
            disabled={paidBusy}
            data-testid="invoice-toggle-paid"
          >
            {isPaid ? (
              <RotateCcw size={17} aria-hidden="true" />
            ) : (
              <CircleCheck size={17} aria-hidden="true" />
            )}
            {paidBusy
              ? 'Ukládám…'
              : isPaid
                ? 'Zrušit označení jako zaplaceno'
                : 'Označit jako zaplaceno'}
          </button>
        ) : null}
        <button type="button" className="btn btn-secondary" onClick={handleDuplicate} disabled={duplicating}>
          <FilePlus2 size={17} aria-hidden="true" />
          {duplicating ? 'Vytvářím koncept…' : 'Vytvořit podobnou fakturu'}
        </button>
        {isFinalized ? (
          <button type="button" className="btn btn-danger-outline" onClick={openVoidDialog}>
            <Ban size={17} aria-hidden="true" />
            Stornovat fakturu
          </button>
        ) : null}
      </div>

      {isPaid ? (
        <Alert tone="success" title="Faktura je zaplacená">
          <p>
            Faktura č. <strong>{number}</strong> byla označena jako zaplacená
            {invoice.paidAt ? ` ${formatDateTimeCs(invoice.paidAt)}` : ''}. PDF zaplacené faktury obsahuje odznak
            ZAPLACENO a neobsahuje QR platbu.
          </p>
        </Alert>
      ) : null}

      {isVoided ? (
        <Alert tone="warning" title="Tato faktura je stornovaná a neplatná">
          <p>
            Stornována {formatDateTimeCs(invoice.voidedAt)}. Číslo <strong>{number}</strong> zůstává v archivu
            zachované a už se znovu nepřidělí. PDF nese vodoznak STORNOVÁNO a neobsahuje QR platbu.
          </p>
          {invoice.voidReason ? (
            <p className="void-reason">
              Interní důvod: <span>{invoice.voidReason}</span>{' '}
              <span className="muted">(jen pro vaši evidenci, na faktuře se nezobrazuje)</span>
            </p>
          ) : null}
        </Alert>
      ) : null}

      {!hasCustomerEmail && isFinalized ? (
        <Alert tone="info" title="Odběratel nemá e-mail">
          E-mailovou šablonu půjde otevřít, jakmile odběrateli doplníte e-mail v jeho kartě. PDF můžete poslat i
          ručně – stačí ho stáhnout.
        </Alert>
      ) : null}

      <div className="detail-layout">
        <section className="card pdf-card" aria-labelledby="detail-pdf-heading">
          <div className="card-head-row">
            <div>
              <h2 className="card-title" id="detail-pdf-heading">
                Náhled PDF
              </h2>
              <p className="card-subtitle">
                Přesně tak vypadá stažený soubor. PDF se vytváří přímo ve vašem prohlížeči.
              </p>
            </div>
          </div>

          <div className="pdf-preview-body pdf-preview-embedded" data-testid="invoice-pdf-preview">
            {pdfState.status === 'loading' ? (
              <div className="pdf-preview-state" role="status" aria-live="polite">
                <span className="spinner" aria-hidden="true" />
                <p className="pdf-preview-title">Vytvářím PDF faktury…</p>
                <p className="pdf-preview-text">Obvykle to trvá jen chvilku.</p>
              </div>
            ) : pdfState.status === 'error' ? (
              <div className="pdf-preview-state" role="alert">
                <FileText size={30} aria-hidden="true" />
                <p className="pdf-preview-title">PDF se nepodařilo vytvořit</p>
                <p className="pdf-preview-text">{pdfState.message}</p>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setPdfAttempt((value) => value + 1)}
                >
                  <RefreshCw size={16} aria-hidden="true" />
                  Zkusit znovu
                </button>
              </div>
            ) : (
              <iframe
                className="pdf-frame pdf-frame-embedded"
                src={pdfState.url}
                title={`Náhled PDF faktury ${number}`}
                data-testid="invoice-pdf-frame"
              />
            )}
          </div>
        </section>

        <aside className="detail-aside">
          <section className="card" aria-labelledby="detail-info-heading">
            <h2 className="card-title" id="detail-info-heading">
              Detaily faktury
            </h2>
            <dl className="kv kv-compact">
              <dt>Student</dt>
              <dd>{invoice.studentName ?? '—'}</dd>
              <dt>Odběratel</dt>
              <dd>{buyer?.name ?? '—'}</dd>
              <dt>Adresa</dt>
              <dd>
                {buyer?.street}
                <br />
                {buyer?.postalCode} {buyer?.city}
              </dd>
              {buyer?.ico ? (
                <>
                  <dt>IČO</dt>
                  <dd>{buyer.ico}</dd>
                </>
              ) : null}
              {buyer?.dic ? (
                <>
                  <dt>DIČ</dt>
                  <dd>{buyer.dic}</dd>
                </>
              ) : null}
              <dt>Datum vystavení</dt>
              <dd>{formatDateCs(invoice.issueDate)}</dd>
              <dt>Datum splatnosti</dt>
              <dd>{formatDateCs(invoice.dueDate)}</dd>
              <dt>Forma úhrady</dt>
              <dd>{invoice.paymentMethod === 'bank_transfer' ? 'Převodem na účet' : 'Hotově'}</dd>
              {invoice.variableSymbol ? (
                <>
                  <dt>Variabilní symbol</dt>
                  <dd>{invoice.variableSymbol}</dd>
                </>
              ) : null}
              {invoice.paymentMethod === 'bank_transfer' ? (
                <>
                  <dt>Číslo účtu</dt>
                  <dd>{supplier?.bankAccount || '—'}</dd>
                  <dt>IBAN</dt>
                  <dd className="break-word">{supplier?.iban || '—'}</dd>
                </>
              ) : null}
              <dt>Celkem k úhradě</dt>
              <dd>
                <strong>{formatMoney(totalHaler)}</strong>
              </dd>
              {invoice.note.trim() ? (
                <>
                  <dt>Poznámka</dt>
                  <dd>{invoice.note}</dd>
                </>
              ) : null}
              <dt>Vystaveno</dt>
              <dd>{formatDateTimeCs(invoice.issuedAt)}</dd>
              {invoice.sentAt ? (
                <>
                  <dt>Odesláno</dt>
                  <dd>{formatDateTimeCs(invoice.sentAt)}</dd>
                </>
              ) : null}
              {invoice.reminderSentAt ? (
                <>
                  <dt>Upomínka odeslána</dt>
                  <dd>{formatDateTimeCs(invoice.reminderSentAt)}</dd>
                </>
              ) : null}
              {invoice.paidAt ? (
                <>
                  <dt>Zaplaceno</dt>
                  <dd>{formatDateTimeCs(invoice.paidAt)}</dd>
                </>
              ) : null}
              {isVoided ? (
                <>
                  <dt>Stornováno</dt>
                  <dd>{formatDateTimeCs(invoice.voidedAt)}</dd>
                </>
              ) : null}
            </dl>
          </section>

          <section className="card" aria-labelledby="detail-lines-heading">
            <h2 className="card-title" id="detail-lines-heading">
              Položky
            </h2>
            <ul className="detail-lines">
              {invoice.lines.map((line) => {
                const amount = calculateLineAmountHaler(line);
                return (
                  <li key={line.id}>
                    <div className="detail-line-main">
                      <span className="detail-line-desc">{line.description}</span>
                      <span className="detail-line-meta">
                        {formatQuantityCs(line.quantity)} {line.unit} × {formatPriceCs(line.unitPrice)} Kč
                      </span>
                    </div>
                    <span className="detail-line-amount">{amount != null ? formatMoney(amount) : '—'}</span>
                  </li>
                );
              })}
            </ul>
            <div className="detail-lines-total">
              <span>Celkem</span>
              <strong>{formatMoney(totalHaler)}</strong>
            </div>
          </section>
        </aside>
      </div>

      {/* E-mail modal ---------------------------------------------------- */}
      <Modal
        open={emailOpen}
        onClose={closeEmailDialog}
        title={`${emailMode === 'reminder' ? 'Upomínka' : 'E-mail'} k faktuře č. ${number}`}
        size="lg"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={closeEmailDialog}>
              Zavřít
            </button>
            <button type="button" className="btn btn-secondary" onClick={handleCopyEmail}>
              <Copy size={16} aria-hidden="true" />
              Zkopírovat text
            </button>
            <button type="button" className="btn btn-secondary" onClick={handleDownload} disabled={pdfState.status !== 'ready'}>
              <Download size={16} aria-hidden="true" />
              Stáhnout PDF
            </button>
            {gmailConfigured ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSendGmail}
                disabled={emailSending || pdfState.status !== 'ready'}
                data-testid="email-gmail-send"
              >
                <Send size={16} aria-hidden="true" />
                {emailSending
                  ? 'Odesílám…'
                  : emailSent
                    ? emailMode === 'reminder'
                      ? 'Odeslat upomínku znovu'
                      : 'Odeslat znovu přes Gmail'
                    : emailMode === 'reminder'
                      ? 'Odeslat upomínku přes Gmail'
                      : 'Odeslat přes Gmail'}
              </button>
            ) : null}
          </>
        }
      >
        {gmailConfigured ? (
          emailSent ? (
            <Alert
              tone="success"
              title={emailSent.mode === 'reminder' ? 'Upomínka byla odeslána' : 'E-mail byl odeslán'}
            >
              {emailSent.mode === 'reminder'
                ? `Upomínka k faktuře č. ${number} byla odeslána přes Gmail na adresu `
                : 'Faktura byla odeslána přes Gmail na adresu '}
              <strong>{emailSent.to}</strong>.
            </Alert>
          ) : (
            <Alert
              tone="info"
              title={emailMode === 'reminder' ? 'Odeslání upomínky přes Gmail' : 'Odeslání přes Gmail'}
            >
              {emailMode === 'reminder'
                ? 'Upomínka se odešle z přihlášeného Gmailu a PDF faktury se přiloží automaticky. Při prvním odeslání se může otevřít přihlášení k účtu Google.'
                : 'E-mail se odešle z přihlášeného Gmailu a PDF faktury se přiloží automaticky. Při prvním odeslání se může otevřít přihlášení k účtu Google.'}
            </Alert>
          )
        ) : (
          <Alert tone="info" title="Gmail zatím není nastavený">
            <p>
              Pro odesílání e-mailů přímo z aplikace doplňte Google Client ID v{' '}
              <Link to="/nastaveni#gmail" onClick={closeEmailDialog}>
                Nastavení → Odesílání e-mailů přes Gmail
              </Link>
              .
            </p>
          </Alert>
        )}
        {emailRecordWarning ? (
          <Alert tone="warning" title="Datum odeslání se nepodařilo uložit">
            {emailRecordWarning}
          </Alert>
        ) : null}
        {emailError ? (
          <Alert tone="danger" title="E-mail se nepodařilo odeslat">
            {emailError}
          </Alert>
        ) : null}
        <dl className="email-preview">
          <dt>Komu</dt>
          <dd data-testid="email-to">{emailDraft.to}</dd>
          <dt>Předmět</dt>
          <dd data-testid="email-subject">{emailDraft.subject}</dd>
          <dt>Text zprávy</dt>
          <dd>
            <pre className="email-body" data-testid="email-body">
              {emailDraft.body}
            </pre>
          </dd>
        </dl>
      </Modal>

      {/* Void modal ------------------------------------------------------ */}
      <ConfirmDialog
        open={voidOpen}
        title="Stornovat fakturu?"
        confirmLabel="Stornovat fakturu"
        cancelLabel="Zrušit"
        tone="danger"
        busy={voidBusy}
        onCancel={() => {
          if (!voidBusy) setVoidOpen(false);
        }}
        onConfirm={handleVoid}
      >
        <p>
          Fakturu č. <strong>{number}</strong> označíme jako stornovanou. Číslo zůstane v archivu zachované a už se
          znovu nepřidělí. Fakturu nebude možné vrátit zpět ani znovu vystavit – pokud potřebujete novou, použijte
          „Vytvořit podobnou fakturu“.
        </p>
        {isPaid ? (
          <p>
            Faktura je označená jako <strong>zaplacená</strong>. Stornováním ji označíte jako neplatnou; datum
            zaplacení zůstane v detailu jako historický údaj.
          </p>
        ) : null}
        <p className="muted">
          PDF stornované faktury dostane vodoznak STORNOVÁNO, text „Faktura je stornovaná a neplatná.“ a nebude
          obsahovat QR platbu.
        </p>
        <div className="field">
          <label className="field-label" htmlFor="void-reason">
            Interní důvod stornování (nepovinné)
          </label>
          <textarea
            id="void-reason"
            className="textarea"
            rows={2}
            maxLength={500}
            value={voidReason}
            onChange={(event) => setVoidReason(event.target.value)}
            placeholder="Např. faktura vystavena omylem, chybná částka…"
          />
          <p className="field-hint">Důvod je jen pro vaši evidenci a do PDF se nevypisuje.</p>
        </div>
        {voidError ? (
          <Alert tone="danger" title="Stornování se nepodařilo">
            {voidError}
          </Alert>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
