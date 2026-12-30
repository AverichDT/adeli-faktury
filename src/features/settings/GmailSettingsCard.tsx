import { useEffect, useState } from 'react';
import { Copy, Mail, Save } from 'lucide-react';
import { Alert } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { errorMessage } from '../../domain/errors';
import {
  connectGmail,
  disconnectGmail,
  getCachedGmailAccount,
  preloadGoogleIdentityServices,
} from '../../lib/gmail/client';
import {
  DEFAULT_GMAIL_CLIENT_ID,
  getEnvGmailClientId,
  getGmailClientId,
  getStoredGmailClientId,
  isValidGmailClientId,
  saveGmailClientId,
} from '../../lib/gmail/config';

function displayedClientId(): string {
  return getStoredGmailClientId() || getEnvGmailClientId() || DEFAULT_GMAIL_CLIENT_ID;
}

/**
 * Settings card for sending invoice e-mails through the Gmail API.
 * The public OAuth client ID is stored in localStorage (or supplied at build
 * time via VITE_GOOGLE_CLIENT_ID); the Gmail access token is kept only in memory.
 */
export function GmailSettingsCard() {
  const { notify } = useToast();
  const [savedClientId, setSavedClientId] = useState(() => getGmailClientId());
  const [inputValue, setInputValue] = useState(displayedClientId);
  const [clientIdError, setClientIdError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [connection, setConnection] = useState<{ email: string } | null>(() => getCachedGmailAccount());
  const [originCopied, setOriginCopied] = useState(false);

  const configured = Boolean(savedClientId);
  const origin = window.location.origin;

  useEffect(() => {
    if (configured) preloadGoogleIdentityServices();
  }, [configured]);

  const handleSaveClientId = () => {
    const trimmed = inputValue.trim();
    if (trimmed && !isValidGmailClientId(trimmed)) {
      setClientIdError('Zadejte platné Google OAuth Client ID – obvykle končí na .apps.googleusercontent.com.');
      return;
    }
    try {
      saveGmailClientId(trimmed || null);
    } catch {
      notify('Nastavení Gmailu se nepodařilo uložit do tohoto prohlížeče.', 'error');
      return;
    }
    const effective = getGmailClientId();
    if (effective !== savedClientId) {
      disconnectGmail();
      setConnection(null);
      setConnectError(null);
    }
    setSavedClientId(effective);
    setInputValue(displayedClientId());
    setClientIdError(null);
    notify(effective ? 'Google Client ID bylo uloženo.' : 'Google Client ID bylo odstraněno.');
  };

  const handleConnect = async () => {
    if (connecting || !configured) return;
    setConnecting(true);
    setConnectError(null);
    try {
      const account = await connectGmail();
      setConnection({ email: account.email });
      notify(`Gmail je připojený jako ${account.email}.`);
    } catch (error) {
      setConnectError(errorMessage(error, 'Připojení k Gmailu se nepodařilo. Zkuste to prosím znovu.'));
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    disconnectGmail();
    setConnection(null);
    setConnectError(null);
    notify('Gmail byl odpojen.');
  };

  const handleCopyOrigin = async () => {
    try {
      await navigator.clipboard.writeText(origin);
      setOriginCopied(true);
      window.setTimeout(() => setOriginCopied(false), 2500);
    } catch {
      notify('Adresu se nepodařilo zkopírovat. Označte ji prosím myší a zkopírujte ručně.', 'error');
    }
  };

  return (
    <section className="card settings-section" id="gmail" aria-labelledby="gmail-heading">
      <header className="section-head">
        <div className="section-icon" aria-hidden="true">
          <Mail size={20} />
        </div>
        <div>
          <h2 className="section-title" id="gmail-heading">
            Odesílání e-mailů přes Gmail
          </h2>
          <p className="section-desc">
            Faktury můžete odesílat přímo z aplikace přes Gmail přihlášeného účtu i s PDF přílohou. E-mail se
            odešle z vašeho Gmailu, PDF faktury se přiloží automaticky. Odesílání vyžaduje připojení k internetu.
          </p>
        </div>
      </header>

      <div className="gmail-origin-row">
        <div>
          <span className="field-label">Povolený původ (Authorized JavaScript origin)</span>
          <code className="gmail-origin" data-testid="gmail-origin">
            {origin}
          </code>
          <p className="field-hint">
            Tuto přesnou adresu (včetně portu) přidejte v Google Cloud Console mezi povolené původy OAuth
            klienta. Pro každou adresu, na které aplikaci používáte, tam musí být zvlášť.
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyOrigin}>
          <Copy size={14} aria-hidden="true" />
          {originCopied ? 'Zkopírováno' : 'Zkopírovat adresu'}
        </button>
      </div>

      <div className="gmail-client-id-row">
        <div className="field gmail-client-id-field">
          <label className="field-label" htmlFor="gmail-client-id">
            Google OAuth Client ID
          </label>
          <input
            id="gmail-client-id"
            className="input input-mono"
            type="text"
            autoComplete="off"
            spellCheck={false}
            maxLength={200}
            value={inputValue}
            aria-invalid={Boolean(clientIdError)}
            aria-describedby={clientIdError ? 'gmail-client-id-error' : 'gmail-client-id-hint'}
            onChange={(event) => {
              setInputValue(event.target.value);
              setClientIdError(null);
            }}
            placeholder="123456789012-abc123def456.apps.googleusercontent.com"
          />
          {clientIdError ? (
            <p className="field-error" id="gmail-client-id-error">
              {clientIdError}
            </p>
          ) : (
            <p className="field-hint" id="gmail-client-id-hint">
              Client ID není tajný klíč – identifikuje tuto aplikaci u Googlu. Výchozí hodnota už je vyplněná;
              přepište ji jen vlastním Client ID z vlastního Google Cloud projektu. Prázdné pole vrátí výchozí
              hodnotu.
            </p>
          )}
        </div>
        <button type="button" className="btn btn-primary" onClick={handleSaveClientId}>
          <Save size={16} aria-hidden="true" />
          Uložit Client ID
        </button>
      </div>

      <details className="gmail-help">
        <summary>Jak Gmail propojit? (návod krok za krokem)</summary>
        <ol className="gmail-help-steps">
          <li>
            Otevřete <strong>Google Cloud Console</strong> (<code>console.cloud.google.com</code>), vytvořte nebo
            vyberte projekt a v sekci <strong>APIs &amp; Services → Library</strong> zapněte <strong>Gmail API</strong>.
          </li>
          <li>
            V <strong>Google Auth Platform → Audience</strong> (dříve OAuth consent screen) zvolte typ{' '}
            <strong>External</strong>, aplikaci nechte v režimu <strong>Testing</strong> a přidejte svůj Gmail mezi{' '}
            <strong>Test users</strong>. Pro osobní použití to stačí – při přihlášení se jen potvrdí hláška, že
            aplikace není ověřená Googlem.
          </li>
          <li>
            V <strong>Google Auth Platform → Clients → Create client</strong> vyberte typ{' '}
            <strong>Web application</strong>. Do <strong>Authorized JavaScript origins</strong> přidejte adresu
            uvedenou výše (např. <code>{origin}</code>) a případně i <code>https://adeli-faktury.netlify.app</code>,
            pokud používáte online verzi.
          </li>
          <li>
            Aplikace už obsahuje výchozí <strong>Client ID</strong>. Pokud používáte vlastní Google Cloud projekt,
            zkopírujte vzniklé Client ID (končí na <code>.apps.googleusercontent.com</code>), přepište jím hodnotu
            v poli výše a klikněte na <strong>Uložit Client ID</strong>. Jinak pole neměňte.
          </li>
          <li>
            Klikněte na <strong>Připojit Gmail</strong> níže, přihlaste se svým účtem Google a potvrďte přístup
            k odesílání e-mailů. Stejným přihlášením se můžete proklikat i při prvním odesílání faktury.
          </li>
        </ol>
        <p className="field-hint">
          Odesílatelem je vždy přihlášený Gmail účet. Přihlášení platí jen pro tuto otevřenou stránku (přibližně
          hodinu), po obnovení stránky se při dalším odeslání přihlásíte znovu.
        </p>
      </details>

      <div className="gmail-connection">
        {connection ? (
          <Alert tone="success" title="Gmail je připojený">
            E-maily se budou odesílat z účtu <strong>{connection.email}</strong>. Adresa odesílatele na faktuře
            může být jiná – odpovědi se doručí na e-mail dodavatele z Nastavení.
          </Alert>
        ) : null}

        {connectError ? (
          <Alert tone="danger" title="Připojení k Gmailu se nepodařilo">
            {connectError}
          </Alert>
        ) : null}

        <div className="actions-row">
          {connection ? (
            <button type="button" className="btn btn-secondary" onClick={handleDisconnect} disabled={connecting}>
              Odpojit Gmail
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleConnect}
              disabled={!configured || connecting}
              data-testid="gmail-connect"
            >
              <Mail size={16} aria-hidden="true" />
              {connecting ? 'Připojuji Gmail…' : 'Připojit Gmail'}
            </button>
          )}
          {!configured ? (
            <span className="gmail-connection-hint">Nejprve uložte Google OAuth Client ID.</span>
          ) : null}
        </div>
      </div>
    </section>
  );
}
