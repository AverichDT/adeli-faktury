import { useRef, useState, type FormEvent } from 'react';
import { Save, UserRoundCheck } from 'lucide-react';
import { Modal } from '../../components/Modal';
import { Alert } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { savePayer, type PayerFormValues } from '../../data/repositories';
import { errorMessage, ValidationError } from '../../domain/errors';
import type { Payer, Student } from '../../domain/types';
import { validatePayer } from '../../domain/validation';
import { PayerFormFields, emptyPayerFormValues } from '../payers/PayerFormFields';

interface QuickAddPayerDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated: (payer: Payer) => void;
  /** When a student is selected, offers „Student hradí sám – převzít jméno“. */
  selectedStudent: Student | null;
}

/** Modal for adding a payer without leaving the invoice editor. */
export function QuickAddPayerDialog({ open, onClose, onCreated, selectedStudent }: QuickAddPayerDialogProps) {
  if (!open) return null;
  return <QuickAddInner onClose={onClose} onCreated={onCreated} selectedStudent={selectedStudent} />;
}

function QuickAddInner({ onClose, onCreated, selectedStudent }: Omit<QuickAddPayerDialogProps, 'open'>) {
  const { notify } = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<PayerFormValues>(() => emptyPayerFormValues());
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

  const handleTakeStudentName = () => {
    if (!selectedStudent) return;
    handleChange('name', selectedStudent.name);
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
      const saved = await savePayer(values);
      notify(`Odběratel ${saved.name} byl přidán a vybrán do faktury.`);
      onCreated(saved);
    } catch (error) {
      if (error instanceof ValidationError) {
        const nextErrors: Record<string, string> = {};
        for (const issue of error.issues) {
          if (!nextErrors[issue.path]) nextErrors[issue.path] = issue.message;
        }
        setErrors(nextErrors);
      } else {
        notify(errorMessage(error, 'Odběratele se nepodařilo uložit.'), 'error');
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
      title="Nový odběratel"
      size="lg"
      dismissible={!saving}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Zrušit
          </button>
          <button type="submit" form="quick-add-payer-form" className="btn btn-primary" disabled={saving}>
            <Save size={17} aria-hidden="true" />
            {saving ? 'Ukládám…' : 'Uložit a vybrat'}
          </button>
        </>
      }
    >
      <form id="quick-add-payer-form" ref={formRef} onSubmit={handleSubmit} noValidate>
        <p className="modal-lead">
          Vyplňte fakturační údaje odběratele – toho, kdo fakturu hradí. Po uložení se rovnou vybere do této
          faktury a zůstane uložený pro příště.
        </p>
        {selectedStudent ? (
          <div className="quick-payer-self">
            <p>
              Vybraný student: <strong>{selectedStudent.name}</strong>
            </p>
            <button
              type="button"
              id="quick-payer-self"
              className="btn btn-secondary btn-sm"
              onClick={handleTakeStudentName}
            >
              <UserRoundCheck size={15} aria-hidden="true" />
              Student hradí sám – převzít jméno
            </button>
          </div>
        ) : null}
        {errorMessages.length > 0 ? (
          <Alert tone="danger" title="Zkontrolujte zadané údaje">
            <ul className="error-list">
              {errorMessages.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </Alert>
        ) : null}
        <PayerFormFields values={values} errors={errors} onChange={handleChange} idPrefix="quick-payer" />
      </form>
    </Modal>
  );
}
