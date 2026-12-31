import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseBackupFile } from './backup';

const seedsDir = join(process.cwd(), 'seeds');
const seedFiles = readdirSync(seedsDir)
  .filter((name) => name.endsWith('.json'))
  .sort();

describe('synthetic seed backups', () => {
  it('contains at least one seed file', () => {
    expect(seedFiles.length).toBeGreaterThan(0);
  });

  for (const file of seedFiles) {
    it(`is a valid version 5 backup with synthetic finance data: ${file}`, () => {
      const raw: unknown = JSON.parse(readFileSync(join(seedsDir, file), 'utf8'));
      const result = parseBackupFile(raw);
      expect(result.ok, result.ok ? '' : result.errors.join(' ')).toBe(true);
      if (!result.ok) return;
      expect(result.backup.version).toBe(5);
      expect(result.backup.data.settings).not.toBeNull();
      expect(result.backup.data.payers.length).toBeGreaterThan(0);
      expect(result.backup.data.students.length).toBeGreaterThan(0);
      expect(result.backup.data.lessons.some((lesson) => lesson.note.length > 0)).toBe(true);
      expect(result.backup.data.lessons.some((lesson) => lesson.note === '')).toBe(true);
      expect(result.backup.data.invoices.some((invoice) => invoice.status === 'draft')).toBe(true);
      expect(result.backup.data.invoices.some((invoice) => invoice.status === 'voided')).toBe(true);
      expect(result.backup.data.invoices.some((invoice) => invoice.status === 'paid')).toBe(true);
      expect(result.backup.data.invoices.some((invoice) => invoice.sentAt !== null)).toBe(true);
      expect(result.backup.data.invoices.some((invoice) => invoice.reminderSentAt !== null)).toBe(true);
      expect(result.backup.data.financeMonths.length).toBeGreaterThan(0);
    });
  }
});
