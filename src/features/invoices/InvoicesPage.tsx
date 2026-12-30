import { useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ChevronRight, FilePlus2, FileText, Plus, Search, X } from 'lucide-react';
import { useInvoices, usePayers, useStudents, useSupplierSettings } from '../../data/hooks';
import { normalizeForSearch } from '../../domain/czech';
import { formatDateCs } from '../../domain/dates';
import { isSupplierConfigured } from '../../domain/invoice';
import { formatMoney } from '../../domain/money';
import type { Invoice, InvoiceStatus, Payer, Student } from '../../domain/types';
import { EmptyState, LoadingBlock, StatusBadge } from '../../components/ui';
import {
  invoiceDetailPath,
  invoiceDisplayNumber,
  invoiceDisplayTotal,
  invoicePayerName,
  invoiceStudentName,
} from './invoiceUtils';

type InvoiceFilter = 'all' | InvoiceStatus;

const FILTERS: Array<{ value: InvoiceFilter; label: string }> = [
  { value: 'all', label: 'Vše' },
  { value: 'draft', label: 'Koncepty' },
  { value: 'issued', label: 'Vystavené' },
  { value: 'voided', label: 'Stornované' },
];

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
  const [filter, setFilter] = useState<InvoiceFilter>('all');
  const [query, setQuery] = useState('');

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
    draft: invoices.filter((invoice) => invoice.status === 'draft').length,
    issued: invoices.filter((invoice) => invoice.status === 'issued').length,
    voided: invoices.filter((invoice) => invoice.status === 'voided').length,
  };

  const normalizedQuery = normalizeForSearch(query);
  const filtered = invoices.filter((invoice) => {
    if (filter !== 'all' && invoice.status !== filter) return false;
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

  return (
    <div className="invoices-page">
      <div className="page-header">
        <div>
          <p className="eyebrow">Archiv</p>
          <h1 className="page-title">Faktury</h1>
          <p className="page-subtitle">
            Koncepty, vystavené i stornované faktury na jednom místě. Čísla vystavených faktur se už nikdy
            nemění.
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
            <div className="filter-tabs" role="group" aria-label="Filtr faktur podle stavu">
              {FILTERS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={`filter-tab${filter === item.value ? ' active' : ''}`}
                  aria-pressed={filter === item.value}
                  onClick={() => setFilter(item.value)}
                >
                  {item.label}
                  <span className="filter-count">{counts[item.value]}</span>
                </button>
              ))}
            </div>

            <div className="search-box">
              <Search size={17} aria-hidden="true" />
              <input
                id="invoices-search"
                className="input"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Hledat podle čísla, studenta, odběratele, částky…"
                aria-label="Hledat faktury"
              />
              {query ? (
                <button
                  type="button"
                  className="search-clear"
                  aria-label="Vymazat hledání"
                  onClick={() => setQuery('')}
                >
                  <X size={16} />
                </button>
              ) : null}
            </div>
          </div>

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
                      setFilter('all');
                      setQuery('');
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
                return (
                  <Link
                    key={invoice.id}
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
                    </span>
                    <ChevronRight size={18} className="inv-chevron" aria-hidden="true" />
                  </Link>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
