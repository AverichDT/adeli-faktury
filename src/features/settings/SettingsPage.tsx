import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Building2,
  CalendarClock,
  CreditCard,
  Hash,
  Image as ImageIcon,
  RotateCcw,
  Save,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useSupplierSettings } from '../../data/hooks';
import { saveSettings, settingsInitialNextNumber } from '../../data/repositories';
import {
  czechAccountToIban,
  ibanToCzechAccount,
  isCzechIban,
  normalizeCzechAccount,
  normalizeIban,
  validateAndNormalizeBankDetails,
} from '../../domain/bank';
import { createDefaultSupplierSettings, LIMITS } from '../../domain/constants';
import { formatPostalCode } from '../../domain/czech';
import { currentYear as getCurrentYear, formatDateTimeCs } from '../../domain/dates';
import { errorMessage, ValidationError } from '../../domain/errors';
import { isSupplierConfigured } from '../../domain/invoice';
import { previewNextInvoiceNumber } from '../../domain/numbering';
import type { SupplierSettings } from '../../domain/types';
import { validateSupplierSettings } from '../../domain/validation';
import { Alert, Field, LoadingBlock } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { GmailSettingsCard } from './GmailSettingsCard';
import { SettingsBackupCard } from './SettingsBackupCard';

/* ------------------------------------------------------------------ */
/* Page wrapper: waits for IndexedDB before mounting the form.         */
/* ------------------------------------------------------------------ */

export function SettingsPage() {
  const state = useSupplierSettings();
  if (state === undefined) {
    return <LoadingBlock label="Načítám nastavení…" />;
  }
  return <SettingsContent settings={state.settings} />;
}

type SettingsErrors = Record<string, string>;

