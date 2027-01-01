import { useState, type ChangeEvent, type RefObject } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, HardDriveDownload, History, Upload } from 'lucide-react';
import { useLastBackupAt } from '../../data/hooks';
import { createAndStoreBackup, restoreBackup } from '../../data/repositories';
import { parseBackupFile } from '../../domain/backup';
import { todayIso, formatDateTimeCs } from '../../domain/dates';
import { errorMessage } from '../../domain/errors';
import type { BackupFile } from '../../domain/types';
import { Alert } from '../../components/ui';
import { ConfirmDialog } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { downloadBlob } from '../../lib/download';

interface SettingsBackupCardProps {
  fileInputRef: RefObject<HTMLInputElement | null>;
}

export function SettingsBackupCard({ fileInputRef }: SettingsBackupCardProps) {
  const { notify } = useToast();
  const navigate = useNavigate();
  const lastBackupAt = useLastBackupAt();
  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<BackupFile | null>(null);
  const [restoreErrors, setRestoreErrors] = useState<string[]>([]);

  const handleDownload = async () => {
    setExporting(true);
    try {
      const backup = await createAndStoreBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      downloadBlob(blob, `faktury-zaloha-${todayIso()}.json`);
      notify('Záloha byla stažena. Uložte soubor na bezpečné místo – nejlépe i mimo tento počítač.');
    } catch (error) {
      notify(errorMessage(error, 'Zálohu se nepodařilo vytvořit.'), 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setRestoreErrors([]);
    setPendingBackup(null);

    let parsedJson: unknown;
    try {
      const text = await file.text();
      parsedJson = JSON.parse(text);
    } catch {
      setRestoreErrors([
        'Soubor se nepodařilo přečíst jako JSON. Vyberte soubor, který vznikl stažením zálohy v této aplikaci.',
      ]);
      return;
    }

    const result = parseBackupFile(parsedJson);
    if (!result.ok) {
      setRestoreErrors(result.errors);
      return;
    }
    setPendingBackup(result.backup);
  };

  const handleRestore = async () => {
    if (!pendingBackup) return;
    setRestoring(true);
    try {
      await restoreBackup(pendingBackup);
      setPendingBackup(null);
      notify('Data byla obnovena ze zálohy.');
      navigate('/faktury', { replace: true });
    } catch (error) {
      setPendingBackup(null);
      setRestoreErrors([errorMessage(error, 'Zálohu se nepodařilo obnovit.')]);
    } finally {
      setRestoring(false);
    }
  };

  const counts = pendingBackup
    ? {
        issued: pendingBackup.data.invoices.filter((invoice) => invoice.status === 'issued').length,
        paid: pendingBackup.data.invoices.filter((invoice) => invoice.status === 'paid').length,
        voided: pendingBackup.data.invoices.filter((invoice) => invoice.status === 'voided').length,
        draft: pendingBackup.data.invoices.filter((invoice) => invoice.status === 'draft').length,
      }
    : null;

  return (
    <section className="card settings-section" id="zaloha" aria-labelledby="backup-heading">
      <header className="section-head">
        <div className="section-icon" aria-hidden="true">
          <HardDriveDownload size={20} />
        </div>
        <div>
          <h2 className="section-title" id="backup-heading">
            Záloha a obnova dat
          </h2>
          <p className="section-desc">
            Všechna data jsou uložená jen v tomto prohlížeči. Zálohu doporučujeme stahovat pravidelně – chrání
            vás před vymazáním dat prohlížeče i před výměnou počítače.
          </p>
        </div>
      </header>

      <div className="backup-meta">
        <History size={16} aria-hidden="true" />
        <span>
          Poslední záloha:{' '}
          <strong>{lastBackupAt ? formatDateTimeCs(lastBackupAt) : 'zatím nebyla vytvořena'}</strong>
        </span>
      </div>

      <div className="backup-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleDownload}
          disabled={exporting || restoring}
        >
          <Download size={17} aria-hidden="true" />
          {exporting ? 'Vytvářím zálohu…' : 'Stáhnout zálohu'}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => fileInputRef.current?.click()}
          disabled={exporting || restoring}
        >
          <Upload size={17} aria-hidden="true" />
          Obnovit ze zálohy
        </button>
        <input
          ref={fileInputRef}
          id="backup-file-input"
          type="file"
          accept=".json,application/json"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={handleFileSelected}
        />
      </div>

      <p className="backup-note">
        Obnova ze zálohy <strong>nahradí všechna současná data</strong> obsahem vybraného souboru. Před obnovou se
        vždy zobrazí přehled obsahu zálohy k potvrzení. Záloha neobsahuje žádné soubory PDF – ty kdykoli znovu
        vytvoříte z uložených faktur.
      </p>

      {restoreErrors.length > 0 ? (
        <Alert tone="danger" title="Zálohu nelze obnovit">
          <ul className="error-list">
            {restoreErrors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      <ConfirmDialog
        open={pendingBackup !== null}
        title="Obnovit ze zálohy?"
        confirmLabel="Obnovit data"
        tone="danger"
        busy={restoring}
        onCancel={() => {
          if (!restoring) setPendingBackup(null);
        }}
        onConfirm={handleRestore}
      >
        {pendingBackup && counts ? (
          <div className="stack-sm">
            <p>
              Záloha byla vytvořena <strong>{formatDateTimeCs(pendingBackup.exportedAt)}</strong> (verze aplikace{' '}
              {pendingBackup.appVersion}).
            </p>
            <ul className="summary-list">
              <li>
                Odběratelé: <strong>{pendingBackup.data.payers.length}</strong>, studenti:{' '}
                <strong>{pendingBackup.data.students.length}</strong>, lekce:{' '}
                <strong>{pendingBackup.data.lessons.length}</strong>
              </li>
              <li>
                Faktury celkem: <strong>{pendingBackup.data.invoices.length}</strong> (vystavené {counts.issued},
                zaplacené {counts.paid}, stornované {counts.voided}, koncepty {counts.draft})
              </li>
              <li>
                Dodavatel:{' '}
                <strong>{pendingBackup.data.settings?.name || 'v záloze není vyplněný'}</strong>
              </li>
            </ul>
            <Alert tone="warning" title="Přepíšete současná data">
              Všechna stávající data v tomto prohlížeči budou nahrazena obsahem zálohy. Tuto akci nelze vrátit.
            </Alert>
          </div>
        ) : null}
      </ConfirmDialog>
    </section>
  );
}
