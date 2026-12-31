import { useRef, useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import { Modal } from '../../components/Modal';
import { Alert, Field } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { saveStudent } from '../../data/repositories';
import { LIMITS } from '../../domain/constants';
import { errorMessage, ValidationError } from '../../domain/errors';
import type { Student } from '../../domain/types';
import { validateStudent } from '../../domain/validation';

interface QuickAddStudentDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated: (student: Student) => void;
}

/** Modal for adding a student without leaving the invoice editor. */
export function QuickAddStudentDialog({ open, onClose, onCreated }: QuickAddStudentDialogProps) {
  if (!open) return null;
  return <QuickAddInner onClose={onClose} onCreated={onCreated} />;
}

function QuickAddInner({ onClose, onCreated }: Omit<QuickAddStudentDialogProps, 'open'>) {
  const { notify } = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const issues = validateStudent({ name, note });
    if (issues.length > 0) {
      const nextErrors: Record<string, string> = {};
      for (const issue of issues) {
        if (!nextErrors[issue.path]) nextErrors[issue.path] = issue.message;
      }
      setErrors(nextErrors);
      return;
    }
    setSaving(true);
    try {
      const saved = await saveStudent({
        name,
        note,
        email: '',
        birthday: '',
        status: 'regular',
        payer: { kind: 'none' },
      });
      notify(`Student ${saved.name} byl přidán a vybrán do faktury.`);
      onCreated(saved);
    } catch (error) {
      if (error instanceof ValidationError) {
        const nextErrors: Record<string, string> = {};
        for (const issue of error.issues) {
          if (!nextErrors[issue.path]) nextErrors[issue.path] = issue.message;
        }
        setErrors(nextErrors);
      } else {
        notify(errorMessage(error, 'Studenta se nepodařilo uložit.'), 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const errorMessages = Object.values(errors);

  return (
    <Modal
      open
      onClose={() => {
        if (!saving) onClose();
      }}
      title="Nový student"
      size="md"
      dismissible={!saving}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Zrušit
          </button>
          <button type="submit" form="quick-add-student-form" className="btn btn-primary" disabled={saving}>
            <Save size={17} aria-hidden="true" />
            {saving ? 'Ukládám…' : 'Uložit a vybrat'}
          </button>
        </>
      }
    >
      <form id="quick-add-student-form" ref={formRef} onSubmit={handleSubmit} noValidate>
        <p className="modal-lead">
          Zadejte jméno studenta. Výchozího odběratele můžete doplnit později v kartě studenta.
        </p>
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
          <Field label="Jméno studenta" htmlFor="quick-student-name" error={errors.name} required className="span-2">
            <input
              id="quick-student-name"
              className="input"
              type="text"
              autoComplete="off"
              maxLength={LIMITS.maxStudentName}
              value={name}
              aria-invalid={Boolean(errors.name)}
              onChange={(event) => {
                setName(event.target.value);
                setErrors((previous) => {
                  if (!('name' in previous)) return previous;
                  const next = { ...previous };
                  delete next.name;
                  return next;
                });
              }}
              placeholder="Např. Anna Nováková"
            />
          </Field>
          <Field
            label="Interní poznámka"
            htmlFor="quick-student-note"
            error={errors.note}
            hint="Nepovinné. Na fakturu se nevypisuje."
            className="span-2"
          >
            <textarea
              id="quick-student-note"
              className="textarea"
              rows={2}
              maxLength={LIMITS.maxStudentNote}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
