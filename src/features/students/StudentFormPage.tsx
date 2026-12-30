import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, GraduationCap, Save } from 'lucide-react';
import { usePayers, useStudent } from '../../data/hooks';
import {
  saveStudent,
  type PayerFormValues,
  type StudentPayerLink,
} from '../../data/repositories';
import { LIMITS } from '../../domain/constants';
import { todayIso } from '../../domain/dates';
import { errorMessage, ValidationError } from '../../domain/errors';
import { STUDENT_STATUSES, STUDENT_STATUS_LABELS } from '../../domain/students';
import type { Payer, Student, StudentStatus, ValidationIssue } from '../../domain/types';
import { validatePayer, validateStudent } from '../../domain/validation';
import { Alert, EmptyState, Field, LoadingBlock } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { useSafeReturnPath } from '../../lib/navigation';
import { PayerFormFields, emptyPayerFormValues, payerToFormValues } from '../payers/PayerFormFields';
import { addressLine } from '../payers/payerUtils';

type PayerChoice = 'none' | 'new:self' | 'new:other' | `payer:${string}`;

function initialPayerChoice(student: Student | null, payers: readonly Payer[]): PayerChoice {
  if (student?.payerId && payers.some((payer) => payer.id === student.payerId)) {
    return `payer:${student.payerId}`;
  }
  return 'none';
}

export function StudentFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const student = useStudent(id);
  const payers = usePayers();

  if ((isEdit && student === undefined) || payers === undefined) {
    return <LoadingBlock label="Načítám studenta…" />;
  }
  if (isEdit && student === null) {
    return (
      <EmptyState
        icon={<GraduationCap size={28} />}
        title="Student nebyl nalezen"
        description="Možná byl mezitím odebrán nebo je odkaz nesprávný."
        action={
          <Link className="btn btn-primary" to="/studenti">
            Zpět na studenty
          </Link>
        }
      />
    );
  }
  const existing = isEdit ? (student ?? null) : null;
  return <StudentForm key={existing?.id ?? 'new'} student={existing} payers={payers} />;
}

