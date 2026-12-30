import { Link, useRouteError } from 'react-router-dom';
import { CircleAlert, Search } from 'lucide-react';
import { EmptyState } from '../components/ui';

export function NotFoundPage() {
  return (
    <EmptyState
      icon={<Search size={30} />}
      title="Stránka nebyla nalezena"
      description="Adresa, kterou jste otevřeli, v aplikaci neexistuje. Zkuste to prosím z hlavní nabídky."
      action={
        <Link to="/faktury" className="btn btn-primary">
          Přejít na faktury
        </Link>
      }
    />
  );
}

/** Last-resort error screen for unexpected rendering errors. */
export function RouteErrorPage() {
  const error = useRouteError();
  const detail =
    error instanceof Error
      ? error.message
      : 'Došlo k neočekávané chybě při zobrazení stránky.';
  return (
    <div className="route-error">
      <div className="empty-state">
        <div className="empty-icon" aria-hidden="true">
          <CircleAlert size={30} />
        </div>
        <h1 className="empty-title">Něco se pokazilo</h1>
        <p className="empty-description">
          Stránku se nepodařilo zobrazit. Zkuste ji prosím načíst znovu. Vaše uložená data v tomto prohlížeči
          zůstávají nedotčená.
        </p>
        <p className="route-error-detail">{detail}</p>
        <div className="empty-action">
          <Link to="/faktury" className="btn btn-primary">
            Zpět na faktury
          </Link>
        </div>
      </div>
    </div>
  );
}
