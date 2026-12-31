import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ChevronRight,
  FilePlus2,
  FileText,
  GraduationCap,
  Mail,
  Pencil,
  Plus,
  UserRoundPlus,
} from 'lucide-react';
import { useInvoices, usePayers, useStudent, useStudentLessons } from '../../data/hooks';
import { setStudentStatus } from '../../data/repositories';
import { formatDateCs, formatDateTimeCs } from '../../domain/dates';
import { errorMessage } from '../../domain/errors';
import { invoicedAmountForStudent } from '../../domain/finance';
import { formatMoney } from '../../domain/money';
import {
  isStudentEnded,
  isStudentSelectableForInvoice,
  STUDENT_STATUS_LABELS,
} from '../../domain/students';
import type { Payer } from '../../domain/types';
import { Alert, EmptyState, InvoiceSentBadge, LoadingBlock, StatusBadge } from '../../components/ui';
import { ConfirmDialog } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import {
  invoiceDetailPath,
  invoiceDisplayNumber,
  invoiceDisplayTotal,
  invoicePayerName,
  invoiceStudentName,
} from '../invoices/invoiceUtils';
import { CreatePayerFromStudentDialog } from './CreatePayerFromStudentDialog';
import { StudentAttendanceCard } from './StudentAttendanceCard';

