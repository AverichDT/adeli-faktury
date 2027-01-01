import { useMemo, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { ChevronRight, CircleCheck, Download, FilePlus2, FileText, Plus, Search, X } from 'lucide-react';
import { useInvoices, usePayers, useStudents, useSupplierSettings } from '../../data/hooks';
import { markInvoicesAsPaid } from '../../data/repositories';
import { normalizeForSearch, pluralCs } from '../../domain/czech';
import { formatDateCs, todayIso } from '../../domain/dates';
import { buildPdfFileName } from '../../domain/email';
import { errorMessage } from '../../domain/errors';
import { isSupplierConfigured } from '../../domain/invoice';
import { formatMoney } from '../../domain/money';
import { isInvoiceOverdue } from '../../domain/overview';
import type { Invoice, InvoiceStatus, Payer, Student } from '../../domain/types';
import { EmptyState, InvoiceSentBadge, LoadingBlock, STATUS_LABELS, StatusBadge } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { downloadSequentially } from '../../lib/download';
import { createInvoicePdfBlob } from '../../pdf/invoicePdf';
import { pdfInputFromInvoice } from '../../pdf/types';
import {
  invoiceDetailPath,
  invoiceDisplayNumber,
  invoiceDisplayTotal,
  invoicePayerName,
  invoiceStudentName,
} from './invoiceUtils';

type InvoiceFilter = 'all' | 'overdue' | InvoiceStatus;

const FILTERS: Array<{ value: InvoiceFilter; label: string }> = [
  { value: 'all', label: 'Vše' },
  { value: 'overdue', label: 'Po splatnosti' },
  { value: 'draft', label: 'Koncepty' },
  { value: 'issued', label: 'Vystavené' },
  { value: 'paid', label: 'Zaplacené' },
  { value: 'voided', label: 'Stornované' },
];

/** Czech slugs used by deep links from the landing page (`/faktury?filtr=…`). */
const FILTER_QUERY: Record<InvoiceFilter, string> = {
  all: '',
  overdue: 'po-splatnosti',
  draft: 'koncepty',
  issued: 'vystavene',
  paid: 'zaplacene',
  voided: 'stornovane',
};

function filterFromQuery(raw: string | null): InvoiceFilter {
  if (!raw) return 'all';
  return FILTERS.find((item) => FILTER_QUERY[item.value] === raw)?.value ?? 'all';
}

function invoiceMatchesQuery(
  invoice: Invoice,
  studentName: string,
  payerName: string,
  total: number | null,
  normalizedQuery: string,
): boolean {
  const parts: string[] = [
    invoice.number ?? 'koncept',
    studentName,
    payerName,
    STATUS_LABELS[invoice.status],
    invoice.variableSymbol,
    invoice.note,
  ];
  if (total !== null) {
    const money = formatMoney(total);
    parts.push(money, money.replace(/\s/g, ''), String(total / 100).replace('.', ','));
  }
  return parts.map(normalizeForSearch).some((value) => value.includes(normalizedQuery));
}

export function InvoicesPage() {
  const settingsState = useSupplierSettings();
  const invoices = useInvoices();
  const payers = usePayers();
  const students = useStudents();
  const { notify } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const today = todayIso();
  const filter = filterFromQuery(searchParams.get('filtr'));
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState<'paid' | 'download' | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<{ current: number; total: number } | null>(null);

  const payersById = useMemo(() => {
    const map = new Map<string, Payer>();
    for (const payer of payers ?? []) map.set(payer.id, payer);
    return map;
  }, [payers]);

  const studentsById = useMemo(() => {
    const map = new Map<string, Student>();
    for (const student of students ?? []) map.set(student.id, student);
    return map;
  }, [students]);

  if (
    settingsState === undefined ||
    invoices === undefined ||
    payers === undefined ||
    students === undefined
  ) {
    return <LoadingBlock label="Načítám faktury…" />;
  }

  // First run (or cleared browser data): guide the user through the supplier setup.
  if (!isSupplierConfigured(settingsState.settings)) {
    return <Navigate to="/nastaveni?prvni=1" replace />;
  }

  const counts: Record<InvoiceFilter, number> = {
    all: invoices.length,
    overdue: invoices.filter((invoice) => isInvoiceOverdue(invoice, today)).length,
    draft: invoices.filter((invoice) => invoice.status === 'draft').length,
    issued: invoices.filter((invoice) => invoice.status === 'issued').length,
    paid: invoices.filter((invoice) => invoice.status === 'paid').length,
    voided: invoices.filter((invoice) => invoice.status === 'voided').length,
  };

  const normalizedQuery = normalizeForSearch(query);
  const filtered = invoices.filter((invoice) => {
    if (filter === 'overdue') {
      if (!isInvoiceOverdue(invoice, today)) return false;
    } else if (filter !== 'all' && invoice.status !== filter) {
      return false;
    }
    if (!normalizedQuery) return true;
    return invoiceMatchesQuery(
      invoice,
      invoiceStudentName(invoice, studentsById),
      invoicePayerName(invoice, payersById),
      invoiceDisplayTotal(invoice),
      normalizedQuery,
    );
  });

  const hasActiveFilter = filter !== 'all' || normalizedQuery !== '';
  const selectableFiltered = filtered.filter((invoice) => invoice.status !== 'draft');
  const selectedInvoices = invoices.filter((invoice) => selectedIds.has(invoice.id));
  const allSelectableSelected =
    selectableFiltered.length > 0 && selectableFiltered.every((invoice) => selectedIds.has(invoice.id));
  const allSelectedIssued =
    selectedInvoices.length > 0 && selectedInvoices.every((invoice) => invoice.status === 'issued');

  const changeFilter = (next: InvoiceFilter) => {
    if (bulkBusy) return;
    setSelectedIds(new Set());
    setSearchParams(
      (previous) => {
        const params = new URLSearchParams(previous);
        if (next === 'all') params.delete('filtr');
        else params.set('filtr', FILTER_QUERY[next]);
        return params;
      },
      { replace: true },
    );
  };

  const changeQuery = (value: string) => {
    setQuery(value);
    if (!bulkBusy) setSelectedIds(new Set());
  };

  const toggleSelection = (id: string) => {
    if (bulkBusy) return;
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (bulkBusy) return;
    if (allSelectableSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(selectableFiltered.map((invoice) => invoice.id)));
    }
  };

  const handleBulkMarkPaid = async () => {
    if (bulkBusy || !allSelectedIssued) return;
    setBulkBusy('paid');
    try {
      const updated = await markInvoicesAsPaid(selectedInvoices.map((invoice) => invoice.id));
      notify(
        `Označeno jako zaplacené: ${updated.length} ${pluralCs(updated.length, ['faktura', 'faktury', 'faktur'])}.`,
      );
      setSelectedIds(new Set());
    } catch (error) {
      notify(errorMessage(error, 'Faktury se nepodařilo označit jako zaplacené.'), 'error');
    } finally {
      setBulkBusy(null);
    }
  };

  const handleBulkDownload = async () => {
    if (bulkBusy || selectedInvoices.length === 0) return;
    const items = selectedInvoices;
    setBulkBusy('download');
    setDownloadProgress({ current: 0, total: items.length });
    try {
      await downloadSequentially(
        items.length,
        async (index) => {
          const invoice = items[index];
          const blob = await createInvoicePdfBlob(pdfInputFromInvoice(invoice));
          return { blob, fileName: buildPdfFileName(invoice.number) };
        },
        {
          onProgress: (current, total) => setDownloadProgress({ current, total }),
        },
      );
      notify(
        `Stahuji ${items.length} ${pluralCs(items.length, ['soubor', 'soubory', 'souborů'])}. Pokud prohlížeč stahování více souborů zablokuje, povolte ho pro tuto stránku.`,
      );
      setSelectedIds(new Set());
    } catch (error) {
      notify(errorMessage(error, 'PDF se nepodařilo stáhnout.'), 'error');
    } finally {
      setBulkBusy(null);
      setDownloadProgress(null);
    }
  };

  return (
    <div className="invoices-page">
      <div className="page-header">
        <div>
          <p className="eyebrow">Archiv</p>
          <h1 className="page-title">Faktury</h1>
          <p className="page-subtitle">
            Koncepty, vystavené, zaplacené i stornované faktury na jednom místě. Čísla vystavených faktur se už
            nikdy nemění.
          </p>
        </div>
        <Link to="/faktury/nova" className="btn btn-primary">
          <Plus size={18} aria-hidden="true" />
          Nová faktura
        </Link>
      </div>

      {invoices.length === 0 ? (
        <EmptyState
          icon={<FileText size={30} />}
          title="Zatím žádné faktury"
          description="Vystavte první fakturu: vyberte studenta a odběratele, přidejte položky a aplikace jí přidělí číslo, vytvoří PDF s QR platbou a uloží ji sem do archivu."
          action={
            <Link to="/faktury/nova" className="btn btn-primary btn-lg">
              <FilePlus2 size={18} aria-hidden="true" />
              Vystavit první fakturu
            </Link>
          }
        />
      ) : (
        <>
          <div className="toolbar">
            <div className="invoice-toolbar-left">
              <label className="bulk-select-all">
                <input
                  type="checkbox"
                  checked={allSelectableSelected}
                  disabled={selectableFiltered.length === 0 || bulkBusy !== null}
                  onChange={toggleSelectAll}
                  aria-label="Vybrat všechny faktury v aktuálním výběru"
                  data-testid="invoices-select-all"
                />
                <span>Vybrat vše</span>
              </label>
              <div className="filter-tabs" role="group" aria-label="Filtr faktur podle stavu">
                {FILTERS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    className={`filter-tab${filter === item.value ? ' active' : ''}`}
                    aria-pressed={filter === item.value}
                    onClick={() => changeFilter(item.value)}
                    disabled={bulkBusy !== null}
                  >
                    {item.label}
                    <span className="filter-count">{counts[item.value]}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="search-box">
              <Search size={17} aria-hidden="true" />
              <input
                id="invoices-search"
                className="input"
                type="search"
                value={query}
                onChange={(event) => changeQuery(event.target.value)}
                placeholder="Hledat podle čísla, studenta, odběratele, částky…"
                aria-label="Hledat faktury"
                disabled={bulkBusy !== null}
              />
              {query ? (
                <button
                  type="button"
                  className="search-clear"
                  aria-label="Vymazat hledání"
                  onClick={() => changeQuery('')}
                  disabled={bulkBusy !== null}
                >
                  <X size={16} />
                </button>
              ) : null}
            </div>
          </div>

          {selectedIds.size > 0 ? (
            <div className="bulk-bar" role="region" aria-label="Hromadné akce s fakturami">
              <div className="bulk-bar-main">
                <span className="bulk-bar-count">
                  Vybráno: <strong>{selectedIds.size}</strong>
                </span>
                <div className="bulk-bar-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleBulkMarkPaid}
                    disabled={bulkBusy !== null || !allSelectedIssued}
                    title={
                      allSelectedIssued
                        ? undefined
                        : 'Označit jako zaplacené lze jen vybrané vystavené faktury.'
                    }
                    data-testid="bulk-mark-paid"
                  >
                    <CircleCheck size={16} aria-hidden="true" />
                    {bulkBusy === 'paid' ? 'Označuji…' : 'Označit jako zaplaceno'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleBulkDownload}
                    disabled={bulkBusy !== null}
                    data-testid="bulk-download"
                  >
                    <Download size={16} aria-hidden="true" />
                    {downloadProgress && downloadProgress.current > 0
                      ? `Stahuji ${downloadProgress.current}/${downloadProgress.total}…`
                      : `Stáhnout PDF (${selectedIds.size})`}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setSelectedIds(new Set())}
                    disabled={bulkBusy !== null}
                  >
                    Zrušit výběr
                  </button>
                </div>
              </div>
              <p className="bulk-bar-hint">Koncepty nelze hromadně stahovat ani označit jako zaplacené.</p>
            </div>
          ) : null}

          {filtered.length === 0 ? (
            <EmptyState
              icon={<Search size={28} />}
              title="Žádná faktura neodpovídá filtru"
              description="Zkuste jiný stav faktury nebo jiný výraz hledání."
              action={
                hasActiveFilter ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      changeFilter('all');
                      setQuery('');
                      setSelectedIds(new Set());
                    }}
                  >
                    Zrušit filtry
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="invoice-list" aria-live="polite">
              {filtered.map((invoice) => {
                const studentName = invoiceStudentName(invoice, studentsById);
                const payerName = invoicePayerName(invoice, payersById);
                const total = invoiceDisplayTotal(invoice);
                const selected = selectedIds.has(invoice.id);
                const isDraft = invoice.status === 'draft';
                return (
                  <div
                    key={invoice.id}
                    className={`invoice-row-wrap${selected ? ' selected' : ''}`}
                    data-testid={`invoice-row-wrap-${invoice.id}`}
                  >
                    <label
                      className="invoice-check"
                      title={
                        isDraft
                          ? 'Koncept nelze hromadně stáhnout ani označit jako zaplacený.'
                          : `Vybrat fakturu ${invoiceDisplayNumber(invoice)}`
                      }
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        disabled={isDraft || bulkBusy !== null}
                        onChange={() => toggleSelection(invoice.id)}
                        aria-label={`Vybrat fakturu ${invoiceDisplayNumber(invoice)}`}
                        data-testid={`invoice-select-${invoice.id}`}
                      />
                    </label>
                    <Link
                      to={invoiceDetailPath(invoice)}
                      className="invoice-row"
                      data-testid={`invoice-row-${invoice.id}`}
                    >
                      <span className="inv-num">{invoiceDisplayNumber(invoice)}</span>
                      <span className="inv-customer">
                        <span className="inv-customer-name">{studentName}</span>
                        <span className="inv-sub">
                          Odběratel: {payerName}
                          {invoice.status === 'draft'
                            ? ' · Rozpracovaná faktura'
                            : invoice.variableSymbol
                              ? ` · VS ${invoice.variableSymbol}`
                              : ''}
                        </span>
                      </span>
                      <span className="inv-dates">
                        {invoice.issueDate ? (
                          <>
                            <span className="inv-date-main">{formatDateCs(invoice.issueDate)}</span>
                            <span className="inv-date-sub">
                              {invoice.dueDate ? `Splatnost ${formatDateCs(invoice.dueDate)}` : 'Bez splatnosti'}
                            </span>
                          </>
                        ) : (
                          <span className="inv-date-sub">Bez data vystavení</span>
                        )}
                      </span>
                      <span className="inv-amount">{total !== null ? formatMoney(total) : '—'}</span>
                      <span className="inv-status">
                        <StatusBadge status={invoice.status} />
                        <InvoiceSentBadge sentAt={invoice.sentAt} />
                      </span>
                      <ChevronRight size={18} className="inv-chevron" aria-hidden="true" />
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
