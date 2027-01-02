// Small API client for the journey: sign-ins with the on-screen dev code, and the steps a rider takes in the app.
export const API = process.env.E2E_API ?? 'http://localhost:4000';
export const LOCAL = process.env.E2E_LOCAL ?? 'http://localhost:5175';
export const PARTNERS = process.env.E2E_PARTNERS ?? 'http://localhost:5173';
export const ADMIN = process.env.E2E_ADMIN ?? 'http://localhost:5174';

// Seeded by packages/db/prisma/seed.ts.
export const FOUNDER_PHONE = '+919999900001';
export const OWNER_PHONE = '+919000000001';
export const STORE_SLUG = 'meghana-foods-indiranagar';
export const STORE_NAME = 'Meghana Foods – Indiranagar';

export async function call<T = any>(method: string, path: string, token?: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(`${API}/v1${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : undefined;
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 300)}`);
  return json as T;
}

/** Signs in through the API with the development code the server returns (never a real SMS). */
export async function signIn(phone: string, app: 'ADMIN' | 'PARTNERS' | 'RIDER' | 'LOCAL'): Promise<string> {
  const otp = await call<{ requestId: string; devCode?: string }>('POST', '/auth/otp/request', undefined, { phone });
  if (!otp.devCode) throw new Error('The API is not showing login codes (it must run with NODE_ENV other than production)');
  const s = await call<{ accessToken: string }>('POST', '/auth/otp/verify', undefined, { requestId: otp.requestId, code: otp.devCode, app });
  return s.accessToken;
}

/** A fresh Indian mobile number for this run (10 digits, starts with 7), so every run is a new customer. */
export const freshPhone = () => '7' + String(Date.now()).slice(-6) + String(Math.floor(Math.random() * 1000)).padStart(3, '0');

/** Opens or closes the shop, the owner's Open / Closed switch. */
export const setOpen = (token: string, storeId: string, openState: 'OPEN' | 'CLOSED') =>
  call('PUT', `/partners/stores/${storeId}/open-state`, token, { openState, reason: 'Journey test' }, { 'idempotency-key': crypto.randomUUID() });
