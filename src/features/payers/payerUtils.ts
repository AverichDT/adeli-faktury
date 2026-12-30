import { pluralCs } from '../../domain/czech';
import type { PartyDetails } from '../../domain/types';

/** "Lipová 12, 602 00 Brno" */
export function addressLine(party: Pick<PartyDetails, 'street' | 'postalCode' | 'city'>): string {
  return `${party.street}, ${party.postalCode} ${party.city}`;
}

export function invoiceCountLabel(count: number): string {
  return `${count} ${pluralCs(count, ['faktura', 'faktury', 'faktur'])}`;
}
