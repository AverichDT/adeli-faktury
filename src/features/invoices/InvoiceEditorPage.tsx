import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Link,
  Navigate,
  useBeforeUnload,
  useBlocker,
  useNavigate,
  useParams,
  useSearchParams,
  type BlockerFunction,
} from 'react-router-dom';
import { useFieldArray, useForm } from 'react-hook-form';
import {
  ArrowLeft,
  CalendarDays,
  CircleAlert,
  Eye,
  FileCheck2,
  Landmark,
  Plus,
  Receipt,
  RotateCcw,
  Save,
  Trash2,
  UserPlus,
  UserRoundPlus,
} from 'lucide-react';
import {
  useInvoice,
  useInvoices,
  usePayers,
  useStudents,
  useSupplierSettings,
} from '../../data/hooks';
import {
  deleteDraftInvoice,
  issueInvoice,
  saveDraftInvoice,
} from '../../data/repositories';
import { LIMITS } from '../../domain/constants';
import { formatDateCs, addDaysIso, endOfMonthIso, todayIso } from '../../domain/dates';
import { errorMessage, ValidationError } from '../../domain/errors';
import {
  applyPayerDefaultsToInitialLine,
  createDefaultInvoiceFormValues,
  invoiceToFormValues,
  isSupplierConfigured,
  payerInvoiceDefaults,
  studentNameForInvoice,
  type PayerInvoiceDefaults,
} from '../../domain/invoice';
import { isStudentEnded, isStudentSelectableForInvoice } from '../../domain/students';
import {
  calculateLineAmountHaler,
  calculateTotalHaler,
  formatMoney,
} from '../../domain/money';
import { allocateInvoiceNumber } from '../../domain/numbering';
import type {
  Invoice,
  InvoiceFormValues,
  Payer,
  PaymentMethod,
  Student,
  SupplierSettings,
  ValidationIssue,
} from '../../domain/types';
import { validateInvoiceForIssue } from '../../domain/validation';
import { buildPdfFileName } from '../../domain/email';
import { newId } from '../../lib/id';
import { draftPdfInput } from '../../pdf/draft';
import type { InvoicePdfInput } from '../../pdf/types';
import { Alert, EmptyState, Field, LoadingBlock } from '../../components/ui';
import { ConfirmDialog } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { QuickAddPayerDialog } from './QuickAddPayerDialog';
import { QuickAddStudentDialog } from './QuickAddStudentDialog';
import { PdfPreviewDialog } from './PdfPreviewDialog';

/* ------------------------------------------------------------------ */
/* Route component: waits for data, guards first run and non-drafts.    */
/* ------------------------------------------------------------------ */

