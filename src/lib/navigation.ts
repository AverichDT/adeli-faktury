import { useSearchParams } from 'react-router-dom';

/** Returns the internal return path from ?navrat=… only when it is safe to use. */
export function useSafeReturnPath(): string | null {
  const [searchParams] = useSearchParams();
  const raw = searchParams.get('navrat');
  if (!raw) return null;
  if (!raw.startsWith('/') || raw.startsWith('//')) return null;
  return raw;
}
