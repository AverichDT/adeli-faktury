import type Decimal from 'decimal.js';
import { balanceTone, formatHours } from '../../domain/attendance';

/** Remaining-hours value: negative is red with „přečerpáno“, zero is muted, positive is green. */
export function HoursText({ value, testId }: { value: Decimal; testId?: string }) {
  const tone = balanceTone(value);
  return (
    <span className={`hours-value hours-${tone}`} data-testid={testId}>
      {formatHours(value)}
      {tone === 'negative' ? <span className="hours-flag">přečerpáno</span> : null}
    </span>
  );
}