export function InvoiceEditorPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const settingsState = useSupplierSettings();
  const payers = usePayers();
  const students = useStudents();
  const invoices = useInvoices();
  const invoice = useInvoice(id);

  if (
    settingsState === undefined ||
    payers === undefined ||
    students === undefined ||
    invoices === undefined ||
    (id !== undefined && invoice === undefined)
  ) {
    return <LoadingBlock label="Načítám fakturu…" />;
  }

  const settings = settingsState.settings;
  if (!settings || !isSupplierConfigured(settings)) {
    return <Navigate to="/nastaveni?prvni=1" replace />;
  }

  if (id !== undefined) {
    if (invoice === null || invoice === undefined) {
      return (
        <EmptyState
          icon={<Receipt size={30} />}
          title="Koncept nebyl nalezen"
          description="Možná byl mezitím smazán nebo je odkaz nesprávný."
          action={
            <Link to="/faktury" className="btn btn-primary">
              Zpět na faktury
            </Link>
          }
        />
      );
    }
    if (invoice.status !== 'draft') {
      return <Navigate to={`/faktury/${invoice.id}`} replace />;
    }
  }

  const editing = id !== undefined && invoice ? invoice : null;
  const existingNumbers = new Set(
    invoices.map((item) => item.number).filter((value): value is string => Boolean(value)),
  );
  const requestedStudent = searchParams.get('student') ?? '';
  const requestedPayer = searchParams.get('odberatel') ?? '';
  const preselectedStudent =
    students.find(
      (student) => student.id === requestedStudent && isStudentSelectableForInvoice(student),
    ) ?? null;

  // ?student=<id> preselects the student and their active default payer;
  // ?odberatel=<id> preselects the payer on its own.
  let preselectedPayerId = '';
  if (preselectedStudent?.payerId) {
    const defaultPayer = payers.find(
      (payer) => payer.id === preselectedStudent.payerId && payer.archivedAt === null,
    );
    if (defaultPayer) preselectedPayerId = defaultPayer.id;
  }
  if (!preselectedPayerId) {
    const payer = payers.find((item) => item.id === requestedPayer && item.archivedAt === null);
    if (payer) preselectedPayerId = payer.id;
  }

  const preselectedPayer = payers.find((payer) => payer.id === preselectedPayerId) ?? null;

  return (
    <InvoiceEditor
      key={editing?.id ?? 'new'}
      settings={settings}
      payers={payers}
      students={students}
      editingInvoice={editing}
      existingNumbers={existingNumbers}
      preselectedStudentId={preselectedStudent?.id ?? ''}
      preselectedPayerId={preselectedPayerId}
      preselectedPayerDefaults={payerInvoiceDefaults(preselectedPayer)}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Editor                                                              */
/* ------------------------------------------------------------------ */

interface InvoiceEditorProps {
  settings: SupplierSettings;
  payers: Payer[];
  students: Student[];
  editingInvoice: Invoice | null;
  existingNumbers: ReadonlySet<string>;
  preselectedStudentId: string;
  preselectedPayerId: string;
  preselectedPayerDefaults: PayerInvoiceDefaults;
}

type BusyAction = 'draft' | 'issue' | null;

const FORM_ERROR_KEY = '_form';

function issuesToErrors(issues: readonly ValidationIssue[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path || FORM_ERROR_KEY;
    if (!result[key]) result[key] = issue.message;
  }
  return result;
}

function cleanLines(lines: InvoiceFormValues['lines']) {
  return lines.map((line) => ({
    id: line.id,
    description: line.description ?? '',
    quantity: line.quantity ?? '',
    unit: line.unit ?? '',
    unitPrice: line.unitPrice ?? '',
  }));
}

function InvoiceEditor({
  settings,
  payers,
  students,
  editingInvoice,
  existingNumbers,
  preselectedStudentId,
  preselectedPayerId,
  preselectedPayerDefaults,
}: InvoiceEditorProps) {
  const navigate = useNavigate();
  const { notify } = useToast();
  const topRef = useRef<HTMLDivElement>(null);
  const allowLeaveRef = useRef(false);

  const defaultValues = useMemo<InvoiceFormValues>(
    () =>
      editingInvoice
        ? invoiceToFormValues(editingInvoice)
        : createDefaultInvoiceFormValues(settings, {
            studentId: preselectedStudentId,
            payerId: preselectedPayerId,
            payerDefaults: preselectedPayerDefaults,
          }),
    [editingInvoice, settings, preselectedStudentId, preselectedPayerId, preselectedPayerDefaults],
  );

  const { register, control, watch, getValues, setValue, formState } = useForm<InvoiceFormValues>({
    defaultValues,
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });

  // eslint-disable-next-line react-hooks/incompatible-library -- RHF's watch() is the supported way to read live values here.
  const values = watch();
  const isDirty = formState.isDirty;

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<BusyAction>(null);
  const [issueConfirmOpen, setIssueConfirmOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewInput, setPreviewInput] = useState<InvoicePdfInput | null>(null);
  const [quickAddStudentOpen, setQuickAddStudentOpen] = useState(false);
  const [quickAddPayerOpen, setQuickAddPayerOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  /* ----------------------- Unsaved changes guard -------------------- */

  const dirtyRef = useRef(false);
  dirtyRef.current = isDirty && !allowLeaveRef.current;

  const blocker = useBlocker(
    useCallback<BlockerFunction>(
      ({ currentLocation, nextLocation }) =>
        dirtyRef.current && currentLocation.pathname !== nextLocation.pathname,
      [],
    ),
  );

  useBeforeUnload(
    useCallback((event) => {
      if (dirtyRef.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    }, []),
  );

  /* ----------------------------- Helpers ---------------------------- */

  const clearErrors = useCallback((...paths: string[]) => {
    setErrors((previous) => {
      const targets = paths.length > 0 ? [...paths, FORM_ERROR_KEY] : Object.keys(previous);
      if (!targets.some((path) => path in previous)) return previous;
      const next = { ...previous };
      for (const path of targets) delete next[path];
      return next;
    });
  }, []);

  const currentPayload = useCallback((): InvoiceFormValues => {
    const raw = getValues();
    return {
      studentId: raw.studentId ?? '',
      payerId: raw.payerId ?? '',
      issueDate: raw.issueDate ?? '',
      dueDate: raw.dueDate ?? '',
      dueDateIsManual: Boolean(raw.dueDateIsManual),
      paymentMethod: raw.paymentMethod === 'cash' ? 'cash' : 'bank_transfer',
      variableSymbol: raw.paymentMethod === 'cash' ? '' : raw.variableSymbol ?? '',
      lines: cleanLines(raw.lines ?? []),
      note: raw.note ?? '',
    };
  }, [getValues]);

  const showErrors = useCallback((nextErrors: Record<string, string>, message: string) => {
    setErrors(nextErrors);
    notify(message, 'error');
    window.requestAnimationFrame(() => {
      topRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
  }, [notify]);

  /* ------------------------------ Dates ----------------------------- */

  const defaultDueDays = settings.defaultDueDays;
  const defaultDueDate = values.issueDate ? addDaysIso(values.issueDate, defaultDueDays) : '';

  const handleIssueDateChange = (raw: string) => {
    setValue('issueDate', raw, { shouldDirty: true });
    if (!getValues('dueDateIsManual')) {
      setValue('dueDate', raw ? addDaysIso(raw, defaultDueDays) : '', { shouldDirty: true });
    }
    clearErrors('issueDate', 'dueDate');
  };

  const handleDueDateChange = (raw: string) => {
    setValue('dueDate', raw, { shouldDirty: true });
    setValue('dueDateIsManual', true, { shouldDirty: true });
    clearErrors('dueDate');
  };

  const handleResetDueDate = () => {
    setValue('dueDate', defaultDueDate, { shouldDirty: true });
    setValue('dueDateIsManual', false, { shouldDirty: true });
    clearErrors('dueDate');
  };

  const handleEndOfMonth = () => {
    const end = values.issueDate ? endOfMonthIso(values.issueDate) : '';
    if (!end) return;
    setValue('dueDate', end, { shouldDirty: true });
    setValue('dueDateIsManual', true, { shouldDirty: true });
    clearErrors('dueDate');
  };

  /* ------------------------ Student & payer ------------------------- */

  const selectableStudents = useMemo(() => {
    const selectable = students.filter((student) => isStudentSelectableForInvoice(student));
    const current = students.find((student) => student.id === values.studentId);
    // Keep an already selected student visible when editing a draft, even if
    // their status changed after the draft was saved.
    if (current && !isStudentSelectableForInvoice(current)) return [...selectable, current];
    return selectable;
  }, [students, values.studentId]);

  const selectablePayers = useMemo(() => {
    const active = payers.filter((payer) => payer.archivedAt === null);
    const current = payers.find((payer) => payer.id === values.payerId);
    if (current && current.archivedAt !== null) return [...active, current];
    return active;
  }, [payers, values.payerId]);

  const selectedStudent = students.find((student) => student.id === values.studentId) ?? null;
  const selectedPayer = payers.find((payer) => payer.id === values.payerId) ?? null;

  const applyPayerLineDefaults = (previousPayerId: string, nextPayerId: string) => {
    if (editingInvoice) return;
    const previousDefaults = payerInvoiceDefaults(payers.find((payer) => payer.id === previousPayerId));
    const nextDefaults = payerInvoiceDefaults(payers.find((payer) => payer.id === nextPayerId));
    const currentLines = getValues('lines') ?? [];
    const nextLines = applyPayerDefaultsToInitialLine(currentLines, previousDefaults, nextDefaults);
    if (nextLines !== currentLines) {
      setValue('lines', nextLines.map((line) => ({ ...line })), { shouldDirty: true });
      clearErrors('lines');
    }
  };

  const handleStudentChange = (studentId: string) => {
    const previousPayerId = getValues('payerId');
    setValue('studentId', studentId, { shouldDirty: true });
    clearErrors('studentId');
    // Selecting a student prefills the student's active default payer.
    // The payer can still be changed for this invoice only.
    const student = students.find((item) => item.id === studentId);
    const defaultPayer = student?.payerId
      ? payers.find((payer) => payer.id === student.payerId && payer.archivedAt === null)
      : undefined;
    if (defaultPayer) {
      setValue('payerId', defaultPayer.id, { shouldDirty: true });
      clearErrors('payerId');
      if (previousPayerId !== defaultPayer.id) {
        applyPayerLineDefaults(previousPayerId, defaultPayer.id);
      }
    }
  };

  const handlePayerChange = (payerId: string) => {
    const previousPayerId = getValues('payerId');
    setValue('payerId', payerId, { shouldDirty: true });
    clearErrors('payerId');
    if (previousPayerId !== payerId) {
      applyPayerLineDefaults(previousPayerId, payerId);
    }
  };

  const handleStudentCreated = (student: Student) => {
    setQuickAddStudentOpen(false);
    handleStudentChange(student.id);
  };

  const handlePayerCreated = (payer: Payer) => {
    setQuickAddPayerOpen(false);
    handlePayerChange(payer.id);
  };

  /* ----------------------------- Payment ---------------------------- */

  const changePaymentMethod = (method: PaymentMethod) => {
    setValue('paymentMethod', method, { shouldDirty: true });
    if (method === 'cash') setValue('variableSymbol', '', { shouldDirty: true });
    clearErrors('paymentMethod', 'variableSymbol');
  };

  /* ------------------------------ Lines ----------------------------- */

  const lineQuantity = (line: InvoiceFormValues['lines'][number] | undefined) => {
    const amount = line ? calculateLineAmountHaler(line) : null;
    return amount;
  };

  const addLine = () => {
    const unit = settings.defaultUnit.trim() || 'hodina';
    append({ id: newId(), description: '', quantity: '1', unit, unitPrice: '' });
    clearErrors('lines');
  };

  const removeLine = (index: number) => {
    if (fields.length <= 1) return;
    remove(index);
    clearErrors(...Object.keys(errors).filter((key) => key.startsWith('lines.')));
  };

  /* ----------------------------- Preview ---------------------------- */

  const handlePreview = () => {
    const payload = currentPayload();
    if (!payload.payerId) {
      notify('Pro náhled PDF nejprve vyberte odběratele.', 'error');
      return;
    }
    const payer = payers.find((item) => item.id === payload.payerId);
    if (!payer) {
      notify('Vybraný odběratel nebyl nalezen. Vyberte prosím jiného.', 'error');
      return;
    }
    const student = students.find((item) => item.id === payload.studentId);
    setPreviewInput(draftPdfInput(payload, settings, payer, student?.name ?? null));
    setPreviewOpen(true);
  };

  /* ----------------------------- Saving ----------------------------- */

  const leaveTo = (path: string) => {
    allowLeaveRef.current = true;
    // The blocker callback reads refs synchronously during navigate(), before
    // the next render would recompute dirtyRef.
    dirtyRef.current = false;
    navigate(path, { replace: true });
  };

  const handleSaveDraft = async () => {
    if (busy) return;
    setBusy('draft');
    try {
      await saveDraftInvoice(editingInvoice?.id ?? null, currentPayload());
      notify('Koncept byl uložen do archivu. Můžete ho tam kdykoli znovu otevřít a dokončit.');
      leaveTo('/faktury');
    } catch (error) {
      if (error instanceof ValidationError) {
        showErrors(issuesToErrors(error.issues), 'Koncept se nepodařilo uložit. Zkontrolujte zadané údaje.');
      } else {
        notify(errorMessage(error, 'Koncept se nepodařilo uložit.'), 'error');
      }
    } finally {
      setBusy(null);
    }
  };

  const validateForIssue = (payload: InvoiceFormValues): boolean => {
    const issues = validateInvoiceForIssue(payload, { settings, payers, students });
    if (issues.length > 0) {
      showErrors(issuesToErrors(issues), 'Fakturu zatím nelze vystavit. Zkontrolujte zvýrazněná pole.');
      return false;
    }
    setErrors({});
    return true;
  };

  const handleIssueClick = () => {
    if (busy) return;
    if (validateForIssue(currentPayload())) setIssueConfirmOpen(true);
  };

  const handleIssueConfirmed = async () => {
    const payload = currentPayload();
    if (!validateForIssue(payload)) {
      setIssueConfirmOpen(false);
      return;
    }
    setBusy('issue');
    try {
      const issued = await issueInvoice(editingInvoice?.id ?? null, payload);
      setIssueConfirmOpen(false);
      notify(`Faktura č. ${issued.number} byla vystavena a uložena do archivu.`);
      leaveTo(`/faktury/${issued.id}`);
    } catch (error) {
      setIssueConfirmOpen(false);
      if (error instanceof ValidationError) {
        showErrors(issuesToErrors(error.issues), 'Fakturu se nepodařilo vystavit. Zkontrolujte zvýrazněná pole.');
      } else {
        notify(errorMessage(error, 'Fakturu se nepodařilo vystavit.'), 'error');
      }
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteDraft = async () => {
    if (!editingInvoice) return;
    setDeleting(true);
    try {
      await deleteDraftInvoice(editingInvoice.id);
      notify('Koncept byl smazán.');
      setDeleteOpen(false);
      leaveTo('/faktury');
    } catch (error) {
      setDeleteOpen(false);
      notify(errorMessage(error, 'Koncept se nepodařilo smazat.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  /* ---------------------------- Derived UI -------------------------- */

  const previewNumber = useMemo(() => {
    const issueDate = values.issueDate || todayIso();
    return (
      allocateInvoiceNumber({
        numberPattern: settings.numberPattern,
        numberPadding: settings.numberPadding,
        resetNumberingYearly: settings.resetNumberingYearly,
        nextNumber: settings.nextNumber,
        nextNumberYear: settings.nextNumberYear,
        issueDate,
        existingNumbers,
      })?.number ?? null
    );
  }, [values.issueDate, settings, existingNumbers]);

  const totalHaler = calculateTotalHaler(values.lines ?? []);
  const errorEntries = Object.entries(errors);
  const editing = editingInvoice !== null;
  const paymentIsBank = values.paymentMethod !== 'cash';
  const busyAny = busy !== null;

  /* ------------------------------ Render ---------------------------- */

  return (
    <div className="editor-page" ref={topRef}>
      <Link to="/faktury" className="back-link">
        <ArrowLeft size={17} aria-hidden="true" />
        Zpět na faktury
      </Link>

      <div className="page-header">
        <div>
          <p className="eyebrow">{editing ? 'Koncept faktury' : 'Nová faktura'}</p>
          <h1 className="page-title">{editing ? 'Upravit koncept' : 'Vystavit fakturu'}</h1>
          <p className="page-subtitle">
            {editing
              ? 'Koncept můžete libovolně měnit. Číslo faktury se přidělí až při vystavení.'
              : 'Vyberte studenta a odběratele, doplňte položky a fakturu vystavte. Číslo se přidělí až při vystavení.'}
          </p>
        </div>
      </div>

      {editing ? (
        <Alert tone="info" title="Toto je zatím koncept">
          Koncept ještě nemá číslo faktury. Náhled PDF má vodoznak KONCEPT a neobsahuje QR platbu – ta se vytvoří až u
          vystavené faktury.
        </Alert>
      ) : null}

      {errorEntries.length > 0 ? (
        <Alert tone="danger" title="Fakturu se zatím nepodařilo vystavit">
          <ul className="error-list">
            {errorEntries.map(([key, message]) => (
              <li key={key}>{message}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      <form className="editor-layout" onSubmit={(event) => event.preventDefault()} noValidate>
        <div className="editor-main">
          {/* Student & payer --------------------------------------------- */}
          <section className="card form-card" aria-labelledby="editor-parties-heading">
            <div className="card-head-row">
              <div>
                <h2 className="card-title" id="editor-parties-heading">
                  Student a odběratel
                </h2>
                <p className="card-subtitle">
                  Student je ten, komu probíhá výuka (podle něj se počítají zbývající hodiny). Odběratel je ten, kdo
                  fakturu hradí.
                </p>
              </div>
              <div className="card-head-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setQuickAddStudentOpen(true)}
                >
                  <UserRoundPlus size={15} aria-hidden="true" />
                  Nový student
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setQuickAddPayerOpen(true)}
                >
                  <UserPlus size={15} aria-hidden="true" />
                  Nový odběratel
                </button>
              </div>
            </div>

            <div className="form-grid">
              <Field label="Student" htmlFor="invoice-student" error={errors.studentId} required>
                <select
                  id="invoice-student"
                  className="input select"
                  value={values.studentId}
                  aria-invalid={Boolean(errors.studentId)}
                  onChange={(event) => handleStudentChange(event.target.value)}
                >
                  <option value="">— Vyberte studenta —</option>
                  {selectableStudents.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.name}
                      {student.status === 'paused'
                        ? ' (pauza)'
                        : isStudentEnded(student)
                          ? ' (ukončeno)'
                          : ''}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Odběratel" htmlFor="invoice-payer" error={errors.payerId} required>
                <select
                  id="invoice-payer"
                  className="input select"
                  value={values.payerId}
                  aria-invalid={Boolean(errors.payerId)}
                  onChange={(event) => handlePayerChange(event.target.value)}
                >
                  <option value="">— Vyberte odběratele —</option>
                  {selectablePayers.map((payer) => (
                    <option key={payer.id} value={payer.id}>
                      {payer.name}
                      {payer.archivedAt !== null ? ' (archivovaný)' : ''} – {payer.city}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            {selectedStudent && selectedStudent.payerId !== values.payerId ? (
              <p className="field-hint">
                Výchozí odběratel studenta {selectedStudent.name} je{' '}
                {payers.find((payer) => payer.id === selectedStudent.payerId)?.name ?? 'neznámý'}. Pro tuto fakturu
                je vybraný jiný odběratel.
              </p>
            ) : null}

            {selectedPayer ? (
              <div className="selected-customer">
                <div>
                  <p className="selected-customer-name">{selectedPayer.name}</p>
                  <p className="selected-customer-line">
                    {selectedPayer.street}, {selectedPayer.postalCode} {selectedPayer.city}
                  </p>
                  <p className="selected-customer-line">
                    {selectedPayer.ico ? `IČO ${selectedPayer.ico}` : 'IČO neuvedeno'}
                    {selectedPayer.dic ? ` · DIČ ${selectedPayer.dic}` : ''}
                  </p>
                  {selectedStudent && studentNameForInvoice(selectedStudent.name, selectedPayer.name) ? (
                    <p className="selected-customer-line">
                      Na fakturu se vytiskne: <strong>Za studenta: {selectedStudent.name}</strong>
                    </p>
                  ) : null}
                </div>
                <div className="selected-customer-contact">
                  <span>{selectedPayer.email || 'Bez e-mailu'}</span>
                  {selectedPayer.phone ? <span>{selectedPayer.phone}</span> : null}
                </div>
              </div>
            ) : (
              <p className="field-hint">
                Odběratele najdete v seznamu, nebo ho rovnou přidejte tlačítkem „Nový odběratel“. Při výběru studenta
                se předvyplní jeho výchozí odběratel.
              </p>
            )}
          </section>

          {/* Dates ------------------------------------------------------- */}
          <section className="card form-card" aria-labelledby="editor-dates-heading">
            <div className="card-head-row">
              <div>
                <h2 className="card-title" id="editor-dates-heading">
                  Data
                </h2>
                <p className="card-subtitle">
                  Splatnost se automaticky počítá jako datum vystavení + {defaultDueDays}{' '}
                  {defaultDueDays === 1 ? 'den' : defaultDueDays >= 2 && defaultDueDays <= 4 ? 'dny' : 'dní'}.
                </p>
              </div>
            </div>

            <div className="form-grid">
              <Field label="Datum vystavení" htmlFor="invoice-issue-date" error={errors.issueDate} required>
                <input
                  id="invoice-issue-date"
                  className="input"
                  type="date"
                  value={values.issueDate}
                  aria-invalid={Boolean(errors.issueDate)}
                  onChange={(event) => handleIssueDateChange(event.target.value)}
                />
              </Field>

              <Field
                label="Datum splatnosti"
                htmlFor="invoice-due-date"
                error={errors.dueDate}
                required
                hint={
                  values.dueDateIsManual
                    ? 'Ručně zadané datum – při změně data vystavení zůstane stejné.'
                    : `Automaticky: výchozí splatnost ${defaultDueDays} dní.`
                }
              >
                <input
                  id="invoice-due-date"
                  className="input"
                  type="date"
                  value={values.dueDate}
                  aria-invalid={Boolean(errors.dueDate)}
                  onChange={(event) => handleDueDateChange(event.target.value)}
                />
                <div className="date-shortcuts">
                  <button type="button" className="link-btn" onClick={handleEndOfMonth}>
                    <CalendarDays size={14} aria-hidden="true" />
                    Konec měsíce
                  </button>
                  {values.dueDateIsManual ? (
                    <button type="button" className="link-btn" onClick={handleResetDueDate}>
                      <RotateCcw size={14} aria-hidden="true" />
                      Vrátit výchozí{defaultDueDate ? ` (${formatDateCs(defaultDueDate)})` : ''}
                    </button>
                  ) : (
                    <span className="manual-flag" hidden>
                      automaticky
                    </span>
                  )}
                </div>
              </Field>
            </div>
          </section>

          {/* Payment ----------------------------------------------------- */}
          <section className="card form-card" aria-labelledby="editor-payment-heading">
            <div className="card-head-row">
              <div>
                <h2 className="card-title" id="editor-payment-heading">
                  Platba
                </h2>
                <p className="card-subtitle">
                  QR platba se na fakturu přidá jen u platby převodem na český účet.
                </p>
              </div>
            </div>

            <div className="field">
              <span className="field-label" id="invoice-payment-label">
                Forma úhrady
              </span>
              <div className="radio-cards" role="radiogroup" aria-labelledby="invoice-payment-label">
                <label className={`radio-card${paymentIsBank ? ' selected' : ''}`}>
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="bank_transfer"
                    checked={paymentIsBank}
                    onChange={() => changePaymentMethod('bank_transfer')}
                  />
                  <Landmark size={20} className="radio-card-icon" aria-hidden="true" />
                  <span className="radio-card-text">
                    <span className="radio-card-title">Převodem na účet</span>
                    <span className="radio-card-desc">
                      {settings.bankAccount || settings.iban
                        ? `Účet ${settings.bankAccount || settings.iban}`
                        : 'V nastavení zatím není vyplněný účet'}
                    </span>
                  </span>
                </label>
                <label className={`radio-card${!paymentIsBank ? ' selected' : ''}`}>
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="cash"
                    checked={!paymentIsBank}
                    onChange={() => changePaymentMethod('cash')}
                  />
                  <Receipt size={20} className="radio-card-icon" aria-hidden="true" />
                  <span className="radio-card-text">
                    <span className="radio-card-title">Hotově</span>
                    <span className="radio-card-desc">Bez QR platby a platebních údajů</span>
                  </span>
                </label>
              </div>
              {errors.paymentMethod ? <p className="field-error">{errors.paymentMethod}</p> : null}
            </div>

            {paymentIsBank ? (
              <Field
                label="Variabilní symbol"
                htmlFor="invoice-variable-symbol"
                error={errors.variableSymbol}
                hint="Nepovinné. Když pole necháte prázdné, variabilní symbol se doplní z čísla faktury (jen číslice)."
              >
                <input
                  id="invoice-variable-symbol"
                  className="input input-narrow"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={LIMITS.maxVariableSymbolDigits}
                  {...register('variableSymbol')}
                  onChange={(event) => {
                    setValue('variableSymbol', event.target.value.replace(/\D/g, ''), { shouldDirty: true });
                    clearErrors('variableSymbol');
                  }}
                  placeholder="Např. 2026001"
                />
              </Field>
            ) : (
              <p className="field-hint">
                Při platbě hotově se na fakturu nevypisují platební údaje ani QR platba.
              </p>
            )}
          </section>

          {/* Lines ------------------------------------------------------- */}
          <section className="card form-card" aria-labelledby="editor-lines-heading">
            <div className="card-head-row">
              <div>
                <h2 className="card-title" id="editor-lines-heading">
                  Položky faktury
                </h2>
                <p className="card-subtitle">
                  Množství může mít až 3 desetinná místa, cena až 2. Částky se počítají v korunách bez DPH.
                </p>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={addLine}>
                <Plus size={15} aria-hidden="true" />
                Přidat položku
              </button>
            </div>

            {errors.lines ? <p className="field-error">{errors.lines}</p> : null}

            <div className="lines-scroll">
              <div className="lines-table">
                <div className="line-head" aria-hidden="true">
                  <span>Popis</span>
                  <span>Množství</span>
                  <span>Jednotka</span>
                  <span>Cena za jednotku (Kč)</span>
                  <span className="align-right">Částka</span>
                  <span />
                </div>
                {fields.map((field, index) => {
                  const line = values.lines?.[index];
                  const amount = lineQuantity(line);
                  const descriptionError = errors[`lines.${index}.description`];
                  const quantityError = errors[`lines.${index}.quantity`];
                  const unitError = errors[`lines.${index}.unit`];
                  const priceError = errors[`lines.${index}.unitPrice`];
                  const descriptionField = register(`lines.${index}.description`);
                  const quantityField = register(`lines.${index}.quantity`);
                  const unitField = register(`lines.${index}.unit`);
                  const priceField = register(`lines.${index}.unitPrice`);
                  return (
                    <div className="line-row" key={field.id} data-testid={`invoice-line-${index}`}>
                      <div className="line-cell">
                        <label className="line-cell-label" htmlFor={`line-${index}-description`}>
                          Popis
                        </label>
                        <input
                          id={`line-${index}-description`}
                          className={`input${descriptionError ? ' input-invalid' : ''}`}
                          type="text"
                          autoComplete="off"
                          maxLength={LIMITS.maxLineDescription}
                          placeholder="Např. Výuka angličtiny – listopad 2026"
                          aria-invalid={Boolean(descriptionError)}
                          {...descriptionField}
                          onChange={(event) => {
                            descriptionField.onChange(event);
                            clearErrors(`lines.${index}.description`, 'lines');
                          }}
                        />
                        {descriptionError ? <p className="field-error">{descriptionError}</p> : null}
                      </div>
                      <div className="line-cell">
                        <label className="line-cell-label" htmlFor={`line-${index}-quantity`}>
                          Množství
                        </label>
                        <input
                          id={`line-${index}-quantity`}
                          className={`input${quantityError ? ' input-invalid' : ''}`}
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          maxLength={12}
                          aria-invalid={Boolean(quantityError)}
                          {...quantityField}
                          onChange={(event) => {
                            quantityField.onChange(event);
                            clearErrors(`lines.${index}.quantity`, `lines.${index}.unitPrice`, 'lines');
                          }}
                        />
                        {quantityError ? <p className="field-error">{quantityError}</p> : null}
                      </div>
                      <div className="line-cell">
                        <label className="line-cell-label" htmlFor={`line-${index}-unit`}>
                          Jednotka
                        </label>
                        <input
                          id={`line-${index}-unit`}
                          className={`input${unitError ? ' input-invalid' : ''}`}
                          type="text"
                          autoComplete="off"
                          maxLength={LIMITS.maxLineUnit}
                          aria-invalid={Boolean(unitError)}
                          {...unitField}
                          onChange={(event) => {
                            unitField.onChange(event);
                            clearErrors(`lines.${index}.unit`, 'lines');
                          }}
                        />
                        {unitError ? <p className="field-error">{unitError}</p> : null}
                      </div>
                      <div className="line-cell">
                        <label className="line-cell-label" htmlFor={`line-${index}-price`}>
                          Cena za jednotku (Kč)
                        </label>
                        <input
                          id={`line-${index}-price`}
                          className={`input${priceError ? ' input-invalid' : ''}`}
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          maxLength={16}
                          placeholder="Např. 350"
                          aria-invalid={Boolean(priceError)}
                          {...priceField}
                          onChange={(event) => {
                            priceField.onChange(event);
                            clearErrors(`lines.${index}.unitPrice`, `lines.${index}.quantity`, 'lines');
                          }}
                        />
                        {priceError ? <p className="field-error">{priceError}</p> : null}
                      </div>
                      <div className="line-cell line-amount-cell">
                        <span className="line-cell-label">Částka</span>
                        <output
                          className={`line-amount${amount == null ? ' muted' : ''}`}
                          data-testid={`invoice-line-amount-${index}`}
                        >
                          {amount != null ? formatMoney(amount) : '—'}
                        </output>
                      </div>
                      <div className="line-cell line-remove-cell">
                        <button
                          type="button"
                          className="icon-btn icon-btn-danger"
                          onClick={() => removeLine(index)}
                          disabled={fields.length <= 1}
                          title={
                            fields.length <= 1
                              ? 'Faktura musí mít alespoň jednu položku.'
                              : 'Odebrat položku'
                          }
                          aria-label={`Odebrat položku ${index + 1}`}
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="line-total-row">
              <span className="line-total-label">Celkem k úhradě</span>
              <strong className="line-total-value" data-testid="editor-total">
                {formatMoney(totalHaler)}
              </strong>
            </div>
          </section>

          {/* Note -------------------------------------------------------- */}
          <section className="card form-card" aria-labelledby="editor-note-heading">
            <div className="card-head-row">
              <div>
                <h2 className="card-title" id="editor-note-heading">
                  Poznámka na faktuře
                </h2>
                <p className="card-subtitle">Nepovinné. Zobrazí se na faktuře i v PDF.</p>
              </div>
            </div>
            <Field label="Poznámka" htmlFor="invoice-note" error={errors.note}>
              <textarea
                id="invoice-note"
                className="textarea"
                rows={3}
                maxLength={LIMITS.maxNote}
                placeholder="Např. Děkujeme za včasnou úhradu. Výuka probíhá každé pondělí."
                {...register('note')}
                onChange={(event) => {
                  setValue('note', event.target.value, { shouldDirty: true });
                  clearErrors('note');
                }}
              />
            </Field>
          </section>
        </div>

        {/* Sticky summary ------------------------------------------------ */}
        <aside className="editor-aside" aria-label="Souhrn faktury">
          <div className="card summary-card">
            <div className="summary-number-block">
              <span className="summary-label">Číslo faktury</span>
              <strong className="summary-number" data-testid="editor-number-preview">
                {previewNumber ?? '—'}
              </strong>
              <span className="summary-hint">
                {editing
                  ? 'Koncept – číslo se přidělí až při vystavení.'
                  : 'Orientační číslo, přidělí se při vystavení.'}
              </span>
            </div>

            <div className="summary-total-block">
              <span className="summary-label">Celkem k úhradě</span>
              <strong className="summary-total" data-testid="summary-total">
                {formatMoney(totalHaler)}
              </strong>
              <span className="summary-hint">Neplátce DPH – bez DPH.</span>
            </div>

            <dl className="summary-rows">
              <div>
                <dt>Student</dt>
                <dd>{selectedStudent?.name ?? <span className="muted">Nevybrán</span>}</dd>
              </div>
              <div>
                <dt>Odběratel</dt>
                <dd>{selectedPayer?.name ?? <span className="muted">Nevybrán</span>}</dd>
              </div>
              <div>
                <dt>Splatnost</dt>
                <dd>{values.dueDate ? formatDateCs(values.dueDate) : <span className="muted">—</span>}</dd>
              </div>
              <div>
                <dt>Úhrada</dt>
                <dd>{paymentIsBank ? 'Převodem' : 'Hotově'}</dd>
              </div>
            </dl>

            <div className="summary-actions">
              <button
                type="button"
                className="btn btn-primary btn-lg btn-block"
                onClick={handleIssueClick}
                disabled={busyAny}
              >
                <FileCheck2 size={19} aria-hidden="true" />
                Vystavit fakturu
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={handleSaveDraft}
                disabled={busyAny}
              >
                <Save size={17} aria-hidden="true" />
                {busy === 'draft' ? 'Ukládám koncept…' : 'Uložit koncept'}
              </button>
              <button type="button" className="btn btn-secondary btn-block" onClick={handlePreview} disabled={busyAny}>
                <Eye size={17} aria-hidden="true" />
                Náhled PDF
              </button>
            </div>

            <p className="summary-note">
              <CircleAlert size={14} aria-hidden="true" />
              <span>
                Rozpracovaná faktura se automaticky neukládá. Uložte ji tlačítkem „Uložit koncept“, nebo ji rovnou
                vystavte.
              </span>
            </p>

            {editingInvoice ? (
              <button
                type="button"
                className="btn btn-ghost btn-danger-text btn-block"
                onClick={() => setDeleteOpen(true)}
                disabled={busyAny}
              >
                <Trash2 size={16} aria-hidden="true" />
                Smazat koncept
              </button>
            ) : null}
          </div>
        </aside>
      </form>

      {/* Modals ---------------------------------------------------------- */}
      <QuickAddStudentDialog
        open={quickAddStudentOpen}
        onClose={() => setQuickAddStudentOpen(false)}
        onCreated={handleStudentCreated}
      />

      <QuickAddPayerDialog
        open={quickAddPayerOpen}
        onClose={() => setQuickAddPayerOpen(false)}
        onCreated={handlePayerCreated}
        selectedStudent={selectedStudent}
      />

      {previewOpen && previewInput ? (
        <PdfPreviewDialog
          invoice={previewInput}
          title="Náhled konceptu faktury"
          fileName={buildPdfFileName(null, true)}
          onClose={() => {
            setPreviewOpen(false);
            setPreviewInput(null);
          }}
        />
      ) : null}

      <ConfirmDialog
        open={issueConfirmOpen}
        title="Vystavit fakturu?"
        confirmLabel="Vystavit a přidělit číslo"
        busy={busy === 'issue'}
        onCancel={() => {
          if (busy !== 'issue') setIssueConfirmOpen(false);
        }}
        onConfirm={handleIssueConfirmed}
      >
        <p>
          Faktura dostane číslo <strong>{previewNumber ?? '—'}</strong> a uloží se do archivu jako vystavená.
        </p>
        <p className="muted">
          Vystavenou fakturu už nebude možné upravit ani smazat – půjde pouze stornovat (číslo zůstane zachované).
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={deleteOpen}
        title="Smazat koncept?"
        confirmLabel="Smazat koncept"
        tone="danger"
        busy={deleting}
        onCancel={() => {
          if (!deleting) setDeleteOpen(false);
        }}
        onConfirm={handleDeleteDraft}
      >
        <p>
          Koncept bude trvale smazán. Tuto akci nelze vrátit. Číslo faktury mu ještě nebylo přiděleno, takže se nic
          neovlivní v číselné řadě.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Opustit rozpracovanou fakturu?"
        confirmLabel="Opustit stránku"
        cancelLabel="Zůstat na stránce"
        tone="danger"
        onCancel={() => blocker.reset?.()}
        onConfirm={() => {
          allowLeaveRef.current = true;
          dirtyRef.current = false;
          blocker.proceed?.();
        }}
      >
        <p>
          Máte neuložené změny. Pokud stránku opustíte, rozpracovaná faktura se neuloží. Můžete se ale vrátit a
          rovnou ji uložit jako koncept.
        </p>
      </ConfirmDialog>
    </div>
  );
}
