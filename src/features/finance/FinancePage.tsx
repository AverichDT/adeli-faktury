import { useCallback, useMemo, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Info, Wallet } from 'lucide-react';
import { useFinanceMonths, useInvoices, useSupplierSettings } from '../../data/hooks';
import { formatHours } from '../../domain/attendance';
import { pluralCs } from '../../domain/czech';
import {
  FINANCE_MONTH_NAMES,
  cumulativeFinanceSummaries,
  financeBalanceHaler,
  financeMonthId,
  invoicesDueInMonth,
  isValidFinanceMonth,
  isValidFinanceYear,
  summarizeFinanceCalculations,
  summarizeFinanceYear,
  summarizeInvoicesByMonth,
} from '../../domain/finance';
import { formatDateCs } from '../../domain/dates';
import { formatMoney } from '../../domain/money';
import { isSupplierConfigured } from '../../domain/invoice';
import type { FinanceMonth, Invoice } from '../../domain/types';
import { ConfirmDialog } from '../../components/Modal';
import { InvoiceSentBadge, LoadingBlock, StatusBadge } from '../../components/ui';
import { FinanceCalculator } from './FinanceCalculator';

type FinanceView = 'months' | 'cumulative';

interface FinancePeriod {
  year: number;
  month: number;
}

interface FinanceDashboardProps {
  invoices: readonly Invoice[];
  financeMonths: readonly FinanceMonth[];
}

function FinancePageContent() {
  const settingsState = useSupplierSettings();
  const invoices = useInvoices();
  const financeMonths = useFinanceMonths();

  if (settingsState === undefined || invoices === undefined || financeMonths === undefined) {
    return <LoadingBlock label="Načítám finance…" />;
  }

  // Keep the same first-run guide as the teaching overview.
  if (!isSupplierConfigured(settingsState.settings)) {
    return <Navigate to="/nastaveni?prvni=1" replace />;
  }

  return <FinanceDashboard invoices={invoices} financeMonths={financeMonths} />;
}

export function FinancePage() {
  return <FinancePageContent />;
}

