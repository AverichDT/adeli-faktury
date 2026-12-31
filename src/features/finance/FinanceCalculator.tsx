import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import { saveFinanceMonth } from '../../data/repositories';
import {
  financeBalanceHaler,
  financeAmountInputValue,
  parseFinanceAmountInput,
} from '../../domain/finance';
import { errorMessage } from '../../domain/errors';
import { formatMoney } from '../../domain/money';
import type { FinanceMonth } from '../../domain/types';
import { useToast } from '../../components/Toast';

interface FinanceCalculatorProps {
  year: number;
  month: number;
  monthName: string;
  /** Sum of final invoices due in this month, in haléře. */
  incomeHaler: number;
  saved: FinanceMonth | undefined;
  onDirtyChange: (dirty: boolean) => void;
}

/** Monthly calculator: two saved inputs, derived balance and explicit save. */
export function FinanceCalculator({
  year,
  month,
  monthName,
  incomeHaler,
  saved,
  onDirtyChange,
}: FinanceCalculatorProps) {
  const { notify } = useToast();
  const [mandatory, setMandatory] = useState(
    saved ? financeAmountInputValue(saved.mandatoryPaymentsHaler) : '',
  );
  const [expenses, setExpenses] = useState(
    saved ? financeAmountInputValue(saved.personalExpensesHaler) : '',
  );
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const parsedMandatory = useMemo(() => parseFinanceAmountInput(mandatory), [mandatory]);
  const parsedExpenses = useMemo(() => parseFinanceAmountInput(expenses), [expenses]);
  const valid = parsedMandatory.ok && parsedExpenses.ok;
  const balance =
    valid && parsedMandatory.ok && parsedExpenses.ok
      ? financeBalanceHaler(
          incomeHaler,
          parsedMandatory.haler,
          parsedExpenses.haler,
        )
      : null;

  const baselineMandatory = saved?.mandatoryPaymentsHaler ?? 0;
  const baselineExpenses = saved?.personalExpensesHaler ?? 0;
  const mandatoryDirty = parsedMandatory.ok
    ? parsedMandatory.haler !== baselineMandatory
    : mandatory.trim() !== '';
  const expensesDirty = parsedExpenses.ok
    ? parsedExpenses.haler !== baselineExpenses
    : expenses.trim() !== '';
  const dirty = mandatoryDirty || expensesDirty;

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !dirty || !parsedMandatory.ok || !parsedExpenses.ok) return;
    setBusy(true);
    setSaveError(null);
    try {
      await saveFinanceMonth(year, month, {
        mandatoryPaymentsHaler: parsedMandatory.haler,
        personalExpensesHaler: parsedExpenses.haler,
      });
      notify(`Kalkulace za ${monthName.toLowerCase()} ${year} byla uložena.`);
    } catch (error) {
      const message = errorMessage(error, 'Hodnoty kalkulačky se nepodařilo uložit.');
      setSaveError(message);
      notify(message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const mandatoryError = parsedMandatory.ok ? null : parsedMandatory.message;
  const expensesError = parsedExpenses.ok ? null : parsedExpenses.message;
  const balanceTone = balance === null ? 'zero' : balance < 0 ? 'negative' : balance === 0 ? 'zero' : 'positive';

  return (
    <form className="finance-calculator" onSubmit={handleSubmit} noValidate>
      <div className="finance-calculator-head">
        <h3>Kalkulačka měsíce</h3>
        <p>
          Zadejte odvody a osobní výdaje. Prázdné pole se počítá jako nula, částky jsou v Kč.
        </p>
      </div>

      <div className="finance-calculator-fields">
        <div className="field">
          <label className="field-label" htmlFor="finance-mandatory">
            Povinné odvody
          </label>
          <input
            id="finance-mandatory"
            className={`input finance-amount-input${mandatoryError ? ' input-invalid' : ''}`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            maxLength={18}
            placeholder="0"
            value={mandatory}
            aria-invalid={Boolean(mandatoryError)}
            aria-describedby={mandatoryError ? 'finance-mandatory-error' : undefined}
            onChange={(event) => {
              setMandatory(event.target.value);
              if (saveError) setSaveError(null);
            }}
          />
          {mandatoryError ? (
            <p className="field-error" id="finance-mandatory-error" role="alert">
              {mandatoryError}
            </p>
          ) : null}
        </div>

        <div className="field">
          <label className="field-label" htmlFor="finance-expenses">
            Osobní výdaje
          </label>
          <input
            id="finance-expenses"
            className={`input finance-amount-input${expensesError ? ' input-invalid' : ''}`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            maxLength={18}
            placeholder="0"
            value={expenses}
            aria-invalid={Boolean(expensesError)}
            aria-describedby={expensesError ? 'finance-expenses-error' : undefined}
            onChange={(event) => {
              setExpenses(event.target.value);
              if (saveError) setSaveError(null);
            }}
          />
          {expensesError ? (
            <p className="field-error" id="finance-expenses-error" role="alert">
              {expensesError}
            </p>
          ) : null}
        </div>
      </div>

      <div className={`finance-balance finance-balance-${balanceTone}`} aria-live="polite">
        <div>
          <span className="finance-balance-label">Zůstatek měsíce</span>
          <span className="finance-balance-formula">
            {formatMoney(incomeHaler)} − odvody − osobní výdaje
          </span>
        </div>
        <strong className="finance-balance-value" data-testid="finance-calculator-balance">
          {balance === null ? '—' : formatMoney(balance)}
        </strong>
      </div>

      {saveError ? (
        <p className="field-error" role="alert">
          {saveError}
        </p>
      ) : null}

      <div className="finance-calculator-actions">
        <span className="finance-save-state" aria-live="polite">
          {dirty ? 'Neuložené změny' : saved ? 'Hodnoty jsou uložené' : 'Zatím neuloženo'}
        </span>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={busy || !dirty || !valid}
          data-testid="finance-save"
        >
          <Save size={16} aria-hidden="true" />
          {busy ? 'Ukládám…' : 'Uložit hodnoty'}
        </button>
      </div>
    </form>
  );
}
