import { useRef, useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import { Modal } from '../../components/Modal';
import { Alert } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { createPayerFromStudent, type PayerFormValues } from '../../data/repositories';
import { errorMessage, ValidationError } from '../../domain/errors';
import type { Payer, Student } from '../../domain/types';
import { validatePayer } from '../../domain/validation';
import { PayerFormFields, emptyPayerFormValues } from '../payers/PayerFormFields';

interface CreatePayerFromStudentDialogProps {
  open: boolean;
  student: Student;
  onClose: () => void;
  onCreated: (payer: Payer) => void;
}

/**
 * Creates a payer from the student's name (billing details are filled in) and
 * links it as the student's default payer. Used when the student has no payer.
 */
export function CreatePayerFromStudentDialog({
  open,
  student,
  onClose,
  onCreated,
}: CreatePayerFromStudentDialogProps) {
  if (!open) return null;
  return <CreatePayerInner student={student} onClose={onClose} onCreated={onCreated} />;
}

function CreatePayerInner({
  student,
  onClose,
  onCreated,
}: Omit<CreatePayerFromStudentDialogProps, 'open'>) {
  const { notify } = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<PayerFormValues>(() => ({
    ...emptyPayerFormValues(),
    name: student.name,
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const handleChange = <K extends keyof PayerFormValues>(field: K, value: PayerFormValues[K]) => {
    setValues((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => {
      if (!(field in previous)) return previous;
      const next = { ...previous };
      delete next[field as string];
      return next;
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const issues = validatePayer(values);
    if (issues.length > 0) {
      const nextErrors: Record<string, string> = {};
      for (const issue of issues) {
        if (!nextErrors[issue.path]) nextErrors[issue.path] = issue.message;
      }
      setErrors(nextErrors);
      window.requestAnimationFrame(() => {
        formRef.current?.querySelector<HTMLElement>('.field-error')?.scrollIntoView({ block: 'center' });
      });
      return;
    }
    setSaving(true);
    try {
      const payer = await createPayerFromStudent(student.id, values);
      notify(`Odběratel ${payer.name} byl vytvořen a nastaven jako výchozí.`);
      onCreated(payer);
    } catch (error) {
      if (error instanceof ValidationError) {
        const nextErrors: Record<string, string> = {};
        for (const issue of error.issues) {
          if (!nextErrors[issue.path]) nextErrors[issue.path] = issue.message;
        }
        setErrors(nextErrors);
      } else {
        notify(errorMessage(error, 'Odběratele se nepodařilo vytvořit.'), 'error');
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
      title="Vytvořit odběratele ze studenta"
      size="lg"
      dismissible={!saving}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Zrušit
          </button>
          <button type="submit" form="create-payer-from-student-form" className="btn btn-primary" disabled={saving}>
            <Save size={17} aria-hidden="true" />
            {saving ? 'Ukládám…' : 'Vytvořit a nastavit'}
          </button>
        </>
      }
    >
      <form id="create-payer-from-student-form" ref={formRef} onSubmit={handleSubmit} noValidate>
        <p className="modal-lead">
          Doplňte fakturační údaje odběratele pro studenta <strong>{student.name}</strong>. Po uložení se stane
          výchozím odběratelem studenta – faktury pak půjdou vystavovat na jedno kliknutí.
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
        <PayerFormFields
          values={values}
          errors={errors}
          onChange={handleChange}
          idPrefix="create-payer"
          hideNote
          hideInvoiceDefaults
        />
      </form>
    </Modal>
  );
}
