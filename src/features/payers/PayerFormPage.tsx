import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Save, UserRound } from 'lucide-react';
import { usePayer } from '../../data/hooks';
import { savePayer, type PayerFormValues } from '../../data/repositories';
import { errorMessage, ValidationError } from '../../domain/errors';
import type { Payer } from '../../domain/types';
import { validatePayer } from '../../domain/validation';
import { Alert, EmptyState, LoadingBlock } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { useSafeReturnPath } from '../../lib/navigation';
import { PayerFormFields, emptyPayerFormValues, payerToFormValues } from './PayerFormFields';

export function PayerFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const payer = usePayer(id);

  if (isEdit) {
    if (payer === undefined) return <LoadingBlock label="Načítám odběratele…" />;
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
    return <PayerForm key={payer.id} payer={payer} />;
  }
  return <PayerForm payer={null} />;
}

function PayerForm({ payer }: { payer: Payer | null }) {
  const navigate = useNavigate();
  const { notify } = useToast();
  const safeReturn = useSafeReturnPath();
  const formRef = useRef<HTMLFormElement>(null);

  const isEdit = payer !== null;
  const [values, setValues] = useState<PayerFormValues>(() =>
    payer ? payerToFormValues(payer) : emptyPayerFormValues(),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const backTo = safeReturn ?? (isEdit && payer ? `/odberatele/${payer.id}` : '/odberatele');
  const backLabel = safeReturn ? 'Zpět' : 'Zpět na odběratele';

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
        formRef.current?.querySelector<HTMLElement>('.field-error')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
      return;
    }
    setSaving(true);
    try {
      const saved = await savePayer(values, payer?.id ?? null);
      notify(isEdit ? 'Odběratel byl uložen.' : 'Odběratel byl přidán.');
      navigate(safeReturn ?? `/odberatele/${saved.id}`, { replace: true });
    } catch (error) {
      if (error instanceof ValidationError) {
        const nextErrors: Record<string, string> = {};
        for (const issue of error.issues) {
          if (!nextErrors[issue.path]) nextErrors[issue.path] = issue.message;
        }
        setErrors(nextErrors);
      }
      notify(errorMessage(error, 'Odběratele se nepodařilo uložit.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const errorMessages = Object.values(errors);

  return (
    <div className="payer-form-page">
      <Link to={backTo} className="back-link">
        <ArrowLeft size={17} aria-hidden="true" />
        {backLabel}
      </Link>

      <div className="page-header">
        <div>
          <p className="eyebrow">Odběratelé</p>
          <h1 className="page-title">{isEdit ? 'Upravit odběratele' : 'Nový odběratel'}</h1>
          <p className="page-subtitle">
            {isEdit
              ? 'Změny se projeví jen u nových faktur. Už vystavené faktury mají uložené původní údaje.'
              : 'Vyplňte fakturační údaje odběratele – tedy toho, kdo fakturu hradí. Povinné jsou jen jméno a adresa.'}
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

        <PayerFormFields values={values} errors={errors} onChange={handleChange} idPrefix="payer" />

        <div className="form-footer">
          <Link to={backTo} className="btn btn-secondary">
            Zrušit
          </Link>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={17} aria-hidden="true" />
            {saving ? 'Ukládám…' : 'Uložit odběratele'}
          </button>
        </div>
      </form>
    </div>
  );
}
