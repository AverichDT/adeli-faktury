import { validateAndNormalizeBankDetails } from './bank';
import { LIMITS, CURRENCY_CODE } from './constants';
import { isValidEmail, isValidPostalCode } from './czech';
import { validateNumberPattern } from './numbering';
import type {
  InvoiceFormValues,
  PartyDetails,
  StudentStatus,
  SupplierSettings,
  ValidationIssue,
} from './types';
import { calculateLineAmountHaler, countDecimalPlaces, parseDecimal } from './money';
import { isIsoDate, todayIso } from './dates';
import { validateVariableSymbol } from './numbering';

function checkParty(
  input: PartyDetails,
  push: (path: string, message: string) => void,
  options: { nameLabel: string; requireName?: boolean } = { nameLabel: 'odběratele' },
): void {
  const name = input.name.trim();
  if (!name) push('name', `Vyplňte jméno nebo název ${options.nameLabel}.`);
  else if (name.length > 120) push('name', 'Název může mít nejvýše 120 znaků.');

  const street = input.street.trim();
  if (!street) push('street', 'Vyplňte ulici a číslo.');
  else if (street.length > 120) push('street', 'Ulice může mít nejvýše 120 znaků.');

  const city = input.city.trim();
  if (!city) push('city', 'Vyplňte město.');
  else if (city.length > 100) push('city', 'Město může mít nejvýše 100 znaků.');

  const postalCode = input.postalCode.trim();
  if (!postalCode) push('postalCode', 'Vyplňte PSČ.');
  else if (!isValidPostalCode(postalCode)) push('postalCode', 'Zadejte PSČ ve tvaru 123 45.');

  if (input.ico.trim().length > 20) push('ico', 'IČO může mít nejvýše 20 znaků.');
  if (input.dic.trim().length > 20) push('dic', 'DIČ může mít nejvýše 20 znaků.');
  if (input.email.trim() && !isValidEmail(input.email)) {
    push('email', 'Zadejte platnou e-mailovou adresu.');
  }
  if (input.email.trim().length > 254) push('email', 'E-mail může mít nejvýše 254 znaků.');
  if (input.phone.trim().length > 30) push('phone', 'Telefon může mít nejvýše 30 znaků.');
}

export function validateSupplierSettings(
  settings: SupplierSettings,
  options: { requireBank?: boolean } = {},
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const push = (path: string, message: string) => issues.push({ path, message });

  checkParty(settings, push, { nameLabel: 'dodavatele' });

  if (settings.logoDataUrl && settings.logoDataUrl.length > LIMITS.maxLogoDataUrlLength) {
    push('logoDataUrl', 'Logo je příliš velké. Nahrajte prosím menší obrázek.');
  }

  if (!Number.isInteger(settings.defaultDueDays) || settings.defaultDueDays < 0 || settings.defaultDueDays > 365) {
    push('defaultDueDays', 'Výchozí splatnost musí být celé číslo od 0 do 365 dnů.');
  }
  const defaultUnit = settings.defaultUnit.trim();
  if (!defaultUnit) push('defaultUnit', 'Vyplňte výchozí jednotku (např. hodina).');
  else if (defaultUnit.length > LIMITS.maxLineUnit) {
    push('defaultUnit', `Jednotka může mít nejvýše ${LIMITS.maxLineUnit} znaků.`);
  }
  if (settings.defaultPaymentMethod !== 'bank_transfer' && settings.defaultPaymentMethod !== 'cash') {
    push('defaultPaymentMethod', 'Vyberte platnou výchozí formu úhrady.');
  }

  const patternError = validateNumberPattern(settings.numberPattern, settings.resetNumberingYearly);
  if (patternError) push('numberPattern', patternError);
  if (!Number.isInteger(settings.numberPadding) || settings.numberPadding < 1 || settings.numberPadding > 8) {
    push('numberPadding', 'Počet číslic musí být celé číslo od 1 do 8.');
  }
  if (!Number.isInteger(settings.nextNumber) || settings.nextNumber < 1 || settings.nextNumber > 99_999_999) {
    push('nextNumber', 'Další číslo musí být celé číslo od 1 do 99 999 999.');
  }

  const bank = validateAndNormalizeBankDetails(settings.bankAccount, settings.iban);
  if (bank.accountError) push('bankAccount', bank.accountError);
  if (bank.ibanError) push('iban', bank.ibanError);
  if (options.requireBank && !bank.accountError && !bank.ibanError && !bank.normalizedAccount && !bank.normalizedIban) {
    push('bankAccount', 'Pro platbu převodem vyplňte číslo účtu nebo IBAN.');
  }

  return issues;
}

