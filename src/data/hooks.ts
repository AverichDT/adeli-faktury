import { useLiveQuery } from 'dexie-react-hooks';
import { compareCzech } from '../domain/czech';
import type {
  FinanceMonth,
  Invoice,
  Lesson,
  Payer,
  Student,
  SupplierSettings,
} from '../domain/types';
import { db } from './db';

/** undefined = still loading; null = not configured yet. */
export function useSupplierSettings(): { settings: SupplierSettings | null } | undefined {
  return useLiveQuery(async () => {
    const row = await db.settings.get('supplier');
    return { settings: row ?? null };
  }, []);
}

/** Payers sorted by Czech collation. undefined while loading. */
export function usePayers(): Payer[] | undefined {
  return useLiveQuery(async () => {
    const rows = await db.payers.toArray();
    return rows.sort((a, b) => compareCzech(a.name, b.name));
  }, []);
}

/** Students sorted by Czech collation. undefined while loading. */
export function useStudents(): Student[] | undefined {
  return useLiveQuery(async () => {
    const rows = await db.students.toArray();
    return rows.sort((a, b) => compareCzech(a.name, b.name));
  }, []);
}

/** Newest first. undefined while loading. */
export function useInvoices(): Invoice[] | undefined {
  return useLiveQuery(async () => {
    const rows = await db.invoices.toArray();
    return rows.sort((a, b) => {
      const byCreated = (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
      if (byCreated !== 0) return byCreated;
      return (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '');
    });
  }, []);
}

/** All saved monthly calculator rows. undefined while loading. */
export function useFinanceMonths(): FinanceMonth[] | undefined {
  return useLiveQuery(async () => db.financeMonths.toArray(), []);
}

/** All lessons, newest first (taughtAt desc). undefined while loading. */
export function useLessons(): Lesson[] | undefined {
  return useLiveQuery(async () => {
    const rows = await db.lessons.toArray();
    return rows.sort((a, b) => {
      const byTaught = b.taughtAt.localeCompare(a.taughtAt);
      if (byTaught !== 0) return byTaught;
      return b.id.localeCompare(a.id);
    });
  }, []);
}

/** Lessons of one student, newest first. undefined while loading. */
export function useStudentLessons(studentId: string | undefined): Lesson[] | undefined {
  return useLiveQuery(async () => {
    if (!studentId) return [];
    const rows = await db.lessons.where('studentId').equals(studentId).toArray();
    return rows.sort((a, b) => {
      const byTaught = b.taughtAt.localeCompare(a.taughtAt);
      if (byTaught !== 0) return byTaught;
      return b.id.localeCompare(a.id);
    });
  }, [studentId]);
}

/** undefined = loading, null = not found. */
export function useInvoice(id: string | undefined): Invoice | null | undefined {
  return useLiveQuery(async () => {
    if (!id) return null;
    return (await db.invoices.get(id)) ?? null;
  }, [id]);
}

/** undefined = loading, null = not found. */
export function usePayer(id: string | undefined): Payer | null | undefined {
  return useLiveQuery(async () => {
    if (!id) return null;
    return (await db.payers.get(id)) ?? null;
  }, [id]);
}

/** undefined = loading, null = not found. */
export function useStudent(id: string | undefined): Student | null | undefined {
  return useLiveQuery(async () => {
    if (!id) return null;
    return (await db.students.get(id)) ?? null;
  }, [id]);
}

export function useLastBackupAt(): string | null | undefined {
  return useLiveQuery(async () => {
    const row = await db.meta.get('lastBackupAt');
    return row?.value ?? null;
  }, []);
}