function SettingsContent({ settings }: { settings: SupplierSettings | null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { notify } = useToast();

  useEffect(() => {
    if (!location.hash) return;
    const targetId = decodeURIComponent(location.hash.slice(1));
    const timer = window.setTimeout(() => {
      document.getElementById(targetId)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [location.hash]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const configured = isSupplierConfigured(settings);
  const isFirstRun = searchParams.get('prvni') === '1' && !configured;
  const year = getCurrentYear();

  const [values, setValues] = useState<SupplierSettings>(() => {
    const base = settings ?? createDefaultSupplierSettings();
    return {
      ...base,
      nextNumber: settingsInitialNextNumber(base),
      nextNumberYear: year,
    };
  });
  const [errors, setErrors] = useState<SettingsErrors>({});
  const [saving, setSaving] = useState(false);

  const previewNumber = useMemo(() => {
    if (!Number.isFinite(values.nextNumber) || values.nextNumber < 1) return null;
    return previewNextInvoiceNumber(
      {
        numberPattern: values.numberPattern,
        numberPadding: values.numberPadding,
        resetNumberingYearly: values.resetNumberingYearly,
        nextNumber: values.nextNumber,
        nextNumberYear: values.nextNumberYear,
      },
      year,
    );
  }, [values.numberPattern, values.numberPadding, values.resetNumberingYearly, values.nextNumber, values.nextNumberYear, year]);

  function update<K extends keyof SupplierSettings>(key: K, value: SupplierSettings[K]) {
    setValues((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => {
      if (!(key in previous)) return previous;
      const next = { ...previous };
      delete next[key as string];
      return next;
    });
  }

  function numberInput(raw: string): number {
    return raw === '' ? Number.NaN : Number(raw);
  }

  function numberValue(value: number): string {
    return Number.isFinite(value) ? String(value) : '';
  }

  /* -------------------------- Bank helpers ------------------------- */

  const runBankValidation = (accountRaw: string, ibanRaw: string) => {
    const bank = validateAndNormalizeBankDetails(accountRaw, ibanRaw);
    setErrors((previous) => {
      const next = { ...previous };
      if (bank.accountError) next.bankAccount = bank.accountError;
      else delete next.bankAccount;
      if (bank.ibanError) next.iban = bank.ibanError;
      else delete next.iban;
      return next;
    });
  };

  const handleAccountBlur = () => {
    const normalizedAccount = normalizeCzechAccount(values.bankAccount);
    if (normalizedAccount) {
      const derived = czechAccountToIban(normalizedAccount);
      const currentIban = normalizeIban(values.iban);
      const ibanIsStale =
        currentIban !== '' && isCzechIban(currentIban) && ibanToCzechAccount(currentIban) !== normalizedAccount;
      if (derived && (!currentIban || ibanIsStale)) {
        setValues((previous) => ({
          ...previous,
          bankAccount: normalizedAccount,
          iban: derived,
        }));
        setErrors((previous) => {
          const next = { ...previous };
          delete next.bankAccount;
          delete next.iban;
          return next;
        });
        return;
      }
    }
    runBankValidation(values.bankAccount, values.iban);
  };

  const handleIbanBlur = () => {
    const normalizedIban = normalizeIban(values.iban);
    if (normalizedIban) {
      const derivedAccount = ibanToCzechAccount(normalizedIban);
      if (derivedAccount && !values.bankAccount.trim()) {
        setValues((previous) => ({ ...previous, iban: normalizedIban, bankAccount: derivedAccount }));
        setErrors((previous) => {
          const next = { ...previous };
          delete next.bankAccount;
          delete next.iban;
          return next;
        });
        return;
      }
      if (normalizedIban !== values.iban) {
        setValues((previous) => ({ ...previous, iban: normalizedIban }));
      }
    }
    runBankValidation(values.bankAccount, normalizedIban);
  };

  const handleFillIban = () => {
    const account = normalizeCzechAccount(values.bankAccount);
    if (!account) {
      setErrors((previous) => ({
        ...previous,
        bankAccount: 'Nejprve zadejte platné české číslo účtu, například 19-2000145399/0800.',
      }));
      return;
    }
    const derived = czechAccountToIban(account);
    if (!derived) {
      setErrors((previous) => ({ ...previous, bankAccount: 'Z čísla účtu se nepodařilo odvodit IBAN. Zkontrolujte ho.' }));
      return;
    }
    setValues((previous) => ({ ...previous, bankAccount: account, iban: derived }));
    setErrors((previous) => {
      const next = { ...previous };
      delete next.bankAccount;
      delete next.iban;
      return next;
    });
  };

  /* ---------------------------- Logo ------------------------------- */

  const handleLogoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.type !== 'image/png' && file.type !== 'image/jpeg') {
      setErrors((previous) => ({ ...previous, logoDataUrl: 'Logo musí být obrázek ve formátu PNG nebo JPG.' }));
      return;
    }
    if (file.size > 1_048_576) {
      setErrors((previous) => ({ ...previous, logoDataUrl: 'Logo může mít nejvýše 1 MB. Zmenšete ho prosím.' }));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : null;
      if (!result || result.length > LIMITS.maxLogoDataUrlLength) {
        setErrors((previous) => ({ ...previous, logoDataUrl: 'Logo je příliš velké. Nahrajte prosím menší obrázek.' }));
        return;
      }
      update('logoDataUrl', result);
    };
    reader.onerror = () => {
      setErrors((previous) => ({ ...previous, logoDataUrl: 'Logo se nepodařilo načíst. Zkuste to prosím znovu.' }));
    };
    reader.readAsDataURL(file);
  };

  /* ---------------------------- Submit ----------------------------- */

  const focusFirstError = () => {
    window.requestAnimationFrame(() => {
      const first = formRef.current?.querySelector<HTMLElement>('.field-error');
      first?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const candidate: SupplierSettings = {
      ...values,
      id: 'supplier',
      nextNumberYear: year,
      updatedAt: values.updatedAt,
    };
    // When another year is being set as the default "next number year", the
    // effective next value for the current year is the one shown in the form.
    const issues = validateSupplierSettings(candidate);
    if (issues.length > 0) {
      const nextErrors: SettingsErrors = {};
      for (const issue of issues) {
        if (!nextErrors[issue.path]) nextErrors[issue.path] = issue.message;
      }
      setErrors(nextErrors);
      notify('Nastavení se nepodařilo uložit. Zkontrolujte zvýrazněná pole.', 'error');
      focusFirstError();
      return;
    }
    setSaving(true);
    try {
      const saved = await saveSettings(candidate);
      setValues({
        ...saved,
        nextNumber: settingsInitialNextNumber(saved),
        nextNumberYear: year,
      });
      setErrors({});
      notify(isFirstRun ? 'Nastavení je uložené. Teď můžete přidat studenta a odběratele a vystavit první fakturu.' : 'Nastavení bylo uloženo.');
      if (isFirstRun) navigate('/faktury', { replace: true });
    } catch (error) {
      if (error instanceof ValidationError) {
        const nextErrors: SettingsErrors = {};
        for (const issue of error.issues) {
          if (!nextErrors[issue.path]) nextErrors[issue.path] = issue.message;
        }
        setErrors(nextErrors);
        focusFirstError();
      }
      notify(errorMessage(error, 'Nastavení se nepodařilo uložit.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const errorMessages = Object.values(errors);

  return (
    <div className="settings-page">
      <div className="page-header">
        <div>
          <p className="eyebrow">Nastavení</p>
          <h1 className="page-title">Údaje dodavatele a faktur</h1>
          <p className="page-subtitle">
            Tyto údaje se vypisují na každou fakturu. Můžete je kdykoli změnit – už vystavené faktury zůstávají
            beze změny.
          </p>
        </div>
      </div>

      {isFirstRun ? (
        <section className="onboarding-card" aria-labelledby="onboarding-title">
          <div className="onboarding-copy">
            <p className="onboarding-eyebrow">Vítejte</p>
            <h2 id="onboarding-title">Začněme nastavením dodavatele</h2>
            <p>
              Vyplňte své údaje, číslo účtu a číslování faktur. Potom už jen přidáte studenta s odběratelem a
              vystavíte první fakturu. Data zůstávají jen ve vašem prohlížeči; přes internet se odesílají pouze
              e-maily, které sami odešlete přes Gmail.
            </p>
            <ol className="onboarding-steps">
              <li>
                <span>1</span> Vyplňte údaje níže a uložte nastavení.
              </li>
              <li>
                <span>2</span> Přidejte studenta a odběratele a vystavte první fakturu.
              </li>
            </ol>
          </div>
          <div className="onboarding-actions">
            <button
              type="button"
              className="btn btn-onboarding"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={17} aria-hidden="true" />
              Mám zálohu – obnovit data
            </button>
            <p className="onboarding-hint">Už jste aplikaci používali jinde? Obnovte data ze zálohy.</p>
          </div>
        </section>
      ) : !configured ? (
        <Alert tone="warning" title="Nejprve dokončete nastavení dodavatele">
          Bez jména a adresy dodavatele nelze vystavit fakturu. Vyplňte údaje níže a uložte nastavení.
        </Alert>
      ) : null}

      <form ref={formRef} className="settings-form" onSubmit={handleSubmit} noValidate>
        {errorMessages.length > 0 ? (
          <Alert tone="danger" title="Zkontrolujte zadané údaje">
            <ul className="error-list">
              {errorMessages.slice(0, 8).map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </Alert>
        ) : null}

        {/* 1. Supplier identity ------------------------------------------------ */}
        <section className="card settings-section" aria-labelledby="supplier-heading">
          <header className="section-head">
            <div className="section-icon" aria-hidden="true">
              <Building2 size={20} />
            </div>
            <div>
              <h2 className="section-title" id="supplier-heading">
                Údaje dodavatele
              </h2>
              <p className="section-desc">
                Jméno, adresa a kontaktní údaje, které se objeví v hlavičce každé faktury.
              </p>
            </div>
          </header>

          <div className="form-grid">
            <Field label="Jméno nebo název" htmlFor="settings-name" error={errors.name} required className="span-2">
              <input
                id="settings-name"
                className="input"
                type="text"
                autoComplete="organization"
                maxLength={120}
                value={values.name}
                aria-invalid={Boolean(errors.name)}
                onChange={(event) => update('name', event.target.value)}
                placeholder="Např. Mgr. Adéla Nováková"
              />
            </Field>

            <Field label="Ulice a číslo" htmlFor="settings-street" error={errors.street} required>
              <input
                id="settings-street"
                className="input"
                type="text"
                autoComplete="street-address"
                maxLength={120}
                value={values.street}
                aria-invalid={Boolean(errors.street)}
                onChange={(event) => update('street', event.target.value)}
                placeholder="Např. Lipová 12"
              />
            </Field>

            <Field label="Město" htmlFor="settings-city" error={errors.city} required>
              <input
                id="settings-city"
                className="input"
                type="text"
                autoComplete="address-level2"
                maxLength={100}
                value={values.city}
                aria-invalid={Boolean(errors.city)}
                onChange={(event) => update('city', event.target.value)}
                placeholder="Např. Brno"
              />
            </Field>

            <Field label="PSČ" htmlFor="settings-postal-code" error={errors.postalCode} required>
              <input
                id="settings-postal-code"
                className="input"
                type="text"
                inputMode="numeric"
                autoComplete="postal-code"
                maxLength={10}
                value={values.postalCode}
                aria-invalid={Boolean(errors.postalCode)}
                onChange={(event) => update('postalCode', event.target.value)}
                onBlur={(event) => update('postalCode', formatPostalCode(event.target.value))}
                placeholder="Např. 602 00"
              />
            </Field>

            <div className="field-pair">
              <Field label="IČO" htmlFor="settings-ico" error={errors.ico} hint="Nepovinné.">
                <input
                  id="settings-ico"
                  className="input"
                  type="text"
                  inputMode="numeric"
                  maxLength={20}
                  value={values.ico}
                  aria-invalid={Boolean(errors.ico)}
                  onChange={(event) => update('ico', event.target.value)}
                />
              </Field>
              <Field label="DIČ" htmlFor="settings-dic" error={errors.dic} hint="Nepovinné.">
                <input
                  id="settings-dic"
                  className="input"
                  type="text"
                  maxLength={20}
                  value={values.dic}
                  aria-invalid={Boolean(errors.dic)}
                  onChange={(event) => update('dic', event.target.value.toUpperCase())}
                  placeholder="Např. CZ12345678"
                />
              </Field>
            </div>

            <Field label="E-mail" htmlFor="settings-email" error={errors.email}>
              <input
                id="settings-email"
                className="input"
                type="email"
                autoComplete="email"
                maxLength={254}
                value={values.email}
                aria-invalid={Boolean(errors.email)}
                onChange={(event) => update('email', event.target.value)}
                placeholder="adela@example.cz"
              />
            </Field>

            <Field label="Telefon" htmlFor="settings-phone" error={errors.phone}>
              <input
                id="settings-phone"
                className="input"
                type="tel"
                autoComplete="tel"
                maxLength={30}
                value={values.phone}
                aria-invalid={Boolean(errors.phone)}
                onChange={(event) => update('phone', event.target.value)}
                placeholder="+420 777 123 456"
              />
            </Field>

            <div className="span-2 logo-field">
              <span className="field-label">Logo na faktuře</span>
              <div className="logo-upload">
                {values.logoDataUrl ? (
                  <img className="logo-preview" src={values.logoDataUrl} alt="Náhled loga dodavatele" />
                ) : (
                  <div className="logo-placeholder" aria-hidden="true">
                    <ImageIcon size={22} />
                    <span>Bez loga</span>
                  </div>
                )}
                <div className="logo-info">
                  <p className="field-hint">
                    Nepovinné. Logo se zobrazí vlevo nahoře na faktuře. Formát PNG nebo JPG, nejvýše 1 MB.
                  </p>
                  <div className="actions-row">
                    <input
                      ref={logoInputRef}
                      id="settings-logo"
                      type="file"
                      accept="image/png,image/jpeg"
                      className="sr-only"
                      tabIndex={-1}
                      aria-hidden="true"
                      onChange={handleLogoChange}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => logoInputRef.current?.click()}
                    >
                      <Upload size={15} aria-hidden="true" />
                      {values.logoDataUrl ? 'Změnit logo' : 'Nahrát logo'}
                    </button>
                    {values.logoDataUrl ? (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => update('logoDataUrl', null)}
                      >
                        Odstranit logo
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
              {errors.logoDataUrl ? <p className="field-error">{errors.logoDataUrl}</p> : null}
            </div>
          </div>

          <div className="info-strip">
            <ShieldCheck size={18} aria-hidden="true" />
            <p>
              Aplikace je určená pro neplátce DPH. Na každé faktuře bude uvedeno „Dodavatel není plátcem DPH.“ a
              částky jsou počítané bez DPH.
            </p>
          </div>
        </section>

        {/* 2. Bank connection -------------------------------------------------- */}
        <section className="card settings-section" aria-labelledby="bank-heading">
          <header className="section-head">
            <div className="section-icon" aria-hidden="true">
              <CreditCard size={20} />
            </div>
            <div>
              <h2 className="section-title" id="bank-heading">
                Bankovní spojení
              </h2>
              <p className="section-desc">
                Použije se na fakturách s úhradou převodem a pro QR platbu. Pro hotovostní faktury účet
                vyplněný být nemusí.
              </p>
            </div>
          </header>

          <div className="form-grid">
            <Field
              label="Číslo účtu"
              htmlFor="settings-bank-account"
              error={errors.bankAccount}
              hint="Např. 19-2000145399/0800. Z českého čísla účtu IBAN dopočítáme."
            >
              <input
                id="settings-bank-account"
                className="input"
                type="text"
                autoComplete="off"
                maxLength={40}
                value={values.bankAccount}
                aria-invalid={Boolean(errors.bankAccount)}
                onChange={(event) => update('bankAccount', event.target.value)}
                onBlur={handleAccountBlur}
                placeholder="19-2000145399/0800"
              />
            </Field>

            <Field
              label="IBAN"
              htmlFor="settings-iban"
              error={errors.iban}
              hint="Doplní se z českého čísla účtu. Zahraniční IBAN můžete vyplnit ručně – QR platba se ale vytvoří jen pro český účet."
            >
              <div className="input-with-action">
                <input
                  id="settings-iban"
                  className="input"
                  type="text"
                  autoComplete="off"
                  maxLength={42}
                  value={values.iban}
                  aria-invalid={Boolean(errors.iban)}
                  onChange={(event) => update('iban', event.target.value.toUpperCase())}
                  onBlur={handleIbanBlur}
                  placeholder="CZ65 0800 0000 1920 0014 5399"
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleFillIban}
                  title="Dopočítat IBAN z českého čísla účtu"
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  Dopočítat
                </button>
              </div>
            </Field>
          </div>
        </section>

        {/* 3. Defaults --------------------------------------------------------- */}
        <section className="card settings-section" aria-labelledby="defaults-heading">
          <header className="section-head">
            <div className="section-icon" aria-hidden="true">
              <CalendarClock size={20} />
            </div>
            <div>
              <h2 className="section-title" id="defaults-heading">
                Výchozí hodnoty pro nové faktury
              </h2>
              <p className="section-desc">
                Každou z těchto hodnot můžete u konkrétní faktury změnit. Splatnost se u nové faktury počítá jako
                datum vystavení + zadaný počet dní.
              </p>
            </div>
          </header>

          <div className="form-grid form-grid-3">
            <Field label="Výchozí splatnost (dny)" htmlFor="settings-due-days" error={errors.defaultDueDays}>
              <input
                id="settings-due-days"
                className="input"
                type="number"
                inputMode="numeric"
                min={0}
                max={365}
                step={1}
                value={numberValue(values.defaultDueDays)}
                aria-invalid={Boolean(errors.defaultDueDays)}
                onChange={(event) => update('defaultDueDays', numberInput(event.target.value))}
              />
              <p className="field-hint">Výchozí je 7 dní.</p>
            </Field>

            <Field label="Výchozí jednotka" htmlFor="settings-default-unit" error={errors.defaultUnit}>
              <input
                id="settings-default-unit"
                className="input"
                type="text"
                maxLength={LIMITS.maxLineUnit}
                value={values.defaultUnit}
                aria-invalid={Boolean(errors.defaultUnit)}
                onChange={(event) => update('defaultUnit', event.target.value)}
                placeholder="hodina"
              />
              <p className="field-hint">Předvyplní se u nové položky faktury.</p>
            </Field>

            <div className="field">
              <span className="field-label" id="settings-payment-label">
                Výchozí forma úhrady
              </span>
              <div className="radio-cards radio-cards-compact" role="radiogroup" aria-labelledby="settings-payment-label">
                <label className="radio-card">
                  <input
                    type="radio"
                    name="settings-payment-method"
                    value="bank_transfer"
                    checked={values.defaultPaymentMethod === 'bank_transfer'}
                    onChange={() => update('defaultPaymentMethod', 'bank_transfer')}
                  />
                  <span className="radio-card-text">
                    <span className="radio-card-title">Převodem</span>
                    <span className="radio-card-desc">S QR platbou</span>
                  </span>
                </label>
                <label className="radio-card">
                  <input
                    type="radio"
                    name="settings-payment-method"
                    value="cash"
                    checked={values.defaultPaymentMethod === 'cash'}
                    onChange={() => update('defaultPaymentMethod', 'cash')}
                  />
                  <span className="radio-card-text">
                    <span className="radio-card-title">Hotově</span>
                    <span className="radio-card-desc">Bez QR platby</span>
                  </span>
                </label>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Numbering -------------------------------------------------------- */}
        <section className="card settings-section" aria-labelledby="numbering-heading">
          <header className="section-head">
            <div className="section-icon" aria-hidden="true">
              <Hash size={20} />
            </div>
            <div>
              <h2 className="section-title" id="numbering-heading">
                Číslování faktur
              </h2>
              <p className="section-desc">
                Číslo se přidělí až při vystavení faktury. Použitá čísla se nikdy neopakují – když je další číslo
                obsazené, aplikace automaticky použije následující volné.
              </p>
            </div>
          </header>

          <div className="form-grid">
            <Field
              label="Formát čísla faktury"
              htmlFor="settings-number-pattern"
              error={errors.numberPattern}
              hint="Značka {ROK} znamená rok vystavení, {PORADI} pořadové číslo. Můžete použít i pomlčku nebo lomítko, např. {ROK}-{PORADI}."
            >
              <input
                id="settings-number-pattern"
                className="input input-mono"
                type="text"
                maxLength={30}
                value={values.numberPattern}
                aria-invalid={Boolean(errors.numberPattern)}
                onChange={(event) => update('numberPattern', event.target.value)}
                placeholder="{ROK}{PORADI}"
              />
            </Field>

            <Field
              label="Počet číslic pořadí"
              htmlFor="settings-number-padding"
              error={errors.numberPadding}
              hint="Doplní pořadové číslo nulami zleva. Např. 3 → 001, 4 → 0001."
            >
              <input
                id="settings-number-padding"
                className="input"
                type="number"
                inputMode="numeric"
                min={1}
                max={8}
                step={1}
                value={numberValue(values.numberPadding)}
                aria-invalid={Boolean(errors.numberPadding)}
                onChange={(event) => update('numberPadding', numberInput(event.target.value))}
              />
            </Field>

            <div className="span-2 checkbox-row">
              <input
                id="settings-reset-yearly"
                type="checkbox"
                checked={values.resetNumberingYearly}
                onChange={(event) => update('resetNumberingYearly', event.target.checked)}
              />
              <label htmlFor="settings-reset-yearly">
                <span className="checkbox-title">Každý rok začít od jedničky</span>
                <span className="checkbox-desc">
                  Doporučeno. V novém roce se pořadí automaticky resetuje (např. 2026001 → 2027001). Formát pak
                  musí obsahovat značku {'{ROK}'}. Pokud tuto možnost vypnete, pořadí poběží nepřetržitě dál.
                </span>
              </label>
            </div>

            <Field
              label="Další pořadové číslo"
              htmlFor="settings-next-number"
              error={errors.nextNumber}
              hint={
                values.resetNumberingYearly
                  ? `Pořadí pro rok ${year}. V novém roce se automaticky začne od 1.`
                  : 'Pořadové číslo, které bude použito pro další vystavenou fakturu.'
              }
            >
              <input
                id="settings-next-number"
                className="input"
                type="number"
                inputMode="numeric"
                min={1}
                max={99_999_999}
                step={1}
                value={numberValue(values.nextNumber)}
                aria-invalid={Boolean(errors.nextNumber)}
                onChange={(event) => update('nextNumber', numberInput(event.target.value))}
              />
            </Field>

            <div className="number-preview" data-testid="number-preview">
              <span className="number-preview-label">Ukázka dalšího čísla faktury</span>
              <strong className="number-preview-value">{previewNumber ?? '—'}</strong>
              <span className="number-preview-hint">
                Skutečné číslo se přidělí až při vystavení faktury.
              </span>
            </div>
          </div>
        </section>

        <div className="save-bar">
          <p className="save-bar-text">
            {settings ? `Naposledy uloženo: ${formatDateTimeCs(settings.updatedAt)}.` : 'Zatím neuloženo.'} Změny se
            uloží pouze do tohoto prohlížeče.
          </p>
          <button type="submit" className="btn btn-primary btn-lg" disabled={saving}>
            <Save size={18} aria-hidden="true" />
            {saving ? 'Ukládám…' : 'Uložit nastavení'}
          </button>
        </div>
      </form>

      <div className="settings-backup-wrap">
        <GmailSettingsCard />
        <SettingsBackupCard fileInputRef={fileInputRef} />
      </div>
    </div>
  );
}
