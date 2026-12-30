import type { ValidationIssue } from './types';

export class ValidationError extends Error {
  readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[]) {
    super(issues.map((issue) => issue.message).join(' ') || 'Zkontrolujte zadané údaje.');
    this.name = 'ValidationError';
    this.issues = issues;
  }
}

export function errorMessage(error: unknown, fallback = 'Něco se nepovedlo. Zkuste to prosím znovu.'): string {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
