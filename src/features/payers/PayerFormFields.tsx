/* eslint-disable react-refresh/only-export-components -- form fields are exported together with their value helpers. */
import { LIMITS } from '../../domain/constants';
import { formatPostalCode } from '../../domain/czech';
import type { PayerFormValues } from '../../data/repositories';
import { Field } from '../../components/ui';

export function emptyPayerFormValues(): PayerFormValues {
  return {
    name: '',
    street: '',
    city: '',
    postalCode: '',
    ico: '',
    dic: '',
    email: '',
    phone: '',
    note: '',
    defaultLineDescription: '',
    defaultLineUnitPrice: '',
  };
}

export function payerToFormValues(payer: PayerFormValues): PayerFormValues {
  return {
    name: payer.name,
    street: payer.street,
    city: payer.city,
    postalCode: payer.postalCode,
    ico: payer.ico,
    dic: payer.dic,
    email: payer.email,
    phone: payer.phone,
    note: payer.note,
    defaultLineDescription: payer.defaultLineDescription,
    defaultLineUnitPrice: payer.defaultLineUnitPrice,
  };
}

interface PayerFormFieldsProps {
  values: PayerFormValues;
  errors: Record<string, string>;
  onChange: <K extends keyof PayerFormValues>(field: K, value: PayerFormValues[K]) => void;
  idPrefix: string;
  /** Hides the internal note (used for inline creation of a payer from a student). */
  hideNote?: boolean;
  /** Hides the default invoice-line fields in compact inline forms. */
  hideInvoiceDefaults?: boolean;
}

/** Shared payer billing fields used by the payer form, quick-add and student form. */
export function PayerFormFields({
  values,
  errors,
  onChange,
  idPrefix,
  hideNote = false,
  hideInvoiceDefaults = false,
}: PayerFormFieldsProps) {
  const id = (name: string) => `${idPrefix}-${name}`;
  return (
    <div className="form-grid">
      <Field label="Jméno nebo název" htmlFor={id('name')} error={errors.name} required className="span-2">
        <input
          id={id('name')}
          className="input"
          type="text"
          autoComplete="off"
          maxLength={120}
          value={values.name}
          aria-invalid={Boolean(errors.name)}
          onChange={(event) => onChange('name', event.target.value)}
          placeholder="Např. Jana Nováková"
        />
      </Field>

      <Field label="Ulice a číslo" htmlFor={id('street')} error={errors.street} required>
        <input
          id={id('street')}
          className="input"
          type="text"
          autoComplete="off"
          maxLength={120}
          value={values.street}
          aria-invalid={Boolean(errors.street)}
          onChange={(event) => onChange('street', event.target.value)}
          placeholder="Např. Květinová 5"
        />
      </Field>

      <Field label="Město" htmlFor={id('city')} error={errors.city} required>
        <input
          id={id('city')}
          className="input"
          type="text"
          autoComplete="off"
          maxLength={100}
          value={values.city}
          aria-invalid={Boolean(errors.city)}
          onChange={(event) => onChange('city', event.target.value)}
          placeholder="Např. Praha"
        />
      </Field>

      <Field label="PSČ" htmlFor={id('postalCode')} error={errors.postalCode} required>
        <input
          id={id('postalCode')}
          className="input"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={10}
          value={values.postalCode}
          aria-invalid={Boolean(errors.postalCode)}
          onChange={(event) => onChange('postalCode', event.target.value)}
          onBlur={(event) => onChange('postalCode', formatPostalCode(event.target.value))}
          placeholder="Např. 110 00"
        />
      </Field>

      <div className="field-pair">
        <Field label="IČO" htmlFor={id('ico')} error={errors.ico} hint="Nepovinné.">
          <input
            id={id('ico')}
            className="input"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={20}
            value={values.ico}
            aria-invalid={Boolean(errors.ico)}
            onChange={(event) => onChange('ico', event.target.value)}
          />
        </Field>
        <Field label="DIČ" htmlFor={id('dic')} error={errors.dic} hint="Nepovinné.">
          <input
            id={id('dic')}
            className="input"
            type="text"
            autoComplete="off"
            maxLength={20}
            value={values.dic}
            aria-invalid={Boolean(errors.dic)}
            onChange={(event) => onChange('dic', event.target.value.toUpperCase())}
          />
        </Field>
      </div>

      <Field label="E-mail" htmlFor={id('email')} error={errors.email} hint="Použije se pro odeslání faktury e-mailem.">
        <input
          id={id('email')}
          className="input"
          type="email"
          autoComplete="off"
          maxLength={254}
          value={values.email}
          aria-invalid={Boolean(errors.email)}
          onChange={(event) => onChange('email', event.target.value)}
          placeholder="jana@example.cz"
        />
      </Field>

      <Field label="Telefon" htmlFor={id('phone')} error={errors.phone} hint="Nepovinné.">
        <input
          id={id('phone')}
          className="input"
          type="tel"
          autoComplete="off"
          maxLength={30}
          value={values.phone}
          aria-invalid={Boolean(errors.phone)}
          onChange={(event) => onChange('phone', event.target.value)}
          placeholder="+420 777 123 456"
        />
      </Field>

      {hideInvoiceDefaults ? null : (
        <>
          <Field
            label="Výchozí popis řádku faktury"
            htmlFor={id('defaultLineDescription')}
            error={errors.defaultLineDescription}
            hint="Nepovinné. Předvyplní popis prvního řádku při vytváření nové faktury pro tohoto odběratele."
            className="span-2"
          >
            <input
              id={id('defaultLineDescription')}
              className="input"
              type="text"
              autoComplete="off"
              maxLength={LIMITS.maxLineDescription}
              value={values.defaultLineDescription ?? ''}
              aria-invalid={Boolean(errors.defaultLineDescription)}
              onChange={(event) => onChange('defaultLineDescription', event.target.value)}
              placeholder="Např. Výuka angličtiny – měsíc"
            />
          </Field>
          <Field
            label="Výchozí cena za jednotku (Kč)"
            htmlFor={id('defaultLineUnitPrice')}
            error={errors.defaultLineUnitPrice}
            hint="Nepovinné. Předvyplní cenu prvního řádku; množství zůstane 1."
          >
            <input
              id={id('defaultLineUnitPrice')}
              className="input"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              maxLength={16}
              value={values.defaultLineUnitPrice ?? ''}
              aria-invalid={Boolean(errors.defaultLineUnitPrice)}
              onChange={(event) => onChange('defaultLineUnitPrice', event.target.value)}
              placeholder="Např. 350"
            />
          </Field>
        </>
      )}

      {hideNote ? null : (
        <Field
          label="Interní poznámka"
          htmlFor={id('note')}
          error={errors.note}
          hint="Nepovinné. Na fakturu se nevypisuje, slouží jen vám."
          className="span-2"
        >
          <textarea
            id={id('note')}
            className="textarea"
            rows={3}
            maxLength={LIMITS.maxCustomerNote}
            value={values.note}
            aria-invalid={Boolean(errors.note)}
            onChange={(event) => onChange('note', event.target.value)}
            placeholder="Např. matka studentky Anny, fakturace vždy k 10. dni v měsíci…"
          />
        </Field>
      )}
    </div>
  );
}
