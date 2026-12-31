import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  BookOpenCheck,
  Cloud,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Menu,
  Receipt,
  Settings,
  UsersRound,
  Wallet,
  X,
} from 'lucide-react';
import { APP_VERSION } from '../domain/constants';
import { ToastProvider } from '../components/Toast';

const NAV_ITEMS = [
  { to: '/', label: 'Přehled', icon: LayoutDashboard },
  { to: '/faktury', label: 'Faktury', icon: FileText },
  { to: '/finance', label: 'Finance', icon: Wallet },
  { to: '/vyuka', label: 'Výuka', icon: BookOpenCheck },
  { to: '/studenti', label: 'Studenti', icon: GraduationCap },
  { to: '/odberatele', label: 'Odběratelé', icon: UsersRound },
  { to: '/nastaveni', label: 'Nastavení', icon: Settings },
] as const;

export function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  return (
    <ToastProvider>
      <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Přeskočit na obsah
      </a>

      <header className="mobile-bar">
        <button
          type="button"
          className="icon-btn mobile-menu-btn"
          aria-label={menuOpen ? 'Zavřít menu' : 'Otevřít menu'}
          aria-controls="app-sidebar"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
        <Link to="/" className="brand brand-mobile" onClick={closeMenu}>
          <span className="brand-mark" aria-hidden="true">
            <Receipt size={19} />
          </span>
          <span className="brand-text">
            <span className="brand-name">Faktury</span>
            <span className="brand-sub">Adéla · angličtina</span>
          </span>
        </Link>
      </header>

      <aside id="app-sidebar" className={`sidebar${menuOpen ? ' sidebar-open' : ''}`}>
        <Link to="/" className="brand" onClick={closeMenu}>
          <span className="brand-mark" aria-hidden="true">
            <Receipt size={22} />
          </span>
          <span className="brand-text">
            <span className="brand-name">Faktury</span>
            <span className="brand-sub">Adéla · angličtina</span>
          </span>
        </Link>

        <nav className="nav" aria-label="Hlavní navigace">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                onClick={closeMenu}
              >
                <Icon size={19} aria-hidden="true" />
                {item.label}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-foot">
          <p className="sidebar-note">
            <Cloud size={15} aria-hidden="true" />
            <span>Data jsou uložená jen v tomto prohlížeči. Odesílání e-mailů vyžaduje internet.</span>
          </p>
          <p className="sidebar-version">Verze {APP_VERSION}</p>
        </div>
      </aside>

      {menuOpen ? (
        <button type="button" className="sidebar-backdrop" aria-label="Zavřít menu" onClick={closeMenu} />
      ) : null}

        <main className="app-main" id="main-content">
          <Outlet />
        </main>
      </div>
    </ToastProvider>
  );
}