export function StudentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const student = useStudent(id);
  const invoices = useInvoices();
  const lessons = useStudentLessons(id);
  const payers = usePayers();
  const { notify } = useToast();
  const [endOpen, setEndOpen] = useState(false);
  const [createPayerOpen, setCreatePayerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const history = useMemo(
    () => (invoices ?? []).filter((invoice) => invoice.studentId === id),
    [invoices, id],
  );
  const payersById = useMemo(() => {
    const map = new Map<string, Payer>();
    for (const payer of payers ?? []) map.set(payer.id, payer);
    return map;
  }, [payers]);
  const studentsById = useMemo(() => {
    const map = new Map<string, NonNullable<typeof student>>();
    if (student) map.set(student.id, student);
    return map;
  }, [student]);

  if (student === undefined || invoices === undefined || lessons === undefined || payers === undefined) {
    return <LoadingBlock label="Načítám studenta…" />;
  }
  if (student === null) {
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

  const isEnded = isStudentEnded(student);
  const canCreateInvoice = isStudentSelectableForInvoice(student);
  const detailPath = `/studenti/${student.id}`;
  const payer = student.payerId ? payersById.get(student.payerId) ?? null : null;
  const totalInvoicedHaler = invoicedAmountForStudent(invoices, student.id);

  const handleEnd = async () => {
    setBusy(true);
    setActionError(null);
    try {
      await setStudentStatus(student.id, 'ended');
      setEndOpen(false);
      notify(`Student ${student.name} byl ukončen.`);
    } catch (error) {
      setActionError(errorMessage(error, 'Studenta se nepodařilo ukončit.'));
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async () => {
    setBusy(true);
    setActionError(null);
    try {
      await setStudentStatus(student.id, 'regular');
      notify(`Student ${student.name} byl obnoven mezi aktivní.`);
    } catch (error) {
      setActionError(errorMessage(error, 'Studenta se nepodařilo obnovit.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="student-detail-page">
      <Link to="/studenti" className="back-link">
        <ArrowLeft size={17} aria-hidden="true" />
        Zpět na studenty
      </Link>

      <div className="page-header">
        <div>
          <p className="eyebrow">Student</p>
          <div className="title-line">
            <h1 className="page-title">{student.name}</h1>
            <span className={`badge badge-student-${student.status}`}>{STUDENT_STATUS_LABELS[student.status]}</span>
          </div>
          <p className="page-subtitle">
            {payer ? `Výchozí odběratel: ${payer.name}` : 'Výchozí odběratel zatím není určen'}
          </p>
        </div>
        <div className="actions-row">
          {isEnded ? (
            <button type="button" className="btn btn-primary" onClick={handleRestore} disabled={busy}>
              <ArchiveRestore size={17} aria-hidden="true" />
              {busy ? 'Obnovuji…' : 'Obnovit mezi aktivní'}
            </button>
          ) : canCreateInvoice ? (
            <Link to={`/faktury/nova?student=${student.id}`} className="btn btn-primary">
              <FilePlus2 size={17} aria-hidden="true" />
              Nová faktura
            </Link>
          ) : null}
          <Link
            to={`${detailPath}/upravit?navrat=${encodeURIComponent(detailPath)}`}
            className="btn btn-secondary"
          >
            <Pencil size={16} aria-hidden="true" />
            Upravit
          </Link>
          {isEnded ? null : (
            <button type="button" className="btn btn-secondary" onClick={() => setEndOpen(true)} disabled={busy}>
              <Archive size={16} aria-hidden="true" />
              Ukončit studium
            </button>
          )}
        </div>
      </div>

      {actionError ? (
        <Alert tone="danger" title="Akce se nepovedla">
          {actionError}
        </Alert>
      ) : null}

      {isEnded ? (
        <Alert tone="info" title="Student je ukončený">
          Student se nezobrazuje v přehledu Výuka ani v nabídce u nových faktur. Zůstatek hodin, lekce a historie
          faktur zůstávají zachované. Nové lekce můžete přidávat až po obnovení mezi aktivní, stávající lekce lze dál
          odebírat.
        </Alert>
      ) : null}

      <div className="customer-detail-layout student-detail-layout">
        <div className="detail-main">
          <section className="card" aria-labelledby="student-info-heading">
            <h2 className="card-title" id="student-info-heading">
              Údaje studenta
            </h2>
            <dl className="kv">
              <dt>Jméno studenta</dt>
              <dd>{student.name}</dd>
              <dt>Stav</dt>
              <dd>
                <span className={`badge badge-student-${student.status}`}>
                  {STUDENT_STATUS_LABELS[student.status]}
                </span>
                {isEnded && student.endedAt ? (
                  <span className="muted"> od {formatDateCs(student.endedAt.slice(0, 10))}</span>
                ) : null}
              </dd>
              <dt>E-mail studenta</dt>
              <dd>
                {student.email ? (
                  <a href={`mailto:${student.email}`} className="inline-link">
                    <Mail size={14} aria-hidden="true" />
                    {student.email}
                  </a>
                ) : (
                  <span className="muted">Neuveden</span>
                )}
              </dd>
              <dt>Datum narození</dt>
              <dd>
                {student.birthday ? formatDateCs(student.birthday) : <span className="muted">Neuvedeno</span>}
              </dd>
              <dt>Výchozí odběratel</dt>
              <dd>
                {payer ? (
                  <>
                    <Link to={`/odberatele/${payer.id}`} className="inline-link">
                      {payer.name}
                    </Link>
                    {payer.archivedAt !== null ? <span className="muted"> (archivovaný)</span> : null}
                  </>
                ) : (
                  <span className="muted">Zatím neurčeno</span>
                )}
              </dd>
            </dl>

            {payer === null ? (
              <div className="student-no-payer">
                <p className="field-hint">
                  Student zatím nemá výchozího odběratele. Můžete ho vytvořit z fakturačních údajů studenta, nebo
                  odběratele vybrat až při vystavování faktury.
                </p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setCreatePayerOpen(true)}
                >
                  <UserRoundPlus size={15} aria-hidden="true" />
                  Vytvořit odběratele ze studenta
                </button>
              </div>
            ) : null}

            {student.note ? (
              <div className="note-box">
                <p className="note-box-label">Interní poznámka</p>
                <p className="note-box-text">{student.note}</p>
                <p className="field-hint">Na fakturu se nevypisuje.</p>
              </div>
            ) : null}

            <p className="meta-text">
              Přidán {formatDateTimeCs(student.createdAt)} · upraven {formatDateTimeCs(student.updatedAt)}
            </p>
          </section>

          <section className="card" aria-labelledby="student-history-heading">
            <div className="card-head-row">
              <div>
                <h2 className="card-title" id="student-history-heading">
                  Historie faktur
                </h2>
                <p className="card-subtitle">Všechny faktury tohoto studenta od nejnovější.</p>
              </div>
              <div className="student-history-side">
                <div className="student-total-box" data-testid="student-total-invoiced">
                  <span className="student-total-label">Vystaveno celkem</span>
                  <strong className="student-total-value">{formatMoney(totalInvoicedHaler)}</strong>
                  <span className="student-total-hint">
                    Vystavené a zaplacené faktury, bez konceptů a stornovaných.
                  </span>
                </div>
                {canCreateInvoice && history.length > 0 ? (
                  <Link to={`/faktury/nova?student=${student.id}`} className="btn btn-secondary btn-sm">
                    <Plus size={15} aria-hidden="true" />
                    Nová faktura
                  </Link>
                ) : null}
              </div>
            </div>

            {history.length === 0 ? (
              <div className="empty-inline">
                <div className="empty-icon small" aria-hidden="true">
                  <FileText size={22} />
                </div>
                <p className="empty-inline-title">Zatím žádné faktury</p>
                <p className="empty-inline-text">
                  {isEnded
                    ? 'Tomuto studentovi zatím nebyla vystavena žádná faktura.'
                    : 'Jakmile tomuto studentovi vystavíte první fakturu, objeví se tady i s částkou a stavem.'}
                </p>
              </div>
            ) : (
              <div className="history-list">
                {history.map((invoice) => {
                  const total = invoiceDisplayTotal(invoice);
                  const studentName = invoiceStudentName(invoice, studentsById);
                  const payerName = invoicePayerName(invoice, payersById);
                  return (
                    <Link
                      key={invoice.id}
                      to={invoiceDetailPath(invoice)}
                      className="history-row"
                      aria-label={`Otevřít fakturu ${invoiceDisplayNumber(invoice)} pro ${studentName}`}
                    >
                      <div className="history-main">
                        <div className="history-number-line">
                          <span className="history-number">{invoiceDisplayNumber(invoice)}</span>
                          <StatusBadge status={invoice.status} />
                          <InvoiceSentBadge sentAt={invoice.sentAt} />
                        </div>
                        <p className="history-dates">
                          Odběratel {payerName}
                          {invoice.issueDate ? ` · vystaveno ${formatDateCs(invoice.issueDate)}` : ''}
                          {invoice.dueDate ? ` · splatnost ${formatDateCs(invoice.dueDate)}` : ''}
                        </p>
                      </div>
                      <span className="history-amount">{total !== null ? formatMoney(total) : '—'}</span>
                      <ChevronRight size={18} className="history-chevron" aria-hidden="true" />
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <div className="detail-aside">
          <StudentAttendanceCard student={student} invoices={invoices} lessons={lessons} />
        </div>
      </div>

      <ConfirmDialog
        open={endOpen}
        title="Ukončit studium?"
        confirmLabel="Ukončit studium"
        busy={busy}
        onCancel={() => {
          if (!busy) setEndOpen(false);
        }}
        onConfirm={handleEnd}
      >
        <p>
          Studentovi <strong>{student.name}</strong> nastavíme stav <strong>Ukončeno</strong>. Zmizí z přehledu
          Výuka a nebude se nabízet u nových faktur.
        </p>
        <p className="muted">
          Jeho lekce, zůstatek hodin i historie faktur zůstanou zachované. Kdykoli ho můžete obnovit mezi aktivní.
        </p>
      </ConfirmDialog>

      <CreatePayerFromStudentDialog
        open={createPayerOpen}
        student={student}
        onClose={() => setCreatePayerOpen(false)}
        onCreated={() => setCreatePayerOpen(false)}
      />
    </div>
  );
}
