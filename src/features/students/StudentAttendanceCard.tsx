import { useMemo, useState, type FormEvent } from 'react';
import Decimal from 'decimal.js';
import { CalendarCheck, Minus, Plus } from 'lucide-react';
import { addLesson, removeLesson } from '../../data/repositories';
import {
  DEFAULT_LESSON_HOURS,
  computeStudentAttendance,
  formatHours,
  validateLessonHours,
  validateLessonNote,
} from '../../domain/attendance';
import { LIMITS } from '../../domain/constants';
import { pluralCs } from '../../domain/czech';
import { formatDateTimeCs } from '../../domain/dates';
import { errorMessage, ValidationError } from '../../domain/errors';
import { parseDecimal } from '../../domain/money';
import type { Invoice, Lesson, Student } from '../../domain/types';
import { ConfirmDialog } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { HoursText } from '../attendance/attendanceUi';

interface StudentAttendanceCardProps {
  student: Student;
  invoices: readonly Invoice[];
  /** Lessons of this student, newest first. */
  lessons: readonly Lesson[];
}

export function StudentAttendanceCard({ student, invoices, lessons }: StudentAttendanceCardProps) {
  const { notify } = useToast();
  const isEnded = student.status === 'ended';
  const attendance = useMemo(
    () => computeStudentAttendance(student.id, invoices, lessons),
    [student.id, invoices, lessons],
  );

  const [lessonHours, setLessonHours] = useState(DEFAULT_LESSON_HOURS);
  const [lessonNote, setLessonNote] = useState('');
  const [lessonError, setLessonError] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<Lesson | null>(null);
  const [removing, setRemoving] = useState(false);

  const handleLessonHoursChange = (value: string) => {
    setLessonHours(value);
    if (lessonError) setLessonError(null);
  };

  const stepLessonHours = (delta: number) => {
    const base = parseDecimal(lessonHours) ?? new Decimal(0);
    let next = base.plus(delta);
    if (next.lessThan(0.5)) next = new Decimal(0.5);
    if (next.greaterThan(LIMITS.maxLessonHours)) next = new Decimal(LIMITS.maxLessonHours);
    setLessonHours(next.toString().replace('.', ','));
    setLessonError(null);
  };

  const handleAddLesson = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (adding) return;
    const hoursValidation = validateLessonHours(lessonHours);
    const noteValidation = validateLessonNote(lessonNote);
    setLessonError(hoursValidation);
    setNoteError(noteValidation);
    if (hoursValidation || noteValidation) return;
    setAdding(true);
    try {
      const lesson = await addLesson(student.id, lessonHours, { note: lessonNote });
      setLessonHours(DEFAULT_LESSON_HOURS);
      setLessonNote('');
      setLessonError(null);
      setNoteError(null);
      notify(`Lekce (${formatHours(lesson.hours)}) byla přidána.`);
    } catch (error) {
      if (error instanceof ValidationError) {
        const noteIssue = error.issues.find((issue) => issue.path === 'note');
        if (noteIssue) {
          setNoteError(noteIssue.message);
        } else {
          setLessonError(error.issues[0]?.message ?? errorMessage(error));
        }
      } else {
        const message = errorMessage(error, 'Lekci se nepodařilo přidat.');
        setLessonError(message);
        notify(message, 'error');
      }
    } finally {
      setAdding(false);
    }
  };

  const handleRemoveLesson = async () => {
    if (!removeTarget || removing) return;
    setRemoving(true);
    try {
      await removeLesson(removeTarget.id);
      setRemoveTarget(null);
      notify('Lekce byla odebrána.');
    } catch (error) {
      setRemoveTarget(null);
      notify(errorMessage(error, 'Lekci se nepodařilo odebrat.'), 'error');
    } finally {
      setRemoving(false);
    }
  };

  const taughtTone = attendance.taught.isZero() ? 'zero' : 'positive';

  return (
    <>
      <section className="card attendance-card" aria-labelledby="attendance-heading">
        <div className="card-head-row">
          <div>
            <h2 className="card-title" id="attendance-heading">
              Výuka a zbývající hodiny
            </h2>
            <p className="card-subtitle">
              Zbývající hodiny = hodiny na vystavených fakturách studenta mínus odučené lekce. Koncepty a
              stornované faktury se nepočítají.
            </p>
          </div>
        </div>

        <div className="attendance-stats">
          <div className="attendance-stat attendance-stat-remaining">
            <span className="attendance-stat-label">Zbývá odučit</span>
            <strong className="attendance-stat-value hours-value-wrap">
              <HoursText value={attendance.remaining} testId="student-remaining" />
            </strong>
            <span className="attendance-stat-hint">
              {attendance.remaining.isNegative()
                ? 'Odučeno je více hodin, než bylo nafakturováno.'
                : attendance.remaining.isZero()
                  ? 'Všechny nafakturované hodiny jsou odučené.'
                  : 'Hodiny zaplacené na vystavených fakturách.'}
            </span>
          </div>
          <div className="attendance-stat">
            <span className="attendance-stat-label">Nafakturováno</span>
            <strong className="attendance-stat-value hours-positive" data-testid="student-invoiced">
              {formatHours(attendance.invoiced)}
            </strong>
            <span className="attendance-stat-hint">Součet množství na vystavených fakturách.</span>
          </div>
          <div className="attendance-stat">
            <span className="attendance-stat-label">Odučeno</span>
            <strong className={`attendance-stat-value hours-${taughtTone}`} data-testid="student-taught">
              {formatHours(attendance.taught)}
            </strong>
            <span className="attendance-stat-hint">
              {attendance.lessonCount}{' '}
              {pluralCs(attendance.lessonCount, ['lekce', 'lekce', 'lekcí'])} v evidenci.
            </span>
          </div>
        </div>

        {isEnded ? (
          <p className="attendance-archived-note">
            Student je ukončený – přidávat nové lekce nelze. Stávající lekce můžete dál odebírat, například při
            opravě omylu.
          </p>
        ) : (
          <form className="lesson-form" onSubmit={handleAddLesson} noValidate>
            <label className="field-label" htmlFor="lesson-hours">
              Přidat lekci (hodiny)
            </label>
            <div className="lesson-stepper">
              <button
                type="button"
                className="icon-btn stepper-btn"
                aria-label="Snížit o 0,5 hodiny"
                title="Snížit o 0,5 hodiny"
                onClick={() => stepLessonHours(-0.5)}
                disabled={adding}
              >
                <Minus size={17} aria-hidden="true" />
              </button>
              <input
                id="lesson-hours"
                className={`input lesson-hours-input${lessonError ? ' input-invalid' : ''}`}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                maxLength={8}
                value={lessonHours}
                aria-invalid={Boolean(lessonError)}
                aria-describedby={lessonError ? 'lesson-hours-error' : undefined}
                onChange={(event) => handleLessonHoursChange(event.target.value)}
              />
              <button
                type="button"
                className="icon-btn stepper-btn"
                aria-label="Zvýšit o 0,5 hodiny"
                title="Zvýšit o 0,5 hodiny"
                onClick={() => stepLessonHours(0.5)}
                disabled={adding}
              >
                <Plus size={17} aria-hidden="true" />
              </button>
              <button type="submit" className="btn btn-primary lesson-add-btn" disabled={adding}>
                <CalendarCheck size={16} aria-hidden="true" />
                {adding ? 'Přidávám…' : 'Přidat lekci'}
              </button>
            </div>
            {lessonError ? (
              <p className="field-error" id="lesson-hours-error" role="alert">
                {lessonError}
              </p>
            ) : null}
            <div className="lesson-note-field">
              <label className="field-label" htmlFor="lesson-note">
                Poznámka k lekci (nepovinná)
              </label>
              <input
                id="lesson-note"
                className={`input${noteError ? ' input-invalid' : ''}`}
                type="text"
                autoComplete="off"
                maxLength={LIMITS.maxLessonNote}
                placeholder="Např. co se probíralo, co studentovi nejde…"
                value={lessonNote}
                aria-invalid={Boolean(noteError)}
                aria-describedby={noteError ? 'lesson-note-error' : 'lesson-note-hint'}
                onChange={(event) => {
                  setLessonNote(event.target.value);
                  if (noteError) setNoteError(null);
                }}
              />
              {noteError ? (
                <p className="field-error" id="lesson-note-error" role="alert">
                  {noteError}
                </p>
              ) : (
                <p className="field-hint" id="lesson-note-hint">
                  Krátká poznámka se zobrazí v seznamu lekcí. Rychlé „+1 h“ v přehledu Výuka poznámku
                  nepřidává.
                </p>
              )}
            </div>
            <p className="field-hint">
              Výchozí hodnota je 1 hodina, krok 0,5 hodiny, maximum {LIMITS.maxLessonHours} hodiny na jednu
              lekci. Čas lekce se zaznamená jako aktuální okamžik.
            </p>
          </form>
        )}

        <div className="lesson-list-block">
          <h3 className="lesson-list-title">Odučené lekce</h3>
          {lessons.length === 0 ? (
            <p className="field-hint">
              Zatím žádné lekce. Jakmile přidáte první odučenou lekci, objeví se tady a sníží zbývající počet
              hodin.
            </p>
          ) : (
            <ul className="lesson-list" data-testid="lesson-list">
              {lessons.map((lesson) => (
                <li key={lesson.id} className="lesson-row" data-testid="lesson-row">
                  <div className="lesson-main">
                    <div className="lesson-summary">
                      <span className="lesson-date">{formatDateTimeCs(lesson.taughtAt)}</span>
                      <span className="lesson-hours">{formatHours(lesson.hours)}</span>
                    </div>
                    {lesson.note ? <p className="lesson-note">{lesson.note}</p> : null}
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm btn-danger-text"
                    onClick={() => setRemoveTarget(lesson)}
                  >
                    Odebrat
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <ConfirmDialog
        open={removeTarget !== null}
        title="Odebrat lekci?"
        confirmLabel="Odebrat lekci"
        tone="danger"
        busy={removing}
        onCancel={() => {
          if (!removing) setRemoveTarget(null);
        }}
        onConfirm={handleRemoveLesson}
      >
        {removeTarget ? (
          <>
            <p>
              Lekce z <strong>{formatDateTimeCs(removeTarget.taughtAt)}</strong> (
              {formatHours(removeTarget.hours)}) bude odebrána a hodiny se vrátí do zbytku studenta.
            </p>
            <p className="muted">
              Použijte při opravě omylu. Odebranou lekci už nelze vrátit zpět.
            </p>
          </>
        ) : null}
      </ConfirmDialog>
    </>
  );
}
