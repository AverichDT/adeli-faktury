import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Archive, ArchiveRestore, GraduationCap, Pencil, Plus, Search, X } from 'lucide-react';
import { useInvoices, useLessons, usePayers, useStudents } from '../../data/hooks';
import { setStudentArchived } from '../../data/repositories';
import { computeStudentAttendance } from '../../domain/attendance';
import { normalizeForSearch } from '../../domain/czech';
import { formatDateCs } from '../../domain/dates';
import { errorMessage } from '../../domain/errors';
import type { Payer, Student } from '../../domain/types';
import { Alert, EmptyState, LoadingBlock } from '../../components/ui';
import { ConfirmDialog } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { HoursText } from '../attendance/attendanceUi';
import { invoiceCountLabel } from '../payers/payerUtils';

type StudentTab = 'active' | 'archived';

export function StudentsPage() {
  const students = useStudents();
  const invoices = useInvoices();
  const lessons = useLessons();
  const payers = usePayers();
  const navigate = useNavigate();
  const { notify } = useToast();

  const [tab, setTab] = useState<StudentTab>('active');
  const [query, setQuery] = useState('');
  const [archiveTarget, setArchiveTarget] = useState<Student | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const payersById = useMemo(() => {
    const map = new Map<string, Payer>();
    for (const payer of payers ?? []) map.set(payer.id, payer);
    return map;
  }, [payers]);

  const invoiceCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const invoice of invoices ?? []) {
      if (!invoice.studentId) continue;
      counts.set(invoice.studentId, (counts.get(invoice.studentId) ?? 0) + 1);
    }
    return counts;
  }, [invoices]);

  const attendanceByStudent = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeStudentAttendance>>();
    for (const student of students ?? []) {
      map.set(student.id, computeStudentAttendance(student.id, invoices ?? [], lessons ?? []));
    }
    return map;
  }, [students, invoices, lessons]);

  if (students === undefined || invoices === undefined || lessons === undefined || payers === undefined) {
    return <LoadingBlock label="Načítám studenty…" />;
  }

  const active = students.filter((student) => student.archivedAt === null);
  const archived = students.filter((student) => student.archivedAt !== null);
  const currentList = tab === 'active' ? active : archived;
  const normalizedQuery = normalizeForSearch(query);
  const filtered = normalizedQuery
    ? currentList.filter((student) => {
        const payer = student.payerId ? payersById.get(student.payerId) : undefined;
        return [student.name, student.note, payer?.name ?? '', payer?.email ?? '']
          .map(normalizeForSearch)
          .some((value) => value.includes(normalizedQuery));
      })
    : currentList;

  const handleArchive = async () => {
    if (!archiveTarget) return;
    setBusyId(archiveTarget.id);
    setActionError(null);
    try {
      await setStudentArchived(archiveTarget.id, true);
      notify(`Student ${archiveTarget.name} byl archivován.`);
      setArchiveTarget(null);
    } catch (error) {
      setActionError(errorMessage(error, 'Studenta se nepodařilo archivovat.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleRestore = async (student: Student) => {
    setBusyId(student.id);
    setActionError(null);
    try {
      await setStudentArchived(student.id, false);
      notify(`Student ${student.name} byl obnoven mezi aktivní.`);
    } catch (error) {
      setActionError(errorMessage(error, 'Studenta se nepodařilo obnovit.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="students-page">
      <div className="page-header">
        <div>
          <p className="eyebrow">Studenti</p>
          <h1 className="page-title">Studenti</h1>
          <p className="page-subtitle">
            Kdo k vám chodí na výuku. U každého studenta vidíte výchozího odběratele, zbývající hodiny a historii
            faktur.
          </p>
        </div>
        <Link to="/studenti/novy" className="btn btn-primary">
          <Plus size={18} aria-hidden="true" />
          Nový student
        </Link>
      </div>

      {actionError ? (
        <Alert tone="danger" title="Akce se nepovedla">
          {actionError}
        </Alert>
      ) : null}

      <div className="toolbar">
        <div className="filter-tabs" role="group" aria-label="Filtr studentů">
          <button
            type="button"
            className={`filter-tab${tab === 'active' ? ' active' : ''}`}
            aria-pressed={tab === 'active'}
            onClick={() => setTab('active')}
          >
            Aktivní
            <span className="filter-count">{active.length}</span>
          </button>
          <button
            type="button"
            className={`filter-tab${tab === 'archived' ? ' active' : ''}`}
            aria-pressed={tab === 'archived'}
            onClick={() => setTab('archived')}
          >
            Archivovaní
            <span className="filter-count">{archived.length}</span>
          </button>
        </div>

        <div className="search-box">
          <Search size={17} aria-hidden="true" />
          <input
            id="students-search"
            className="input"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Hledat podle jména, odběratele, poznámky…"
            aria-label="Hledat studenty"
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

      {students.length === 0 ? (
        <EmptyState
          icon={<GraduationCap size={30} />}
          title="Zatím žádní studenti"
          description="Přidejte prvního studenta – třeba Aničku, která k vám chodí na angličtinu. Pak mu můžete vystavovat faktury a evidovat odučené lekce."
          action={
            <Link to="/studenti/novy" className="btn btn-primary btn-lg">
              <Plus size={18} aria-hidden="true" />
              Přidat studenta
            </Link>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search size={28} />}
          title={normalizedQuery ? 'Nikdo neodpovídá hledání' : tab === 'active' ? 'Žádní aktivní studenti' : 'Žádní archivovaní studenti'}
          description={
            normalizedQuery
              ? 'Zkuste jiné jméno, odběratele nebo poznámku, případně hledání vymažte.'
              : tab === 'active'
                ? 'Všechny studenty najdete v záložce Archivovaní, kde je můžete obnovit.'
                : 'Archivovaní studenti se sem přesunou po archivaci.'
          }
          action={
            normalizedQuery ? (
              <button type="button" className="btn btn-secondary" onClick={() => setQuery('')}>
                Vymazat hledání
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="customer-list" aria-live="polite">
          {filtered.map((student) => {
            const payer = student.payerId ? payersById.get(student.payerId) : undefined;
            const attendance = attendanceByStudent.get(student.id);
            const count = invoiceCounts.get(student.id) ?? 0;
            const busy = busyId === student.id;
            return (
              <article key={student.id} className="customer-row">
                <div className="customer-main">
                  <div className="customer-name-line">
                    <Link to={`/studenti/${student.id}`} className="customer-name-link">
                      {student.name}
                    </Link>
                    {student.archivedAt ? <span className="badge badge-draft">Archivovaný</span> : null}
                  </div>
                  {student.note ? <p className="customer-note">{student.note}</p> : null}
                </div>
                <div className="customer-contact">
                  {payer ? (
                    <>
                      <span>Odběratel: {payer.name}</span>
                      {payer.email ? <span className="muted">{payer.email}</span> : null}
                    </>
                  ) : (
                    <span className="muted">Odběratel zatím neurčen</span>
                  )}
                </div>
                <div className="customer-stats">
                  {attendance ? (
                    <span className="student-list-hours" data-testid={`student-list-remaining-${student.id}`}>
                      Zbývá:{' '}
                      <strong>
                        <HoursText value={attendance.remaining} />
                      </strong>
                    </span>
                  ) : null}
                  <Link to={`/studenti/${student.id}`} className="customer-history-link">
                    {invoiceCountLabel(count)}
                  </Link>
                  {student.archivedAt ? (
                    <span className="muted">Archivován {formatDateCs(student.archivedAt.slice(0, 10))}</span>
                  ) : null}
                </div>
                <div className="customer-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    title="Upravit studenta"
                    aria-label={`Upravit studenta ${student.name}`}
                    onClick={() => navigate(`/studenti/${student.id}/upravit?navrat=/studenti`)}
                  >
                    <Pencil size={17} />
                  </button>
                  {student.archivedAt ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleRestore(student)}
                      disabled={busy}
                    >
                      <ArchiveRestore size={15} aria-hidden="true" />
                      {busy ? 'Obnovuji…' : 'Obnovit'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setArchiveTarget(student)}
                      disabled={busy}
                    >
                      <Archive size={15} aria-hidden="true" />
                      Archivovat
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={archiveTarget !== null}
        title="Archivovat studenta?"
        confirmLabel="Archivovat"
        busy={busyId !== null}
        onCancel={() => {
          if (busyId === null) setArchiveTarget(null);
        }}
        onConfirm={handleArchive}
      >
        {archiveTarget ? (
          <>
            <p>
              Studenta <strong>{archiveTarget.name}</strong> přesuneme mezi archivované. Zmizí z přehledu Výuka a
              nebude se nabízet u nových faktur.
            </p>
            <p className="muted">
              Jeho lekce, zůstatek hodin i historie faktur zůstanou zachované. Kdykoli ho můžete v záložce
              Archivovaní obnovit.
            </p>
          </>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
