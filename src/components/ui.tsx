/* eslint-disable react-refresh/only-export-components -- shared UI primitives and their label map. */
import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, Send, TriangleAlert } from 'lucide-react';
import { formatDateTimeCs } from '../domain/dates';
import type { InvoiceStatus } from '../domain/types';

/* ------------------------------------------------------------------ */
/* Form field wrapper                                                  */
/* ------------------------------------------------------------------ */

interface FieldProps {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  required?: boolean;
  className?: string;
  children: ReactNode;
}

export function Field({ label, htmlFor, error, hint, required, className, children }: FieldProps) {
  return (
    <div className={className ? `field ${className}` : 'field'}>
      <label className="field-label" htmlFor={htmlFor}>
        {label}
        {required ? (
          <span className="req" aria-hidden="true">
            {' '}
            *
          </span>
        ) : null}
      </label>
      {children}
      {error ? (
        <p className="field-error" id={`${htmlFor}-error`}>
          {error}
        </p>
      ) : hint ? (
        <p className="field-hint" id={`${htmlFor}-hint`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Alerts                                                              */
/* ------------------------------------------------------------------ */

type AlertTone = 'info' | 'success' | 'warning' | 'danger';

export function Alert({
  tone = 'info',
  title,
  children,
  action,
}: {
  tone?: AlertTone;
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const Icon =
    tone === 'danger' || tone === 'warning'
      ? tone === 'danger'
        ? CircleAlert
        : TriangleAlert
      : tone === 'success'
        ? CircleCheck
        : Info;
  return (
    <div className={`alert alert-${tone}`} role={tone === 'danger' ? 'alert' : undefined}>
      <Icon size={19} className="alert-icon" aria-hidden="true" />
      <div className="alert-content">
        {title ? <p className="alert-title">{title}</p> : null}
        {children ? <div className="alert-text">{children}</div> : null}
      </div>
      {action ? <div className="alert-action">{action}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Status badge                                                        */
/* ------------------------------------------------------------------ */

export const STATUS_LABELS: Record<InvoiceStatus, string> = {
  draft: 'Koncept',
  issued: 'Vystavená',
  paid: 'Zaplaceno',
  voided: 'Stornovaná',
};

export function StatusBadge({ status }: { status: InvoiceStatus }) {
  return <span className={`badge badge-${status}`}>{STATUS_LABELS[status]}</span>;
}

/** Shows that an invoice was sent by e-mail; renders nothing for unsent drafts/invoices. */
export function InvoiceSentBadge({ sentAt }: { sentAt: string | null }) {
  if (!sentAt) return null;
  const label = `Odesláno ${formatDateTimeCs(sentAt)}`;
  return (
    <span className="badge badge-sent" title={label} aria-label={label}>
      <Send size={12} aria-hidden="true" />
      Odesláno
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Loading & empty states                                              */
/* ------------------------------------------------------------------ */

export function LoadingBlock({ label = 'Načítám…' }: { label?: string }) {
  return (
    <div className="loading-block" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon" aria-hidden="true">
        {icon}
      </div>
      <h2 className="empty-title">{title}</h2>
      {description ? <p className="empty-description">{description}</p> : null}
      {action ? <div className="empty-action">{action}</div> : null}
    </div>
  );
}