function FinanceDashboard({ invoices, financeMonths }: FinanceDashboardProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const initialYear = Number(searchParams.get('rok'));
  const initialMonth = Number(searchParams.get('mesic'));
  const [year, setYear] = useState(
    isValidFinanceYear(initialYear) ? initialYear : currentYear,
  );
  const [month, setMonth] = useState(
    isValidFinanceMonth(initialMonth) ? initialMonth : currentMonth,
  );
  const [view, setView] = useState<FinanceView>(
    searchParams.get('zobrazeni') === 'kumulativne' ? 'cumulative' : 'months',
  );
  const [dirty, setDirty] = useState(false);
  const [pendingPeriod, setPendingPeriod] = useState<FinancePeriod | null>(null);

  const handleDirtyChange = useCallback((value: boolean) => setDirty(value), []);

  const syncUrl = useCallback(
    (next: FinancePeriod, nextView: FinanceView) => {
      const params: Record<string, string> = {
        rok: String(next.year),
        mesic: String(next.month),
      };
      if (nextView === 'cumulative') params.zobrazeni = 'kumulativne';
      setSearchParams(params, { replace: true });
    },
    [setSearchParams],
  );

  const applyPeriod = useCallback(
    (next: FinancePeriod, nextView: FinanceView = view) => {
      setYear(next.year);
      setMonth(next.month);
      setDirty(false);
      syncUrl(next, nextView);
    },
    [syncUrl, view],
  );

  const requestPeriod = (nextYear: number, nextMonth: number) => {
    if (!isValidFinanceYear(nextYear) || !isValidFinanceMonth(nextMonth)) return;
    if (nextYear === year && nextMonth === month) return;
    if (dirty) {
      setPendingPeriod({ year: nextYear, month: nextMonth });
      return;
    }
    applyPeriod({ year: nextYear, month: nextMonth });
  };

  const changeView = (nextView: FinanceView) => {
    setView(nextView);
    syncUrl({ year, month }, nextView);
  };

  const shiftYear = (delta: number) => {
    const nextYear = Math.min(9999, Math.max(1, year + delta));
    requestPeriod(nextYear, month);
  };

  const shiftMonth = (delta: number) => {
    const nextMonth = month + delta;
    if (nextMonth < 1) {
      requestPeriod(year - 1, 12);
    } else if (nextMonth > 12) {
      requestPeriod(year + 1, 1);
    } else {
      requestPeriod(year, nextMonth);
    }
  };

  const monthRows = useMemo(
    () => summarizeInvoicesByMonth(invoices, year),
    [invoices, year],
  );
  const cumulativeRows = useMemo(() => cumulativeFinanceSummaries(monthRows), [monthRows]);
  const yearTotal = useMemo(() => summarizeFinanceYear(monthRows), [monthRows]);
  const calculationTotals = useMemo(
    () => summarizeFinanceCalculations(monthRows, financeMonths),
    [monthRows, financeMonths],
  );
  const savedByMonth = useMemo(() => {
    const map = new Map<number, FinanceMonth>();
    for (const row of financeMonths) {
      if (row.year === year) map.set(row.month, row);
    }
    return map;
  }, [financeMonths, year]);

  const selectedSummary = monthRows[month - 1];
  const selectedSaved = savedByMonth.get(month);
  const selectedInvoices = useMemo(
    () => invoicesDueInMonth(invoices, year, month),
    [invoices, year, month],
  );
  const selectedKey = financeMonthId(year, month);

  return (
    <div className="finance-page">
      <div className="page-header">
        <div>
          <p className="eyebrow">Finance</p>
          <h1 className="page-title">Finanční přehled</h1>
          <p className="page-subtitle">
            Fakturované částky a hodiny podle data splatnosti. Do přehledu vstupují vystavené i zaplacené
            faktury; koncepty a stornované se nepočítají.
          </p>
        </div>
        <div className="finance-year-nav" role="group" aria-label="Výběr roku">
          <button
            type="button"
            className="icon-btn finance-year-btn"
            aria-label="Předchozí rok"
            title="Předchozí rok"
            onClick={() => shiftYear(-1)}
            disabled={year <= 1}
          >
            <ChevronLeft size={19} aria-hidden="true" />
          </button>
          <strong className="finance-year-value" data-testid="finance-year">
            {year}
          </strong>
          <button
            type="button"
            className="icon-btn finance-year-btn"
            aria-label="Další rok"
            title="Další rok"
            onClick={() => shiftYear(1)}
            disabled={year >= 9999}
          >
            <ChevronRight size={19} aria-hidden="true" />
          </button>
          {year !== currentYear ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => requestPeriod(currentYear, month)}
            >
              Aktuální rok
            </button>
          ) : null}
        </div>
      </div>

      <div className="finance-summary" aria-label={`Souhrn za rok ${year}`}>
        <div className="card finance-summary-card finance-summary-main">
          <span className="finance-summary-label">Fakturováno za rok</span>
          <strong className="finance-summary-value" data-testid="finance-year-amount">
            {formatMoney(yearTotal.amountHaler)}
          </strong>
          <span className="finance-summary-hint">
            Součet vystavených a zaplacených faktur se splatností v roce {year}.
          </span>
        </div>
        <div className="card finance-summary-card">
          <span className="finance-summary-label">Fakturované hodiny za rok</span>
          <strong className="finance-summary-value" data-testid="finance-year-hours">
            {formatHours(yearTotal.hours)}
          </strong>
          <span className="finance-summary-hint">Součet množství všech položek těchto faktur.</span>
        </div>
        <div className="card finance-summary-card">
          <span className="finance-summary-label">Počet faktur</span>
          <strong className="finance-summary-value" data-testid="finance-year-count">
            {yearTotal.invoiceCount}
          </strong>
          <span className="finance-summary-hint">
            {yearTotal.invoiceCount} {pluralCs(yearTotal.invoiceCount, ['faktura', 'faktury', 'faktur'])} v roce{' '}
            {year}.
          </span>
        </div>
      </div>

      <div className="finance-layout">
        <section className="card finance-overview-card" aria-labelledby="finance-overview-heading">
          <div className="card-head-row">
            <div>
              <h2 className="card-title" id="finance-overview-heading">
                Přehled roku {year}
              </h2>
              <p className="card-subtitle">
                Měsíc faktury určuje datum splatnosti. Pro detail a kalkulačku vyberte měsíc.
              </p>
            </div>
            <div className="finance-view-toggle" role="group" aria-label="Zobrazení přehledu">
              <button
                type="button"
                className={`finance-toggle-btn${view === 'months' ? ' active' : ''}`}
                aria-pressed={view === 'months'}
                onClick={() => changeView('months')}
              >
                Po měsících
              </button>
              <button
                type="button"
                className={`finance-toggle-btn${view === 'cumulative' ? ' active' : ''}`}
                aria-pressed={view === 'cumulative'}
                onClick={() => changeView('cumulative')}
              >
                Kumulativně od ledna
              </button>
            </div>
          </div>

          <div className="table-scroll">
            {view === 'months' ? (
              <table className="finance-table">
                <thead>
                  <tr>
                    <th scope="col">Měsíc</th>
                    <th scope="col" className="align-right">
                      Fakturováno
                    </th>
                    <th scope="col" className="align-right">
                      Hodiny
                    </th>
                    <th scope="col" className="align-right">
                      Odvody
                    </th>
                    <th scope="col" className="align-right">
                      Osobní výdaje
                    </th>
                    <th scope="col" className="align-right">
                      Zůstatek
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {monthRows.map((row) => {
                    const saved = savedByMonth.get(row.month);
                    const balance = saved
                      ? financeBalanceHaler(
                          row.amountHaler,
                          saved.mandatoryPaymentsHaler,
                          saved.personalExpensesHaler,
                        )
                      : null;
                    const selected = row.month === month;
                    return (
                      <tr key={row.month} className={selected ? 'finance-row-selected' : undefined}>
                        <th scope="row">
                          <button
                            type="button"
                            className="finance-month-btn"
                            aria-pressed={selected}
                            onClick={() => requestPeriod(year, row.month)}
                          >
                            {FINANCE_MONTH_NAMES[row.month - 1]}
                          </button>
                        </th>
                        <td className="align-right finance-number">{formatMoney(row.amountHaler)}</td>
                        <td className="align-right finance-number">{formatHours(row.hours)}</td>
                        <td className="align-right finance-number finance-muted-value">
                          {saved ? formatMoney(saved.mandatoryPaymentsHaler) : '—'}
                        </td>
                        <td className="align-right finance-number finance-muted-value">
                          {saved ? formatMoney(saved.personalExpensesHaler) : '—'}
                        </td>
                        <td
                          className={`align-right finance-number finance-balance-cell${
                            balance !== null && balance < 0 ? ' finance-negative' : ''
                          }`}
                        >
                          {balance === null ? '—' : formatMoney(balance)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">Celkem za rok</th>
                    <td className="align-right finance-number">{formatMoney(yearTotal.amountHaler)}</td>
                    <td className="align-right finance-number">{formatHours(yearTotal.hours)}</td>
                    <td className="align-right finance-number">
                      {calculationTotals.savedMonthCount === 0
                        ? '—'
                        : formatMoney(calculationTotals.mandatoryPaymentsHaler)}
                    </td>
                    <td className="align-right finance-number">
                      {calculationTotals.savedMonthCount === 0
                        ? '—'
                        : formatMoney(calculationTotals.personalExpensesHaler)}
                    </td>
                    <td
                      className={`align-right finance-number finance-balance-cell${
                        calculationTotals.balanceHaler !== null && calculationTotals.balanceHaler < 0
                          ? ' finance-negative'
                          : ''
                      }`}
                    >
                      {calculationTotals.savedMonthCount === 0 || calculationTotals.balanceHaler === null
                        ? '—'
                        : formatMoney(calculationTotals.balanceHaler)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            ) : (
              <table className="finance-table">
                <thead>
                  <tr>
                    <th scope="col">Měsíc</th>
                    <th scope="col" className="align-right">
                      Fakturováno měsíc
                    </th>
                    <th scope="col" className="align-right">
                      Fakturováno od ledna
                    </th>
                    <th scope="col" className="align-right">
                      Hodiny měsíc
                    </th>
                    <th scope="col" className="align-right">
                      Hodiny od ledna
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {cumulativeRows.map((row) => {
                    const selected = row.month === month;
                    return (
                      <tr key={row.month} className={selected ? 'finance-row-selected' : undefined}>
                        <th scope="row">
                          <button
                            type="button"
                            className="finance-month-btn"
                            aria-pressed={selected}
                            onClick={() => requestPeriod(year, row.month)}
                          >
                            {FINANCE_MONTH_NAMES[row.month - 1]}
                          </button>
                        </th>
                        <td className="align-right finance-number">{formatMoney(row.amountHaler)}</td>
                        <td className="align-right finance-number finance-cumulative-value">
                          {formatMoney(row.cumulativeAmountHaler)}
                        </td>
                        <td className="align-right finance-number">{formatHours(row.hours)}</td>
                        <td className="align-right finance-number finance-cumulative-value">
                          {formatHours(row.cumulativeHours)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">Celkem za rok</th>
                    <td className="align-right finance-number">{formatMoney(yearTotal.amountHaler)}</td>
                    <td className="align-right finance-number finance-cumulative-value">
                      {formatMoney(yearTotal.amountHaler)}
                    </td>
                    <td className="align-right finance-number">{formatHours(yearTotal.hours)}</td>
                    <td className="align-right finance-number finance-cumulative-value">
                      {formatHours(yearTotal.hours)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            )}
          </div>

          <p className="finance-footnote">
            <Info size={14} aria-hidden="true" />
            <span>
              Hodiny jsou součtem množství všech položek faktur, stejně jako ve zbytku aplikace. Kumulativní
              sloupce ukazují průběžný součet od ledna do daného měsíce.
            </span>
          </p>
        </section>

        <aside className="card finance-month-panel" aria-labelledby="finance-month-heading">
          <div className="finance-month-head">
            <div>
              <p className="eyebrow">Detail měsíce</p>
              <h2 className="card-title finance-month-title" id="finance-month-heading" data-testid="finance-month-title">
                {FINANCE_MONTH_NAMES[month - 1]} {year}
              </h2>
            </div>
            <div className="finance-month-nav" role="group" aria-label="Přepnutí měsíce">
              <button
                type="button"
                className="icon-btn finance-year-btn"
                aria-label="Předchozí měsíc"
                title="Předchozí měsíc"
                onClick={() => shiftMonth(-1)}
              >
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-btn finance-year-btn"
                aria-label="Další měsíc"
                title="Další měsíc"
                onClick={() => shiftMonth(1)}
              >
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="finance-month-summary">
            <div className="finance-month-stat finance-month-stat-main">
              <span className="finance-month-stat-label">
                <Wallet size={14} aria-hidden="true" /> Fakturováno
              </span>
              <strong data-testid="finance-month-amount">{formatMoney(selectedSummary.amountHaler)}</strong>
            </div>
            <div className="finance-month-stat">
              <span className="finance-month-stat-label">
                <CalendarDays size={14} aria-hidden="true" /> Hodiny
              </span>
              <strong data-testid="finance-month-hours">{formatHours(selectedSummary.hours)}</strong>
            </div>
          </div>

          <FinanceCalculator
            key={`${selectedKey}:${selectedSaved?.updatedAt ?? 'empty'}`}
            year={year}
            month={month}
            monthName={FINANCE_MONTH_NAMES[month - 1]}
            incomeHaler={selectedSummary.amountHaler}
            saved={selectedSaved}
            onDirtyChange={handleDirtyChange}
          />

          <div className="finance-month-invoices">
            <h3 className="finance-invoices-title">
              Faktury v měsíci ({selectedInvoices.length})
            </h3>
            {selectedInvoices.length === 0 ? (
              <p className="field-hint">
                V tomto měsíci nemá žádná vystavená ani zaplacená faktura datum splatnosti.
              </p>
            ) : (
              <ul className="finance-invoice-list" data-testid="finance-invoice-list">
                {selectedInvoices.map((invoice) => (
                  <li key={invoice.id}>
                    <Link to={`/faktury/${invoice.id}`} className="finance-invoice-row">
                      <span className="finance-invoice-main">
                        <span className="finance-invoice-number">
                          {invoice.number ?? 'Bez čísla'}
                        </span>
                        <span className="finance-invoice-meta">
                          {invoice.studentName ?? 'Student'} · splatnost {formatDateCs(invoice.dueDate)}
                        </span>
                      </span>
                      <span className="finance-invoice-side">
                        <span className="finance-invoice-amount">
                          {formatMoney(invoice.totalHaler ?? 0)}
                        </span>
                        <StatusBadge status={invoice.status} />
                        <InvoiceSentBadge sentAt={invoice.sentAt} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={pendingPeriod !== null}
        title="Zahodit neuložené hodnoty?"
        confirmLabel="Zahodit a přejít"
        tone="danger"
        onCancel={() => setPendingPeriod(null)}
        onConfirm={() => {
          if (!pendingPeriod) return;
          const next = pendingPeriod;
          setPendingPeriod(null);
          applyPeriod(next);
        }}
      >
        <p>
          V kalkulačce za <strong>{FINANCE_MONTH_NAMES[month - 1]} {year}</strong> máte neuložené
          hodnoty. Po přechodu na jiný měsíc se nebudou uložené změny přenášet.
        </p>
        <p className="muted">Nejprve můžete zrušit přechod a hodnoty uložit tlačítkem Uložit hodnoty.</p>
      </ConfirmDialog>
    </div>
  );
}
