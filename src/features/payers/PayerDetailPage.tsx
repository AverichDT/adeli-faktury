import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ChevronRight,
  FilePlus2,
  FileText,
  Mail,
  Pencil,
  Phone,
  Plus,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { useInvoices, usePayer, useStudents } from '../../data/hooks';
import { setPayerArchived } from '../../data/repositories';
import { formatDateCs, formatDateTimeCs } from '../../domain/dates';
import { errorMessage } from '../../domain/errors';
import { formatMoney, formatPriceCs } from '../../domain/money';
import { STUDENT_STATUS_LABELS } from '../../domain/students';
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
import { addressLine } from './payerUtils';

export function PayerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const payer = usePayer(id);
  const invoices = useInvoices();
  const students = useStudents();
  const { notify } = useToast();
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const history = useMemo(
    () => (invoices ?? []).filter((invoice) => invoice.payerId === id),
    [invoices, id],
  );
  const billedStudents = useMemo(
    () => (students ?? []).filter((student) => student.payerId === id),
    [students, id],
  );
  const payersById = useMemo(() => {
    const map = new Map<string, NonNullable<typeof payer>>();
    if (payer) map.set(payer.id, payer);
    return map;
  }, [payer]);
  const studentsById = useMemo(() => {
    const map = new Map<string, NonNullable<typeof students>[number]>();
    for (const student of students ?? []) map.set(student.id, student);
    return map;
  }, [students]);

  if (payer === undefined || invoices === undefined || students === undefined) {
    return <LoadingBlock label="Načítám odběratele…" />;
  }
  if (payer === null) {
    return (
      <EmptyState
        icon={<UserRound size={28} />}
        title="Odběratel nebyl nalezen"
        description="Možná byl mezitím odebrán nebo je odkaz nesprávný."
        action={
          <Link className="btn btn-primary" to="/odberatele">
            Zpět na odběratele
          </Link>
        }
      />
    );
  }

  const isArchived = payer.archivedAt !== null;
  const detailPath = `/odberatele/${payer.id}`;

  const handleArchive = async () => {
    setBusy(true);
    setActionError(null);
    try {
      await setPayerArchived(payer.id, true);
      setArchiveOpen(false);
      notify(`Odběratel ${payer.name} byl archivován.`);
    } catch (error) {
      setActionError(errorMessage(error, 'Odběratele se nepodařilo archivovat.'));
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async () => {
    setBusy(true);
    setActionError(null);
    try {
      await setPayerArchived(payer.id, false);
      notify(`Odběratel ${payer.name} byl obnoven mezi aktivní.`);
    } catch (error) {
      setActionError(errorMessage(error, 'Odběratele se nepodařilo obnovit.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="customer-detail-page">
      <Link to="/odberatele" className="back-link">
        <ArrowLeft size={17} aria-hidden="true" />
        Zpět na odběratele
      </Link>

      <div className="page-header">
        <div>
          <p className="eyebrow">Odběratel</p>
          <div className="title-line">
            <h1 className="page-title">{payer.name}</h1>
            {isArchived ? <span className="badge badge-draft">Archivovaný</span> : null}
          </div>
          <p className="page-subtitle">{addressLine(payer)}</p>
        </div>
        <div className="actions-row">
          {isArchived ? (
            <button type="button" className="btn btn-primary" onClick={handleRestore} disabled={busy}>
              <ArchiveRestore size={17} aria-hidden="true" />
              {busy ? 'Obnovuji…' : 'Obnovit odběratele'}
            </button>
          ) : (
            <Link to={`/faktury/nova?odberatel=${payer.id}`} className="btn btn-primary">
              <FilePlus2 size={17} aria-hidden="true" />
              Nová faktura
            </Link>
          )}
          <Link
            to={`${detailPath}/upravit?navrat=${encodeURIComponent(detailPath)}`}
            className="btn btn-secondary"
          >
            <Pencil size={16} aria-hidden="true" />
            Upravit
          </Link>
          {isArchived ? null : (
            <button type="button" className="btn btn-secondary" onClick={() => setArchiveOpen(true)} disabled={busy}>
              <Archive size={16} aria-hidden="true" />
              Archivovat
            </button>
          )}
        </div>
      </div>

      {actionError ? (
        <Alert tone="danger" title="Akce se nepovedla">
          {actionError}
        </Alert>
      ) : null}

      {isArchived ? (
        <Alert tone="info" title="Odběratel je archivovaný">
          Archivovaný odběratel se nenabízí u nových faktur ani u nových studentů. Jeho údaje a fakturační historie
          zůstávají zachované. Pro vystavení další faktury ho nejprve obnovte.
        </Alert>
      ) : null}

      <div className="customer-detail-layout">
        <section className="card" aria-labelledby="payer-info-heading">
          <h2 className="card-title" id="payer-info-heading">
            Fakturační údaje
          </h2>
          <dl className="kv">
            <dt>Jméno / název</dt>
            <dd>{payer.name}</dd>
            <dt>Adresa</dt>
            <dd>
              {payer.street}
              <br />
              {payer.postalCode} {payer.city}
            </dd>
            {payer.ico ? (
              <>
                <dt>IČO</dt>
                <dd>{payer.ico}</dd>
              </>
            ) : null}
            {payer.dic ? (
              <>
                <dt>DIČ</dt>
                <dd>{payer.dic}</dd>
              </>
            ) : null}
            <dt>E-mail</dt>
            <dd>
              {payer.email ? (
                <a href={`mailto:${payer.email}`} className="inline-link">
                  <Mail size={14} aria-hidden="true" />
                  {payer.email}
                </a>
              ) : (
                <span className="muted">Neuveden</span>
              )}
            </dd>
            <dt>Telefon</dt>
            <dd>
              {payer.phone ? (
                <span className="inline-with-icon">
                  <Phone size={14} aria-hidden="true" />
                  {payer.phone}
                </span>
              ) : (
                <span className="muted">Neuveden</span>
              )}
            </dd>
            <dt>Výchozí řádek faktury</dt>
            <dd>
              {payer.defaultLineDescription || payer.defaultLineUnitPrice ? (
                <>
                  {payer.defaultLineDescription || <span className="muted">Bez výchozího popisu</span>}
                  {payer.defaultLineUnitPrice ? (
                    <>
                      {' · '}
                      <strong>{formatPriceCs(payer.defaultLineUnitPrice)} Kč</strong> za jednotku
                    </>
                  ) : null}
                </>
              ) : (
                <span className="muted">Nenastaveno</span>
              )}
            </dd>
          </dl>

          {payer.note ? (
            <div className="note-box">
              <p className="note-box-label">Interní poznámka</p>
              <p className="note-box-text">{payer.note}</p>
              <p className="field-hint">Na fakturu se nevypisuje.</p>
            </div>
          ) : null}

          <p className="meta-text">
            Přidán {formatDateTimeCs(payer.createdAt)} · upraven {formatDateTimeCs(payer.updatedAt)}
          </p>
        </section>

        <div className="detail-aside">
          <section className="card" aria-labelledby="payer-students-heading">
            <div className="card-head-row">
              <div>
                <h2 className="card-title" id="payer-students-heading">
                  Studenti, které hradí
                </h2>
                <p className="card-subtitle">
                  Studenti s tímto odběratelem jako výchozím. U konkrétní faktury lze odběratele kdykoli změnit.
                </p>
              </div>
            </div>

            {billedStudents.length === 0 ? (
              <div className="empty-inline">
                <div className="empty-icon small" aria-hidden="true">
                  <UsersRound size={22} />
                </div>
                <p className="empty-inline-title">Zatím žádní studenti</p>
                <p className="empty-inline-text">
                  Žádný student nemá tohoto odběratele nastaveného jako výchozího. Můžete ho vybrat v kartě
                  studenta, nebo rovnou vystavit fakturu tlačítkem „Nová faktura“.
                </p>
              </div>
            ) : (
              <div className="history-list">
                {billedStudents.map((student) => (
                  <Link
                    key={student.id}
                    to={`/studenti/${student.id}`}
                    className="history-row"
                    aria-label={`Otevřít studenta ${student.name}`}
                  >
                    <div className="history-main">
                      <div className="history-number-line">
                        <span className="history-number">{student.name}</span>
                        <span className={`badge badge-student-${student.status}`}>
                          {STUDENT_STATUS_LABELS[student.status]}
                        </span>
                      </div>
                      {student.note ? <p className="history-dates">{student.note}</p> : null}
                    </div>
                    <ChevronRight size={18} className="history-chevron" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="card" aria-labelledby="payer-history-heading">
            <div className="card-head-row">
              <div>
                <h2 className="card-title" id="payer-history-heading">
                  Historie faktur
                </h2>
                <p className="card-subtitle">Všechny faktury tohoto odběratele od nejnovější.</p>
              </div>
              {!isArchived && history.length > 0 ? (
                <Link to={`/faktury/nova?odberatel=${payer.id}`} className="btn btn-secondary btn-sm">
                  <Plus size={15} aria-hidden="true" />
                  Nová faktura
                </Link>
              ) : null}
            </div>

            {history.length === 0 ? (
              <div className="empty-inline">
                <div className="empty-icon small" aria-hidden="true">
                  <FileText size={22} />
                </div>
                <p className="empty-inline-title">Zatím žádné faktury</p>
                <p className="empty-inline-text">
                  {isArchived
                    ? 'Tomuto odběrateli zatím nebyla vystavena žádná faktura.'
                    : 'Jakmile tomuto odběrateli vystavíte první fakturu, objeví se tady i s částkou a stavem.'}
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
                      aria-label={`Otevřít fakturu ${invoiceDisplayNumber(invoice)} pro ${payerName}`}
                    >
                      <div className="history-main">
                        <div className="history-number-line">
                          <span className="history-number">{invoiceDisplayNumber(invoice)}</span>
                          <StatusBadge status={invoice.status} />
                          <InvoiceSentBadge sentAt={invoice.sentAt} />
                        </div>
                        <p className="history-dates">
                          Student {studentName}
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
      </div>

      <ConfirmDialog
        open={archiveOpen}
        title="Archivovat odběratele?"
        confirmLabel="Archivovat"
        busy={busy}
        onCancel={() => {
          if (!busy) setArchiveOpen(false);
        }}
        onConfirm={handleArchive}
      >
        <p>
          Odběratele <strong>{payer.name}</strong> přesuneme mezi archivované. Přestane se nabízet u nových faktur
          a u nových studentů.
        </p>
        <p className="muted">
          Všechny jeho údaje i vystavené faktury zůstanou zachované. Kdykoli ho můžete obnovit.
        </p>
      </ConfirmDialog>
    </div>
  );
}
