import { useMemo } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpenCheck,
  CircleAlert,
  FilePlus2,
  FileText,
  GraduationCap,
  HardDriveDownload,
  ReceiptText,
  Settings,
  TriangleAlert,
  UsersRound,
  Wallet,
} from 'lucide-react';
import { LoadingBlock } from '../../components/ui';
import { useInvoices, useLastBackupAt, useLessons, useStudents, useSupplierSettings } from '../../data/hooks';
import { formatHours } from '../../domain/attendance';
import { pluralCs } from '../../domain/czech';
import { formatLongDateCs, todayIso } from '../../domain/dates';
import { isSupplierConfigured } from '../../domain/invoice';
import { formatMoneyCompact } from '../../domain/money';
import {
  hasBackupWorthyData,
  summarizeAttendance,
  summarizeBackup,
  summarizeReceivables,
  type BackupOverview,
  type OverdrawnStudent,
} from '../../domain/overview';

function formatDaysAgo(days: number): string {
  if (days <= 0) return 'dnes';
  if (days === 1) return 'včera';
  return `před ${days} ${pluralCs(days, ['dnem', 'dny', 'dny'])}`;
}

function describeOverdrawn(overdrawn: readonly OverdrawnStudent[]): string {
  const visible = overdrawn
    .slice(0, 3)
    .map((item) => `${item.name} (−${formatHours(item.remaining.abs())})`)
    .join(', ');
  const rest = overdrawn.length - 3;
  return rest > 0 ? `${visible} a ${rest} další` : visible;
}

function backupDetail(backup: BackupOverview): string {
  if (backup.isMissing || backup.ageDays === null) {
    return 'Data jsou uložená jen v tomto prohlížeči. Vytvořte si zálohu, abyste o ně nepřišli.';
  }
  return `Naposledy ${formatDaysAgo(backup.ageDays)}. Data jsou uložená jen v tomto prohlížeči.`;
}

export function HomePage() {
  const settingsState = useSupplierSettings();
  const students = useStudents();
  const invoices = useInvoices();
  const lessons = useLessons();
  const lastBackupAt = useLastBackupAt();

  if (
    settingsState === undefined ||
    students === undefined ||
    invoices === undefined ||
    lessons === undefined ||
    lastBackupAt === undefined
  ) {
    return <LoadingBlock label="Načítám přehled…" />;
  }

  if (!isSupplierConfigured(settingsState.settings)) {
    return <Navigate to="/nastaveni?prvni=1" replace />;
  }

  return (
    <HomeOverview
      students={students}
      invoices={invoices}
      lessons={lessons}
      lastBackupAt={lastBackupAt}
    />
  );
}

interface HomeOverviewProps {
  students: NonNullable<ReturnType<typeof useStudents>>;
  invoices: NonNullable<ReturnType<typeof useInvoices>>;
  lessons: NonNullable<ReturnType<typeof useLessons>>;
  lastBackupAt: string | null;
}

