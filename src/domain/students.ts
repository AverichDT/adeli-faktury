import type { Student, StudentStatus } from './types';

export const STUDENT_STATUSES: readonly StudentStatus[] = ['regular', 'irregular', 'paused', 'ended'] as const;

export const STUDENT_STATUS_LABELS: Record<StudentStatus, string> = {
  regular: 'Pravidelný',
  irregular: 'Nepravidelný',
  paused: 'Pauza',
  ended: 'Ukončeno',
};

/** Every state except "ended" is considered active (including "paused"). */
export function isStudentActive(student: Pick<Student, 'status'>): boolean {
  return student.status !== 'ended';
}

export function isStudentEnded(student: Pick<Student, 'status'>): boolean {
  return student.status === 'ended';
}

/** Students offered for a new invoice; paused and ended students are excluded. */
export function isStudentSelectableForInvoice(student: Pick<Student, 'status'>): boolean {
  return student.status === 'regular' || student.status === 'irregular';
}
