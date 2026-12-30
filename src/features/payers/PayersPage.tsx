import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Archive, ArchiveRestore, Pencil, Plus, Search, Users, X } from 'lucide-react';
import { useInvoices, usePayers } from '../../data/hooks';
import { setPayerArchived } from '../../data/repositories';
import { normalizeForSearch } from '../../domain/czech';
import { formatDateCs } from '../../domain/dates';
import { errorMessage } from '../../domain/errors';
import type { Payer } from '../../domain/types';
import { Alert, EmptyState, LoadingBlock } from '../../components/ui';
import { ConfirmDialog } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { addressLine, invoiceCountLabel } from './payerUtils';

type PayerTab = 'active' | 'archived';

export function PayersPage() {
  const payers = usePayers();
  const invoices = useInvoices();
  const navigate = useNavigate();
  const { notify } = useToast();

  const [tab, setTab] = useState<PayerTab>('active');
  const [query, setQuery] = useState('');
  const [archiveTarget, setArchiveTarget] = useState<Payer | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const invoiceCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const invoice of invoices ?? []) {
      if (!invoice.payerId) continue;
      counts.set(invoice.payerId, (counts.get(invoice.payerId) ?? 0) + 1);
    }
    return counts;
  }, [invoices]);

  if (payers === undefined) {
    return <LoadingBlock label="Načítám odběratele…" />;
  }

  const active = payers.filter((payer) => payer.archivedAt === null);
  const archived = payers.filter((payer) => payer.archivedAt !== null);
  const currentList = tab === 'active' ? active : archived;
  const normalizedQuery = normalizeForSearch(query);
  const filtered = normalizedQuery
    ? currentList.filter((payer) =>
        [payer.name, payer.email, payer.city, payer.street, payer.postalCode, payer.ico, payer.dic, payer.phone, payer.note]
          .map(normalizeForSearch)
          .some((value) => value.includes(normalizedQuery)),
      )
    : currentList;

  const handleArchive = async () => {
    if (!archiveTarget) return;
    setBusyId(archiveTarget.id);
    setActionError(null);
    try {
      await setPayerArchived(archiveTarget.id, true);
      notify(`Odběratel ${archiveTarget.name} byl archivován.`);
      setArchiveTarget(null);
    } catch (error) {
      setActionError(errorMessage(error, 'Odběratele se nepodařilo archivovat.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleRestore = async (payer: Payer) => {
    setBusyId(payer.id);
    setActionError(null);
    try {
      await setPayerArchived(payer.id, false);
      notify(`Odběratel ${payer.name} byl obnoven mezi aktivní.`);
    } catch (error) {
      setActionError(errorMessage(error, 'Odběratele se nepodařilo obnovit.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="payers-page">
      <div className="page-header">
        <div>
          <p className="eyebrow">Odběratelé</p>
          <h1 className="page-title">Odběratelé</h1>
          <p className="page-subtitle">
            Kdo hradí faktury za výuku – rodiče, firmy i studenti, kteří platí sami. Archivovaný odběratel se
            nenabízí u nových faktur, jeho údaje i historie zůstávají zachované.
          </p>
        </div>
        <Link to="/odberatele/novy" className="btn btn-primary">
          <Plus size={18} aria-hidden="true" />
          Nový odběratel
        </Link>
      </div>

      {actionError ? (
        <Alert tone="danger" title="Akce se nepovedla">
          {actionError}
        </Alert>
      ) : null}

      <div className="toolbar">
        <div className="filter-tabs" role="group" aria-label="Filtr odběratelů">
          <button
            type="button"
            className={`filter-tab${tab === 'active' ? ' active' : ''}`}
            aria-pressed={tab === 'active'}
            onClick={() => setTab('active')}
          >
            Aktivní
            <span className="filter-count">{active.length}</span>
          </button>
          <button
            type="button"
            className={`filter-tab${tab === 'archived' ? ' active' : ''}`}
            aria-pressed={tab === 'archived'}
            onClick={() => setTab('archived')}
          >
            Archivovaní
            <span className="filter-count">{archived.length}</span>
          </button>
        </div>

        <div className="search-box">
          <Search size={17} aria-hidden="true" />
          <input
            id="payers-search"
            className="input"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Hledat podle jména, města, e-mailu…"
            aria-label="Hledat odběratele"
          />
          {query ? (
            <button
              type="button"
              className="search-clear"
              aria-label="Vymazat hledání"
              onClick={() => setQuery('')}
            >
              <X size={16} />
            </button>
          ) : null}
        </div>
      </div>

      {payers.length === 0 ? (
        <EmptyState
          icon={<Users size={30} />}
          title="Zatím žádní odběratelé"
          description="Přidejte prvního odběratele – třeba rodiče studenta, firmu nebo studenta, který hradí sám. Údaje pak už jen vyberete při vystavování faktury."
          action={
            <Link to="/odberatele/novy" className="btn btn-primary btn-lg">
              <Plus size={18} aria-hidden="true" />
              Přidat odběratele
            </Link>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search size={28} />}
          title={normalizedQuery ? 'Nikdo neodpovídá hledání' : tab === 'active' ? 'Žádní aktivní odběratelé' : 'Žádní archivovaní odběratelé'}
          description={
            normalizedQuery
              ? 'Zkuste jiné jméno, město nebo e-mail, případně hledání vymažte.'
              : tab === 'active'
                ? 'Všechny odběratele najdete v záložce Archivovaní, kde je můžete obnovit.'
                : 'Archivovaní odběratelé se sem přesunou po archivaci.'
          }
          action={
            normalizedQuery ? (
              <button type="button" className="btn btn-secondary" onClick={() => setQuery('')}>
                Vymazat hledání
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="customer-list" aria-live="polite">
          {filtered.map((payer) => {
            const count = invoiceCounts.get(payer.id) ?? 0;
            const busy = busyId === payer.id;
            return (
              <article key={payer.id} className="customer-row">
                <div className="customer-main">
                  <div className="customer-name-line">
                    <Link to={`/odberatele/${payer.id}`} className="customer-name-link">
                      {payer.name}
                    </Link>
                    {payer.archivedAt ? <span className="badge badge-draft">Archivovaný</span> : null}
                  </div>
                  <p className="customer-address">{addressLine(payer)}</p>
                  {payer.note ? <p className="customer-note">{payer.note}</p> : null}
                </div>
                <div className="customer-contact">
                  {payer.email ? <span>{payer.email}</span> : <span className="muted">Bez e-mailu</span>}
                  {payer.phone ? <span>{payer.phone}</span> : null}
                </div>
                <div className="customer-stats">
                  <Link to={`/odberatele/${payer.id}`} className="customer-history-link">
                    {invoiceCountLabel(count)}
                  </Link>
                  {payer.archivedAt ? (
                    <span className="muted">Archivován {formatDateCs(payer.archivedAt.slice(0, 10))}</span>
                  ) : null}
                </div>
                <div className="customer-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    title="Upravit odběratele"
                    aria-label={`Upravit odběratele ${payer.name}`}
                    onClick={() => navigate(`/odberatele/${payer.id}/upravit?navrat=/odberatele`)}
                  >
                    <Pencil size={17} />
                  </button>
                  {payer.archivedAt ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleRestore(payer)}
                      disabled={busy}
                    >
                      <ArchiveRestore size={15} aria-hidden="true" />
                      {busy ? 'Obnovuji…' : 'Obnovit'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setArchiveTarget(payer)}
                      disabled={busy}
                    >
                      <Archive size={15} aria-hidden="true" />
                      Archivovat
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={archiveTarget !== null}
        title="Archivovat odběratele?"
        confirmLabel="Archivovat"
        busy={busyId !== null}
        onCancel={() => {
          if (busyId === null) setArchiveTarget(null);
        }}
        onConfirm={handleArchive}
      >
        {archiveTarget ? (
          <>
            <p>
              Odběratele <strong>{archiveTarget.name}</strong> přesuneme mezi archivované. Přestane se nabízet u
              nových faktur a u nových studentů.
            </p>
            <p className="muted">
              Všechny jeho údaje i vystavené faktury zůstanou zachované. Kdykoli ho můžete v záložce Archivovaní
              obnovit.
            </p>
          </>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
