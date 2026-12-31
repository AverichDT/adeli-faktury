import { buildGmailRawMessage, buildInvoiceEmailMime } from '../../domain/email';
import { blobToBase64 } from '../base64';
import {
  clearGmailSession,
  ensureGmailSession,
  GMAIL_NETWORK_MESSAGE,
  GmailError,
  readGoogleErrorMessage,
} from './client';

export const GMAIL_SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

export interface SendInvoiceEmailInput {
  to: string;
  subject: string;
  body: string;
  /** Display name next to the signed-in Gmail address (supplier name). */
  fromName: string;
  /** Optional Reply-To (supplier e-mail from settings). */
  replyTo?: string;
  attachment: {
    fileName: string;
    blob: Blob;
    contentType?: string;
  };
}

export interface SendInvoiceEmailResult {
  /** Gmail message id returned by the API. */
  id: string;
  /** Gmail address the message was sent from. */
  from: string;
}

interface GmailSendResponse {
  id?: string;
  threadId?: string;
}

function sendErrorMessage(status: number, detail: string): string {
  if (status === 401) {
    return 'Přihlášení k Gmailu vypršelo. Klikněte prosím na odeslání znovu.';
  }
  if (status === 403) {
    const base =
      'Gmail odeslání odmítl. Zkontrolujte, že je v Google Cloud projektu zapnuté Gmail API a že je přihlášený účet přidaný mezi testovací uživatele.';
    return detail ? `${base} (${detail})` : base;
  }
  if (status === 429) {
    return 'Gmail teď odmítá další e-maily kvůli překročenému limitu. Zkuste to prosím později.';
  }
  if (status === 400) {
    return detail ? `Gmail odmítl zprávu: ${detail}` : 'Gmail odmítl zprávu. Zkontrolujte prosím adresu příjemce.';
  }
  if (status >= 500) {
    return 'Gmail je momentálně nedostupný. Zkuste to prosím za chvíli znovu.';
  }
  if (detail) return `Odeslání přes Gmail se nepodařilo: ${detail}`;
  return `Odeslání přes Gmail se nepodařilo (chyba ${status}). Zkuste to prosím znovu.`;
}

/**
 * Sends an invoice e-mail with the PDF attached through the Gmail API.
 * Uses the signed-in Gmail account as the sender; no backend is involved.
 */
export async function sendInvoiceEmailViaGmail(input: SendInvoiceEmailInput): Promise<SendInvoiceEmailResult> {
  const session = await ensureGmailSession();
  const attachmentBase64 = await blobToBase64(input.attachment.blob);
  const mime = buildInvoiceEmailMime({
    from: session.email,
    fromName: input.fromName,
    to: input.to,
    replyTo: input.replyTo,
    subject: input.subject,
    body: input.body,
    attachment: {
      fileName: input.attachment.fileName,
      contentType: input.attachment.contentType || input.attachment.blob.type || 'application/pdf',
      base64: attachmentBase64,
    },
  });
  const raw = buildGmailRawMessage(mime);

  let response: Response;
  try {
    response = await fetch(GMAIL_SEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ raw }),
    });
  } catch (error) {
    throw new GmailError('network', GMAIL_NETWORK_MESSAGE, { cause: error });
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    if (response.status === 401) clearGmailSession();
    throw new GmailError('api', sendErrorMessage(response.status, readGoogleErrorMessage(payload)), {
      status: response.status,
    });
  }

  const id = (payload as GmailSendResponse | null)?.id;
  if (!id) {
    throw new GmailError(
      'api',
      'Gmail nevrátil potvrzení o odeslání. Zkontrolujte prosím složku Odeslaná pošta.',
      { status: response.status },
    );
  }
  return { id, from: session.email };
}
