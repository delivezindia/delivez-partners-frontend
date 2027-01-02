import { useAuth } from './auth-store';
import { apiUrl } from './config';

// Mirrors the server error contract (plan §13.1).
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Sends an Idempotency-Key; pass the same key when retrying the same user action. */
  idempotencyKey?: string;
}

let refreshing: Promise<boolean> | null = null;

// One refresh at a time across every open tab (Web Locks), and none when another tab has just done it. The refresh
// token is single-use: a second tab sending the one the first tab already swapped would be refused and log everyone
// out. Only a refusal (401) ends the session; a server or network hiccup keeps it for the next try.
const withRefreshLock = (fn: () => Promise<boolean>): Promise<boolean> =>
  typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('dz-partners-auth-refresh', fn).then((v) => v) : fn();
function refreshSession(failedToken: string): Promise<boolean> {
  refreshing ??= withRefreshLock(async () => {
    await useAuth.persist.rehydrate(); // whatever another tab stored meanwhile
    const { accessToken, refreshToken, setSession, clear } = useAuth.getState();
    if (!refreshToken) return false;
    if (accessToken && accessToken !== failedToken) return true; // another tab refreshed: use its token
    const res = await fetch(apiUrl('/v1/auth/refresh'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken }) });
    if (res.ok) {
      setSession(await res.json());
      return true;
    }
    if (res.status === 401) clear();
    return false;
  }).finally(() => {
    refreshing = null;
  });
  return refreshing;
}
// Signing in, refreshing or signing out in one tab applies to every open tab.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key === 'dz-partners-auth') void useAuth.persist.rehydrate();
  });

export async function api<T>(path: string, opts: RequestOptions = {}, retried = false): Promise<T> {
  const { accessToken } = useAuth.getState();
  const res = await fetch(apiUrl(`/v1${path}`), {
    method: opts.method ?? 'GET',
    headers: {
      'content-type': 'application/json',
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      ...(opts.idempotencyKey ? { 'idempotency-key': opts.idempotencyKey } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });

  if (res.status === 401 && !retried && accessToken && (await refreshSession(accessToken))) {
    return api<T>(path, opts, true);
  }
  if (res.status === 204) return undefined as T;

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = data?.error ?? {};
    // Refused after a refresh, or nothing to refresh with: the session is over. (A failed refresh has cleared it already.)
    if (res.status === 401 && (retried || !useAuth.getState().refreshToken)) useAuth.getState().clear();
    throw new ApiError(res.status, err.code ?? 'HTTP_ERROR', err.message ?? 'Something went wrong', err.details);
  }
  return data as T;
}

export const newIdempotencyKey = () => crypto.randomUUID();