function StudentForm({ student, payers }: { student: Student | null; payers: readonly Payer[] }) {
  const navigate = useNavigate();
  const { notify } = useToast();
  const safeReturn = useSafeReturnPath();
  const formRef = useRef<HTMLFormElement>(null);

  const isEdit = student !== null;
  const [name, setName] = useState(student?.name ?? '');
  const [email, setEmail] = useState(student?.email ?? '');
  const [birthday, setBirthday] = useState(student?.birthday ?? '');
  const [status, setStatus] = useState<StudentStatus>(student?.status ?? 'regular');
  const [note, setNote] = useState(student?.note ?? '');
  const [choice, setChoice] = useState<PayerChoice>(() => initialPayerChoice(student, payers));
  const [payer, setPayer] = useState<PayerFormValues>(() => {
    const linked = student?.payerId ? payers.find((item) => item.id === student.payerId) : undefined;
    return linked ? payerToFormValues(linked) : emptyPayerFormValues();
  });
  const [payerNameTouched, setPayerNameTouched] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const backTo = safeReturn ?? (isEdit && student ? `/studenti/${student.id}` : '/studenti');
  const backLabel = safeReturn ? 'Zpět' : 'Zpět na studenty';

  const activePayers = payers.filter((item) => item.archivedAt === null);
  const currentPayer = student?.payerId
    ? (payers.find((item) => item.id === student.payerId) ?? null)
    : null;
  const existingOptions =
    currentPayer && currentPayer.archivedAt !== null ? [...activePayers, currentPayer] : activePayers;

  const isNewPayer = choice === 'new:self' || choice === 'new:other';
  const selectedPayer =
    choice.startsWith('payer:')
      ? (payers.find((item) => item.id === choice.slice('payer:'.length)) ?? null)
      : null;
  const syncedName = choice === 'new:self' && !payerNameTouched ? name : payer.name;
  const payerValues: PayerFormValues = { ...payer, name: syncedName };

  const clearErrors = (...keys: string[]) => {
    setErrors((previous) => {
      if (!keys.some((key) => key in previous)) return previous;
      const next = { ...previous };
      for (const key of keys) delete next[key];
      return next;
    });
  };

  const clearPayerErrors = () => {
    setErrors((previous) => {
      const keys = Object.keys(previous).filter((key) => key.startsWith('payer.'));
      if (keys.length === 0) return previous;
      const next = { ...previous };
      for (const key of keys) delete next[key];
      return next;
    });
  };

  const handleNameChange = (value: string) => {
    setName(value);
    clearErrors('name');
  };

  const handleChoiceChange = (next: PayerChoice) => {
    setChoice(next);
    clearPayerErrors();
    if (next === 'new:self') {
      // Self-paying student: the payer name starts as (and follows) the student name.
      setPayerNameTouched(false);
    } else if (next === 'new:other') {
      // Another person pays: start with a blank name and fill it in manually.
      setPayer((previous) => ({ ...previous, name: '' }));
      setPayerNameTouched(true);
    }
  };

  const handlePayerChange = <K extends keyof PayerFormValues>(field: K, value: PayerFormValues[K]) => {
    if (field === 'name' && choice === 'new:self') setPayerNameTouched(true);
    setPayer((previous) => ({ ...previous, [field]: value }));
    clearErrors(`payer.${field}`);
  };

  const validate = (): ValidationIssue[] => {
    const issues: ValidationIssue[] = validateStudent({ name, note, email, birthday, status });
    if (isNewPayer) {
      for (const issue of validatePayer(payerValues)) {
        issues.push({ path: `payer.${issue.path}`, message: issue.message });
      }
    }
    return issues;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const issues = validate();
    if (issues.length > 0) {
      const nextErrors: Record<string, string> = {};
      for (const issue of issues) {
        if (!nextErrors[issue.path]) nextErrors[issue.path] = issue.message;
      }
      setErrors(nextErrors);
      window.requestAnimationFrame(() => {
        formRef.current
          ?.querySelector<HTMLElement>('.field-error')
          ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
      return;
    }
    setSaving(true);
    try {
      let payerLink: StudentPayerLink;
      if (choice === 'none') payerLink = { kind: 'none' };
      else if (choice === 'new:self' || choice === 'new:other') {
        payerLink = { kind: 'new', payer: payerValues };
      } else {
        payerLink = { kind: 'existing', payerId: choice.slice('payer:'.length) };
      }
      const saved = await saveStudent(
        { name, note, email, birthday, status, payer: payerLink },
        student?.id ?? null,
      );
      notify(isEdit ? 'Student byl uložen.' : 'Student byl přidán.');
      navigate(safeReturn ?? `/studenti/${saved.id}`, { replace: true });
    } catch (error) {
      if (error instanceof ValidationError) {
        const nextErrors: Record<string, string> = {};
        for (const issue of error.issues) {
          if (!nextErrors[issue.path]) nextErrors[issue.path] = issue.message;
        }
        setErrors(nextErrors);
      }
      notify(errorMessage(error, 'Studenta se nepodařilo uložit.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const payerErrors: Record<string, string> = {};
  for (const [key, message] of Object.entries(errors)) {
    if (key.startsWith('payer.')) payerErrors[key.slice('payer.'.length)] = message;
  }
  const errorMessages = Object.values(errors);

  return (
    <div className="student-form-page">
      <Link to={backTo} className="back-link">
        <ArrowLeft size={17} aria-hidden="true" />
        {backLabel}
      </Link>

      <div className="page-header">
        <div>
          <p className="eyebrow">Studenti</p>
          <h1 className="page-title">{isEdit ? 'Upravit studenta' : 'Nový student'}</h1>
          <p className="page-subtitle">
            {isEdit
              ? 'Změny se projeví jen u nových faktur. Už vystavené faktury mají uložené původní údaje.'
              : 'Student je ten, komu probíhá výuka – podle něj se počítají zbývající hodiny. Odběratele, který faktury hradí, můžete vybrat nebo rovnou vytvořit.'}
          </p>
        </div>
      </div>

      <form ref={formRef} className="card form-card" onSubmit={handleSubmit} noValidate>
        {errorMessages.length > 0 ? (
          <Alert tone="danger" title="Zkontrolujte zadané údaje">
            <ul className="error-list">
              {errorMessages.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </Alert>
        ) : null}

        <div className="form-grid">
          <Field label="Jméno studenta" htmlFor="student-name" error={errors.name} required className="span-2">
            <input
              id="student-name"
              className="input"
              type="text"
              autoComplete="off"
              maxLength={LIMITS.maxStudentName}
              value={name}
              aria-invalid={Boolean(errors.name)}
              onChange={(event) => handleNameChange(event.target.value)}
              placeholder="Např. Anna Nováková"
            />
          </Field>

          <div className="form-grid form-grid-3">
            <Field
              label="E-mail studenta"
              htmlFor="student-email"
              error={errors.email}
              hint="Nepovinné. E-mail, který student používá pro přístup ke Google Disku učitele."
            >
              <input
                id="student-email"
                className="input"
                type="email"
                autoComplete="off"
                maxLength={254}
                value={email}
                aria-invalid={Boolean(errors.email)}
                onChange={(event) => {
                  setEmail(event.target.value);
                  clearErrors('email');
                }}
                placeholder="anna@example.cz"
              />
            </Field>

            <Field label="Datum narození" htmlFor="student-birthday" error={errors.birthday} hint="Nepovinné.">
              <input
                id="student-birthday"
                className="input"
                type="date"
                max={todayIso()}
                value={birthday}
                aria-invalid={Boolean(errors.birthday)}
                onChange={(event) => {
                  setBirthday(event.target.value);
                  clearErrors('birthday');
                }}
              />
            </Field>

            <Field
              label="Stav studenta"
              htmlFor="student-status"
              error={errors.status}
              hint="Všechny stavy kromě Ukončeno jsou považované za aktivní."
            >
              <select
                id="student-status"
                className="input select"
                value={status}
                aria-invalid={Boolean(errors.status)}
                onChange={(event) => {
                  setStatus(event.target.value as StudentStatus);
                  clearErrors('status');
                }}
              >
                {STUDENT_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {STUDENT_STATUS_LABELS[value]}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field
            label="Interní poznámka"
            htmlFor="student-note"
            error={errors.note}
            hint="Nepovinné. Na fakturu se nevypisuje, slouží jen vám."
            className="span-2"
          >
            <textarea
              id="student-note"
              className="textarea"
              rows={3}
              maxLength={LIMITS.maxStudentNote}
              value={note}
              aria-invalid={Boolean(errors.note)}
              onChange={(event) => {
                setNote(event.target.value);
                clearErrors('note');
              }}
              placeholder="Např. chodí v pondělí a ve čtvrtek, úroveň B1…"
            />
          </Field>
        </div>

        <section className="student-payer-section" aria-labelledby="student-payer-heading">
          <h2 className="subheading" id="student-payer-heading">
            Výchozí odběratel (kdo hradí faktury)
          </h2>
          <Field
            label="Výchozí odběratel"
            htmlFor="student-payer-choice"
            error={errors['payer.payerId']}
            hint="Při vystavení faktury se odběratel předvyplní podle studenta, ale můžete ho u konkrétní faktury změnit."
          >
            <select
              id="student-payer-choice"
              className="input select"
              value={choice}
              aria-invalid={Boolean(errors['payer.payerId'])}
              onChange={(event) => handleChoiceChange(event.target.value as PayerChoice)}
            >
              {existingOptions.length > 0 ? (
                <optgroup label="Existující odběratel">
                  {existingOptions.map((item) => (
                    <option key={item.id} value={`payer:${item.id}`}>
                      {item.name} – {item.city}
                      {item.archivedAt !== null ? ' (archivovaný)' : ''}
                    </option>
                  ))}
                </optgroup>
              ) : null}
              <optgroup label="Nový odběratel">
                <option value="new:self">Student hradí sám – vytvořit odběratele</option>
                <option value="new:other">Hradí jiná osoba – vytvořit odběratele</option>
              </optgroup>
              <option value="none">Zatím neurčeno</option>
            </select>
          </Field>

          {selectedPayer ? (
            <div className="student-payer-preview">
              <p className="selected-customer-name">{selectedPayer.name}</p>
              <p className="selected-customer-line">{addressLine(selectedPayer)}</p>
              {selectedPayer.archivedAt !== null ? (
                <p className="field-hint">
                  Tento odběratel je archivovaný. Můžete ho studentovi nechat, nebo zvolit jiného.
                </p>
              ) : null}
            </div>
          ) : null}

          {choice === 'none' ? (
            <p className="field-hint student-payer-hint">
              Odběratele můžete doplnit později v kartě studenta, nebo ho vybrat až při vystavování faktury.
            </p>
          ) : null}

          {isNewPayer ? (
            <div className="student-payer-panel">
              <p className="student-payer-panel-title">Fakturační údaje nového odběratele</p>
              <p className="field-hint">
                Odběratel se uloží společně se studentem a stane se jeho výchozím odběratelem.
                {choice === 'new:self' && !payerNameTouched
                  ? ' Jméno odběratele se přebírá ze jména studenta, dokud ho ručně nezměníte.'
                  : ''}
              </p>
              <PayerFormFields
                values={payerValues}
                errors={payerErrors}
                onChange={handlePayerChange}
                idPrefix="student-payer"
                hideNote
                hideInvoiceDefaults
              />
            </div>
          ) : null}
        </section>

        <div className="form-footer">
          <Link to={backTo} className="btn btn-secondary">
            Zrušit
          </Link>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={17} aria-hidden="true" />
            {saving ? 'Ukládám…' : 'Uložit studenta'}
          </button>
        </div>
      </form>
    </div>
  );
}
