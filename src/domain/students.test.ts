import { describe, expect, it } from 'vitest';
import { isStudentActive, isStudentSelectableForInvoice } from './students';

describe('student invoice selectability', () => {
  it('offers regular and irregular students in a new invoice', () => {
    expect(isStudentSelectableForInvoice({ status: 'regular' })).toBe(true);
    expect(isStudentSelectableForInvoice({ status: 'irregular' })).toBe(true);
  });

  it('excludes paused and ended students without removing paused students from active teaching', () => {
    expect(isStudentSelectableForInvoice({ status: 'paused' })).toBe(false);
    expect(isStudentSelectableForInvoice({ status: 'ended' })).toBe(false);
    expect(isStudentActive({ status: 'paused' })).toBe(true);
  });
});