export interface PayerValidationInput extends PartyDetails {
  note: string;
  defaultLineDescription?: string;
  defaultLineUnitPrice?: string;
}

/** Billing details of an invoiced party (odběratel) and optional invoice-line defaults. */
export function validatePayer(input: PayerValidationInput): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const push = (path: string, message: string) => issues.push({ path, message });
  checkParty(input, push, { nameLabel: 'odběratele' });
  if (input.note.trim().length > LIMITS.maxCustomerNote) {
    push('note', `Poznámka může mít nejvýše ${LIMITS.maxCustomerNote} znaků.`);
  }
  if (input.defaultLineDescription !== undefined) {
    const description = input.defaultLineDescription.trim();
    if (description.length > LIMITS.maxLineDescription) {
      push('defaultLineDescription', `Výchozí popis řádku může mít nejvýše ${LIMITS.maxLineDescription} znaků.`);
    }
  }
  if (input.defaultLineUnitPrice !== undefined) {
    const rawPrice = input.defaultLineUnitPrice.trim();
    if (rawPrice) {
      const price = parseDecimal(rawPrice);
      const priceDecimals = countDecimalPlaces(rawPrice);
      if (
        !price ||
        price.lessThanOrEqualTo(0) ||
        priceDecimals == null ||
        priceDecimals > LIMITS.priceDecimals ||
        price.times(100).greaterThan(LIMITS.maxUnitPriceHaler)
      ) {
        push(
          'defaultLineUnitPrice',
          `Zadejte kladnou cenu za jednotku (max. ${LIMITS.priceDecimals} desetinná místa).`,
        );
      }
    }
  }
  return issues;
}

export interface StudentValidationInput {
  name: string;
  note: string;
  email?: string;
  birthday?: string;
  status?: StudentStatus;
}

/** A student only needs a name; the payer is optional and checked by the repository. */
export function validateStudent(input: StudentValidationInput): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const push = (path: string, message: string) => issues.push({ path, message });
  const name = input.name.trim();
  if (!name) push('name', 'Vyplňte jméno studenta.');
  else if (name.length > LIMITS.maxStudentName) {
    push('name', `Jméno studenta může mít nejvýše ${LIMITS.maxStudentName} znaků.`);
  }
  if (input.note.trim().length > LIMITS.maxStudentNote) {
    push('note', `Poznámka může mít nejvýše ${LIMITS.maxStudentNote} znaků.`);
  }
  if (input.email !== undefined) {
    const email = input.email.trim();
    if (email && !isValidEmail(email)) {
      push('email', 'Zadejte platnou e-mailovou adresu.');
    }
    if (email.length > 254) push('email', 'E-mail může mít nejvýše 254 znaků.');
  }
  if (input.birthday !== undefined) {
    const birthday = input.birthday.trim();
    if (birthday) {
      if (!isIsoDate(birthday)) {
        push('birthday', 'Zadejte platné datum narození.');
      } else if (birthday > todayIso()) {
        push('birthday', 'Datum narození nesmí být v budoucnosti.');
      }
    }
  }
  return issues;
}

export interface InvoiceValidationContext {
  settings: SupplierSettings | null;
  payers: readonly { id: string }[];
  students: readonly { id: string }[];
}

