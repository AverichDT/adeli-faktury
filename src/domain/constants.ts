import type { SupplierSettings } from './types';

export const APP_VERSION = '2.3.0';
export const BACKUP_FORMAT = 'adeli-faktura-backup' as const;
export const BACKUP_VERSION = 5 as const;

export const DEFAULT_DUE_DAYS = 7;
export const DEFAULT_UNIT = 'hodina';
export const DEFAULT_PAYMENT_METHOD = 'bank_transfer' as const;
export const DEFAULT_NUMBER_PATTERN = '{ROK}{PORADI}';
export const DEFAULT_NUMBER_PADDING = 3;

export const CURRENCY_CODE = 'CZK';
export const INVOICE_FOOTER_NOTE = 'Fyzická osoba zapsaná v živnostenském rejstříku. Neplátce DPH.';

export const LIMITS = {
  quantityDecimals: 3,
  priceDecimals: 2,
  maxLineDescription: 200,
  maxLineUnit: 30,
  maxNote: 1000,
  maxCustomerNote: 1000,
  maxVariableSymbolDigits: 10,
  maxTotalHaler: 99_999_999_999, // 999 999 999,99 Kč
  maxUnitPriceHaler: 99_999_999_999,
  maxQuantity: 1_000_000,
  maxLogoDataUrlLength: 1_500_000,
  maxStudentName: 120,
  maxStudentNote: 1000,
  lessonHoursDecimals: 3,
  maxLessonHours: 8,
  maxLessonNote: 200,
  maxFinanceAmountHaler: 99_999_999_999,
} as const;

export function createDefaultSupplierSettings(now = new Date()): SupplierSettings {
  return {
    id: 'supplier',
    name: '',
    street: '',
    city: '',
    postalCode: '',
    ico: '',
    dic: '',
    email: '',
    phone: '',
    bankAccount: '',
    iban: '',
    logoDataUrl: null,
    defaultDueDays: DEFAULT_DUE_DAYS,
    defaultUnit: DEFAULT_UNIT,
    defaultPaymentMethod: DEFAULT_PAYMENT_METHOD,
    numberPattern: DEFAULT_NUMBER_PATTERN,
    numberPadding: DEFAULT_NUMBER_PADDING,
    resetNumberingYearly: true,
    nextNumber: 1,
    nextNumberYear: now.getFullYear(),
    updatedAt: '',
  };
}
