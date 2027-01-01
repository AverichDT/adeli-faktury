import { createBrowserRouter } from 'react-router-dom';
import { AppLayout } from './app/AppLayout';
import { NotFoundPage, RouteErrorPage } from './app/RoutePages';
import { VyukaPage } from './features/attendance/VyukaPage';
import { FinancePage } from './features/finance/FinancePage';
import { HomePage } from './features/home/HomePage';
import { InvoiceDetailPage } from './features/invoices/InvoiceDetailPage';
import { InvoiceEditorPage } from './features/invoices/InvoiceEditorPage';
import { InvoicesPage } from './features/invoices/InvoicesPage';
import { PayerDetailPage } from './features/payers/PayerDetailPage';
import { PayerFormPage } from './features/payers/PayerFormPage';
import { PayersPage } from './features/payers/PayersPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { StudentDetailPage } from './features/students/StudentDetailPage';
import { StudentFormPage } from './features/students/StudentFormPage';
import { StudentsPage } from './features/students/StudentsPage';

/**
 * Vite's `BASE_URL` is `/` for local builds and `/<repository>/` on GitHub
 * Pages. React Router expects the basename without a trailing slash (or `/`).
 */
const basename = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/';

export const router = createBrowserRouter(
  [
    {
      path: '/',
      element: <AppLayout />,
      errorElement: <RouteErrorPage />,
      children: [
        { index: true, element: <HomePage /> },
        { path: 'faktury', element: <InvoicesPage /> },
        { path: 'faktury/nova', element: <InvoiceEditorPage /> },
        { path: 'faktury/:id', element: <InvoiceDetailPage /> },
        { path: 'faktury/:id/upravit', element: <InvoiceEditorPage /> },
        { path: 'finance', element: <FinancePage /> },
        { path: 'vyuka', element: <VyukaPage /> },
        { path: 'studenti', element: <StudentsPage /> },
        { path: 'studenti/novy', element: <StudentFormPage /> },
        { path: 'studenti/:id', element: <StudentDetailPage /> },
        { path: 'studenti/:id/upravit', element: <StudentFormPage /> },
        { path: 'odberatele', element: <PayersPage /> },
        { path: 'odberatele/novy', element: <PayerFormPage /> },
        { path: 'odberatele/:id', element: <PayerDetailPage /> },
        { path: 'odberatele/:id/upravit', element: <PayerFormPage /> },
        { path: 'nastaveni', element: <SettingsPage /> },
        { path: '*', element: <NotFoundPage /> },
      ],
    },
  ],
  { basename },
);