export function validateInvoiceForIssue(
  values: InvoiceFormValues,
  context: InvoiceValidationContext,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const push = (path: string, message: string) => issues.push({ path, message });

  // 1. Supplier and settings.
  if (!context.settings) {
    push('', 'Nejprve vyplňte údaje dodavatele v Nastavení.');
  } else {
    const settingsIssues = validateSupplierSettings(context.settings, {
      requireBank: values.paymentMethod === 'bank_transfer',
    });
    if (settingsIssues.length > 0) {
      const onlyBankMissing =
        settingsIssues.every((issue) => issue.path === 'bankAccount' || issue.path === 'iban');
      if (onlyBankMissing && values.paymentMethod === 'bank_transfer') {
        push('paymentMethod', 'Pro platbu převodem doplňte v Nastavení číslo účtu nebo IBAN.');
      } else {
        push('', 'Údaje dodavatele v Nastavení nejsou kompletní nebo platné. Doplňte je před vystavením faktury.');
      }
    }
  }

  // 2. Student (whose hours are billed) and payer (who is invoiced).
  if (!values.studentId) {
    push('studentId', 'Vyberte studenta.');
  } else if (!context.students.some((student) => student.id === values.studentId)) {
    push('studentId', 'Vybraný student už neexistuje. Vyberte jiného.');
  }
  if (!values.payerId) {
    push('payerId', 'Vyberte odběratele.');
  } else if (!context.payers.some((payer) => payer.id === values.payerId)) {
    push('payerId', 'Vybraný odběratel už neexistuje. Vyberte jiného.');
  }

  // 3. Dates.
  if (!values.issueDate) push('issueDate', 'Zadejte datum vystavení.');
  else if (!isIsoDate(values.issueDate)) push('issueDate', 'Zadejte platné datum vystavení.');

  if (!values.dueDate) push('dueDate', 'Zadejte datum splatnosti.');
  else if (!isIsoDate(values.dueDate)) push('dueDate', 'Zadejte platné datum splatnosti.');

  if (isIsoDate(values.issueDate) && isIsoDate(values.dueDate) && values.dueDate < values.issueDate) {
    push('dueDate', 'Datum splatnosti nesmí být dříve než datum vystavení.');
  }

  // 4. Payment.
  if (values.paymentMethod !== 'bank_transfer' && values.paymentMethod !== 'cash') {
    push('paymentMethod', 'Vyberte formu úhrady.');
  }
  const vsError = validateVariableSymbol(values.variableSymbol);
  if (vsError) push('variableSymbol', vsError);

  // 5. Lines.
  if (!Array.isArray(values.lines) || values.lines.length === 0) {
    push('lines', 'Přidejte alespoň jednu položku.');
  } else {
    let total = 0;
    let totalValid = true;
    values.lines.forEach((line, index) => {
      const prefix = `lines.${index}`;
      const description = line.description.trim();
      if (!description) push(`${prefix}.description`, 'Vyplňte popis položky.');
      else if (description.length > LIMITS.maxLineDescription) {
        push(`${prefix}.description`, `Popis může mít nejvýše ${LIMITS.maxLineDescription} znaků.`);
      }

      const quantity = parseDecimal(line.quantity);
      if (
        !quantity ||
        quantity.lessThanOrEqualTo(0) ||
        quantity.greaterThan(LIMITS.maxQuantity) ||
        quantity.decimalPlaces() > LIMITS.quantityDecimals
      ) {
        push(
          `${prefix}.quantity`,
          `Zadejte množství větší než 0 (max. ${LIMITS.quantityDecimals} desetinná místa).`,
        );
      }

      const unit = line.unit.trim();
      if (!unit) push(`${prefix}.unit`, 'Vyplňte jednotku.');
      else if (unit.length > LIMITS.maxLineUnit) {
        push(`${prefix}.unit`, `Jednotka může mít nejvýše ${LIMITS.maxLineUnit} znaků.`);
      }

      const price = parseDecimal(line.unitPrice);
      const priceDecimals = countDecimalPlaces(line.unitPrice);
      let priceValid = true;
      if (
        !price ||
        price.lessThanOrEqualTo(0) ||
        priceDecimals == null ||
        priceDecimals > LIMITS.priceDecimals ||
        price.times(100).greaterThan(LIMITS.maxUnitPriceHaler)
      ) {
        push(
          `${prefix}.unitPrice`,
          `Zadejte kladnou cenu za jednotku (max. ${LIMITS.priceDecimals} desetinná místa).`,
        );
        priceValid = false;
      }

      const amount = calculateLineAmountHaler(line);
      if (amount == null || amount <= 0) {
        if (priceValid && quantity && quantity.greaterThan(0)) {
          push(`${prefix}.unitPrice`, 'Částka řádku musí být větší než 0 Kč.');
        }
        totalValid = false;
      } else if (amount > LIMITS.maxTotalHaler) {
        push(`${prefix}.unitPrice`, 'Částka řádku je příliš vysoká.');
        totalValid = false;
      } else {
        total += amount;
      }
    });

    if (totalValid && total > LIMITS.maxTotalHaler) {
      push('', 'Celková částka faktury je příliš vysoká.');
    }
  }

  // 6. Note.
  if (values.note.length > LIMITS.maxNote) {
    push('note', `Poznámka může mít nejvýše ${LIMITS.maxNote} znaků.`);
  }

  return issues;
}

export { CURRENCY_CODE };