function HomeOverview({ students, invoices, lessons, lastBackupAt }: HomeOverviewProps) {
  const today = todayIso();
  const now = new Date();
  const receivables = useMemo(() => summarizeReceivables(invoices, today), [invoices, today]);
  const attendance = useMemo(
    () => summarizeAttendance(students, invoices, lessons),
    [students, invoices, lessons],
  );
  const backup = summarizeBackup(lastBackupAt, now);
  const hasData = hasBackupWorthyData(invoices, lessons);
  const showBackupAlert = hasData && (backup.isMissing || backup.isStale);
  const showOverdrawnAlert = attendance.overdrawn.length > 0;

  const todoItems = [
    receivables.overdueCount > 0
      ? {
          key: 'overdue',
          to: '/faktury?filtr=po-splatnosti',
          tone: 'danger',
          icon: CircleAlert,
          title: `${receivables.overdueCount} ${pluralCs(receivables.overdueCount, [
            'faktura po splatnosti',
            'faktury po splatnosti',
            'faktur po splatnosti',
          ])}`,
          detail: `Celkem ${formatMoneyCompact(receivables.overdueTotalHaler)}`,
        }
      : null,
    showOverdrawnAlert
      ? {
          key: 'overdrawn',
          to: '/vyuka',
          tone: 'warning',
          icon: BookOpenCheck,
          title: `${attendance.overdrawn.length} ${pluralCs(attendance.overdrawn.length, [
            'aktivní student s přečerpanými hodinami',
            'aktivní studenti s přečerpanými hodinami',
            'aktivních studentů s přečerpanými hodinami',
          ])}`,
          detail: describeOverdrawn(attendance.overdrawn),
        }
      : null,
    showBackupAlert
      ? {
          key: 'backup',
          to: '/nastaveni#zaloha',
          tone: 'warning',
          icon: HardDriveDownload,
          title: backup.isMissing ? 'Záloha zatím nebyla vytvořena' : 'Záloha je starší než 30 dní',
          detail: backupDetail(backup),
        }
      : null,
    receivables.draftCount > 0
      ? {
          key: 'drafts',
          to: '/faktury?filtr=koncepty',
          tone: 'neutral',
          icon: FileText,
          title: `${receivables.draftCount} ${pluralCs(receivables.draftCount, [
            'koncept čeká',
            'koncepty čekají',
            'konceptů čeká',
          ])} na dokončení`,
          detail: 'Můžete je dopracovat a vystavit.',
        }
      : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);

  const unpaidContext =
    invoices.length === 0
      ? 'Zatím žádné faktury'
      : receivables.unpaidCount === 0
        ? 'Žádné nezaplacené faktury'
        : `K úhradě ${formatMoneyCompact(receivables.unpaidTotalHaler)} · ${receivables.unpaidCount} ${pluralCs(
            receivables.unpaidCount,
            ['faktura', 'faktury', 'faktur'],
          )}`;

  const attendanceContext =
    attendance.activeStudentCount === 0
      ? 'Zatím žádní aktivní studenti'
      : attendance.remaining.isNegative()
        ? `Přečerpáno ${formatHours(attendance.remaining.abs())}`
        : `Zbývá ${formatHours(attendance.remaining)}`;

  const studentsContext =
    attendance.activeStudentCount === 0
      ? 'Zatím žádní aktivní studenti'
      : `${attendance.activeStudentCount} ${pluralCs(attendance.activeStudentCount, [
          'aktivní student',
          'aktivní studenti',
          'aktivních studentů',
        ])}`;

  const backupContext =
    hasData && !showBackupAlert && backup.ageDays !== null
      ? `Poslední záloha ${formatDaysAgo(backup.ageDays)}`
      : null;

  const modules = [
    {
      to: '/faktury',
      title: 'Faktury',
      description: 'Vystavujte faktury, posílejte je e-mailem a sledujte, co je zaplacené.',
      icon: FileText,
      accent: 'primary',
      context: unpaidContext,
    },
    {
      to: '/finance',
      title: 'Finance',
      description: 'Měsíční fakturované částky, hodiny a kalkulačka povinných výdajů.',
      icon: Wallet,
      accent: 'gold',
      context: null,
    },
    {
      to: '/vyuka',
      title: 'Výuka',
      description: 'Zapisujte odučené lekce a sledujte zbývající hodiny studentů.',
      icon: BookOpenCheck,
      accent: 'green',
      context: attendanceContext,
    },
    {
      to: '/studenti',
      title: 'Studenti',
      description: 'Karty studentů, jejich stav, kontakt a historie výuky.',
      icon: GraduationCap,
      accent: 'info',
      context: studentsContext,
    },
    {
      to: '/odberatele',
      title: 'Odběratelé',
      description: 'Kdo faktury hradí, včetně výchozích údajů pro nové faktury.',
      icon: UsersRound,
      accent: 'primary',
      context: null,
    },
    {
      to: '/nastaveni',
      title: 'Nastavení',
      description: 'Údaje dodavatele, číslování faktur, Gmail a záloha dat.',
      icon: Settings,
      accent: 'neutral',
      context: backupContext,
    },
  ];

  return (
    <div className="home-page">
      <section className="home-hero" aria-labelledby="home-title">
        <div className="home-hero-copy">
          <p className="eyebrow">Přehled</p>
          <h1 className="page-title home-title" id="home-title">
            Dobrý den
          </h1>
          <p className="home-date">{formatLongDateCs(now)}</p>
          <p className="home-lead">
            Vyberte si, kam chcete pokračovat. Přehled vychází z dat uložených v tomto prohlížeči.
          </p>
          <div className="actions-row home-actions">
            <Link to="/faktury/nova" className="btn btn-primary btn-lg">
              <FilePlus2 size={19} aria-hidden="true" />
              Nová faktura
            </Link>
            <Link to="/vyuka" className="btn btn-secondary btn-lg">
              <BookOpenCheck size={19} aria-hidden="true" />
              Zapsat lekci
            </Link>
          </div>
        </div>
        <div className="home-hero-art" aria-hidden="true">
          <span className="home-hero-art-ring" />
          <ReceiptText size={118} strokeWidth={1.25} />
        </div>
      </section>

      {todoItems.length > 0 ? (
        <section className="home-todo" aria-labelledby="home-todo-title">
          <div className="home-todo-head">
            <span className="home-todo-head-icon" aria-hidden="true">
              <TriangleAlert size={18} />
            </span>
            <h2 className="home-todo-title" id="home-todo-title">
              K vyřízení
            </h2>
          </div>
          <div className="home-todo-grid">
            {todoItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.key}
                  to={item.to}
                  className={`home-todo-item home-todo-item--${item.tone}`}
                  data-testid={`home-todo-${item.key}`}
                >
                  <span className="home-todo-icon" aria-hidden="true">
                    <Icon size={19} />
                  </span>
                  <span className="home-todo-body">
                    <strong>{item.title}</strong>
                    <span className="home-todo-detail">{item.detail}</span>
                  </span>
                  <ArrowRight className="home-todo-arrow" size={18} aria-hidden="true" />
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      <section aria-labelledby="home-modules-title">
        <div className="home-section-head">
          <div>
            <h2 className="home-section-title" id="home-modules-title">
              Kam pokračovat
            </h2>
            <p className="home-section-subtitle">Šest částí aplikace – vše na jednom místě.</p>
          </div>
        </div>
        <div className="home-module-grid">
          {modules.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`home-module-card home-module-card--${item.accent}`}
                data-testid={`home-module-${item.to.slice(1)}`}
              >
                <span className="home-module-top">
                  <span className="home-module-icon" aria-hidden="true">
                    <Icon size={24} />
                  </span>
                  <ArrowRight className="home-module-arrow" size={20} aria-hidden="true" />
                </span>
                <h3 className="home-module-title">{item.title}</h3>
                <p className="home-module-desc">{item.description}</p>
                {item.context ? <span className="home-module-context">{item.context}</span> : null}
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
