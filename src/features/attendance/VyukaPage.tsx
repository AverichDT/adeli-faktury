import { useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { GraduationCap, Info, Plus, UserRoundPlus } from 'lucide-react';
import { useInvoices, useLessons, usePayers, useStudents, useSupplierSettings } from '../../data/hooks';
import { addLesson } from '../../data/repositories';
import {
  computeAttendanceTotals,
  computeStudentAttendance,
  formatHours,
} from '../../domain/attendance';
import { balanceTone } from '../../domain/attendance';
import { formatDateCs } from '../../domain/dates';
import { errorMessage } from '../../domain/errors';
import { isSupplierConfigured } from '../../domain/invoice';
import { isStudentActive } from '../../domain/students';
import type { Invoice, Lesson, Payer, Student } from '../../domain/types';
import { EmptyState, LoadingBlock } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { HoursText } from './attendanceUi';

export function VyukaPage() {
  const settingsState = useSupplierSettings();
  const students = useStudents();
  const invoices = useInvoices();
  const lessons = useLessons();
  const payers = usePayers();

  if (
    settingsState === undefined ||
    students === undefined ||
    invoices === undefined ||
    lessons === undefined ||
    payers === undefined
  ) {
    return <LoadingBlock label="Načítám výuku…" />;
  }

  // First run (or cleared browser data): guide the user through the supplier setup.
  if (!isSupplierConfigured(settingsState.settings)) {
    return <Navigate to="/nastaveni?prvni=1" replace />;
  }

  return <VyukaOverview students={students} invoices={invoices} lessons={lessons} payers={payers} />;
}

interface VyukaOverviewProps {
  students: readonly Student[];
  invoices: readonly Invoice[];
  lessons: readonly Lesson[];
  payers: readonly Payer[];
}

function VyukaOverview({ students, invoices, lessons, payers }: VyukaOverviewProps) {
  const { notify } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeStudents = useMemo(
    () => students.filter((student) => isStudentActive(student)),
    [students],
  );
  const payersById = useMemo(() => {
    const map = new Map<string, Payer>();
    for (const payer of payers) map.set(payer.id, payer);
    return map;
  }, [payers]);
  const attendanceByStudent = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeStudentAttendance>>();
    for (const student of activeStudents) {
      map.set(student.id, computeStudentAttendance(student.id, invoices, lessons));
    }
    return map;
  }, [activeStudents, invoices, lessons]);
  const totals = useMemo(
    () => computeAttendanceTotals(activeStudents.map((student) => student.id), invoices, lessons),
    [activeStudents, invoices, lessons],
  );
  const totalTone = balanceTone(totals.remaining);

  const handleQuickLesson = async (student: Student) => {
    if (busyId) return;
    setBusyId(student.id);
    try {
      await addLesson(student.id, '1');
      notify(`Studentovi ${student.name} byla přidána lekce 1 h.`);
    } catch (error) {
      notify(errorMessage(error, 'Lekci se nepodařilo přidat.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="attendance-page">
      <div className="page-header">
        <div>
          <p className="eyebrow">Výuka</p>
          <h1 className="page-title">Výuka a zbývající hodiny</h1>
          <p className="page-subtitle">
            Kolik hodin má každý student zaplaceno z vystavených a zaplacených faktur a kolik ještě zbývá odučit.
            Odučené lekce se odečítají, stornované faktury ani koncepty se do zůstatku nepočítají.
          </p>
        </div>
        <div className="actions-row">
          <Link to="/studenti/novy" className="btn btn-primary">
            <UserRoundPlus size={18} aria-hidden="true" />
            Přidat studenta
          </Link>
        </div>
      </div>

      <div className="attendance-summary" aria-label="Souhrn za aktivní studenty">
        <div className="card attendance-summary-card attendance-summary-remaining">
          <span className="attendance-summary-label">Zbývá odučit celkem</span>
          <strong className="attendance-summary-value">
            <HoursText value={totals.remaining} testId="attendance-total-remaining" />
          </strong>
          <span className="attendance-summary-hint">
            {totalTone === 'negative'
              ? 'V součtu je odučeno více hodin, než bylo nafakturováno.'
              : 'Hodiny pokryté vystavenými fakturami aktivních studentů.'}
          </span>
        </div>
        <div className="card attendance-summary-card">
          <span className="attendance-summary-label">Nafakturováno celkem</span>
          <strong className="attendance-summary-value hours-positive" data-testid="attendance-total-invoiced">
            {formatHours(totals.invoiced)}
          </strong>
          <span className="attendance-summary-hint">Součet množství na vystavených fakturách.</span>
        </div>
        <div className="card attendance-summary-card">
          <span className="attendance-summary-label">Odučeno celkem</span>
          <strong
            className={`attendance-summary-value hours-${totals.taught.isZero() ? 'zero' : 'positive'}`}
            data-testid="attendance-total-taught"
          >
            {formatHours(totals.taught)}
          </strong>
          <span className="attendance-summary-hint">Součet všech zapsaných lekcí aktivních studentů.</span>
        </div>
      </div>

      {activeStudents.length === 0 ? (
        <EmptyState
          icon={<GraduationCap size={30} />}
          title="Zatím žádní aktivní studenti"
          description="Přidejte studenta, vystavte mu fakturu za výuku a tady uvidíte, kolik hodin ještě zbývá odučit. Ukončení studenti se v tomto přehledu nezobrazují."
          action={
            <Link to="/studenti/novy" className="btn btn-primary btn-lg">
              <Plus size={18} aria-hidden="true" />
              Přidat studenta
            </Link>
          }
        />
      ) : (
        <section className="card attendance-table-card" aria-labelledby="attendance-overview-heading">
          <div className="card-head-row">
            <div>
              <h2 className="card-title" id="attendance-overview-heading">
                Aktivní studenti
              </h2>
              <p className="card-subtitle">
                Záporný zůstatek znamená přečerpáno – hodin je odučeno víc, než bylo nafakturováno. Rychlé tlačítko
                „+1 h“ zapíše lekci v délce 1 hodiny s aktuálním časem.
              </p>
            </div>
          </div>

          <div className="table-scroll">
            <table className="attendance-table">
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col" className="align-right">
                    Zbývá
                  </th>
                  <th scope="col" className="align-right">
                    Nafakturováno
                  </th>
                  <th scope="col" className="align-right">
                    Odučeno
                  </th>
                  <th scope="col">Poslední lekce</th>
                  <th scope="col">
                    <span className="sr-only">Rychlé přidání lekce</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {activeStudents.map((student) => {
                  const attendance = attendanceByStudent.get(student.id);
                  if (!attendance) return null;
                  const payer = student.payerId ? payersById.get(student.payerId) : undefined;
                  const busy = busyId === student.id;
                  return (
                    <tr key={student.id} data-testid={`attendance-row-${student.id}`}>
                      <td>
                        <div className="attendance-student">
                          <Link to={`/studenti/${student.id}`} className="attendance-student-name">
                            {student.name}
                          </Link>
                          <span className="attendance-sub">
                            {payer ? `Odběratel: ${payer.name}` : 'Odběratel zatím neurčen'}
                          </span>
                        </div>
                      </td>
                      <td className="align-right">
                        <strong className="attendance-remaining">
                          <HoursText value={attendance.remaining} testId={`attendance-remaining-${student.id}`} />
                        </strong>
                      </td>
                      <td className="align-right attendance-number">{formatHours(attendance.invoiced)}</td>
                      <td className="align-right attendance-number">{formatHours(attendance.taught)}</td>
                      <td className="attendance-last-lesson">
                        {attendance.lastLessonAt
                          ? formatDateCs(attendance.lastLessonAt.slice(0, 10))
                          : '—'}
                      </td>
                      <td className="align-right">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm attendance-quick-btn"
                          data-testid="attendance-quick-btn"
                          title={`Přidat lekci 1 h – ${student.name}`}
                          onClick={() => handleQuickLesson(student)}
                          disabled={busy}
                        >
                          {busy ? 'Přidávám…' : '+1 h'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="attendance-footnote">
            <Info size={14} aria-hidden="true" />
            <span>
              Podrobný rozpis lekcí a ruční přidání jiné délky najdete v kartě studenta. Odebrat omylem zapsanou
              lekci můžete také tam.
            </span>
          </p>
        </section>
      )}
    </div>
  );
}
