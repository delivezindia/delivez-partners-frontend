import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { ADMIN, LOCAL, OWNER_PHONE, FOUNDER_PHONE, PARTNERS, STORE_NAME, STORE_SLUG, call, freshPhone, setOpen, signIn } from './api';

// The whole order journey, the way people use it:
//   customer signs up, adds a dish, adds an address, pays (test gateway)  →  customer app
//   the shop accepts, prepares, marks it ready                             →  partner app
//   operations give it to a driver and see it on the board                 →  admin console
//   the rider goes to the shop; the shop hands it over with the rider code →  rider API + partner app
//   the rider delivers with the customer's code; the customer sees it      →  rider API + customer app
// Riders use a phone app, so their steps go through the same API the app calls.

test.describe.configure({ mode: 'serial' });

const AUTH_DIR = join(__dirname, '..', '.auth');

let founder: string; // admin token
let owner: string; // shop owner token
let storeId: string;
let store: { lat: number; lng: number };
let restoreTimings: { dayOfWeek: number; opensAt: string; closesAt: string }[] | null = null;

let customer: Page;
let shop: Page; // partner app, signed in as the shop owner
let ops: Page; // admin console, signed in as the Founder
let orderNo = '';
let orderId = '';

/** Signs in on a web app's own login screen, reading the development code it shows. */
async function uiSignIn(page: Page, phone: string) {
  const form = page.locator('form').filter({ visible: true });
  await form.locator('input[type=tel], input[inputmode=numeric], input[placeholder="98450 12345"]').first().fill(phone.replace(/^\+91/, ''));
  await form.getByRole('button', { name: /get otp|send otp|continue/i }).click();
  const code = (await page.getByText(/dev mode/i).filter({ hasText: /\d{6}/ }).first().innerText()).match(/\d{6}/)![0];
  // One box (customer app, admin console) or six boxes that move along as you type (partner app).
  await page.locator('form').filter({ visible: true }).locator('input:visible').first().click();
  await page.keyboard.type(code);
  const verify = page.locator('form').filter({ visible: true }).getByRole('button', { name: /verify|log in/i });
  if (await verify.isEnabled().catch(() => false)) await verify.click().catch(() => {}); // some screens submit on the 6th digit
}

async function newPage(browser: Browser, init?: () => void) {
  const ctx = await browser.newContext();
  if (init) await ctx.addInitScript(init);
  return ctx.newPage();
}

/** A status tab on the partner app's Orders screen ("New 2", "Preparing 16"…), not the "New order" button. */
const tab = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}( \\d+)?$`) }).or(page.getByRole('tab', { name: new RegExp(`^${name}`) })).first();

/**
 * A staff member's signed-in page. Login codes are limited to 5 an hour per number, so the session is kept in
 * e2e/.auth/ and refreshed on the next run; only a missing or dead session signs in again on the app's own screen.
 * (CI starts with no .auth folder, so it always signs in on screen.)
 */
async function staffPage(browser: Browser, origin: string, key: string, phone: string): Promise<{ page: Page; token: string }> {
  const file = join(AUTH_DIR, key + '.json');
  const page = await newPage(browser);
  await page.goto(origin + '/login');
  const saved = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  let state: any = null;
  if (saved?.refreshToken) {
    const fresh = await call<any>('POST', '/auth/refresh', undefined, { refreshToken: saved.refreshToken }).catch(() => null);
    if (fresh?.accessToken) state = { ...saved, ...fresh };
  }
  if (state) {
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, JSON.stringify({ state, version: 0 })]);
  } else {
    await uiSignIn(page, phone);
    await expect.poll(() => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}')?.state?.accessToken ?? '', key)).not.toBe('');
    state = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).state, key);
  }
  mkdirSync(AUTH_DIR, { recursive: true });
  writeFileSync(file, JSON.stringify(state));
  return { page, token: state.accessToken };
}

test.beforeAll(async ({ browser }) => {
  ({ page: shop, token: owner } = await staffPage(browser, PARTNERS, 'dz-partners-auth', OWNER_PHONE));
  ({ page: ops, token: founder } = await staffPage(browser, ADMIN, 'dz-admin-auth', FOUNDER_PHONE));

  const s = await call<{ store: { id: string; lat: number; lng: number; open: boolean } }>('GET', `/local/stores/${STORE_SLUG}`);
  storeId = s.store.id;
  store = s.store;
  // The seeded shop keeps 10:00–23:00 (India). Outside those hours open it all day for the run, and put the hours back after.
  if (!s.store.open) {
    const settings = await call<any>('GET', `/partners/stores/${storeId}/settings`, owner);
    restoreTimings = (settings.timings ?? settings.store?.timings ?? []).filter((t: any) => !t.isClosed).map((t: any) => ({ dayOfWeek: t.dayOfWeek, opensAt: t.opensAt, closesAt: t.closesAt }));
    await call('PUT', `/partners/stores/${storeId}/timings`, owner, { timings: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dayOfWeek: d, opensAt: '00:00', closesAt: '23:59' })) });
    await setOpen(owner, storeId, 'OPEN');
  }
});

test.afterAll(async () => {
  if (!restoreTimings) return;
  if (restoreTimings.length) await call('PUT', `/partners/stores/${storeId}/timings`, owner, { timings: restoreTimings });
  await setOpen(owner, storeId, 'CLOSED');
});

test('a customer signs up, orders and pays', async ({ browser }) => {
  // Google Maps isn't available in tests: start with a delivery point in Indiranagar, near the shop.
  customer = await newPage(browser, () => {
    if (!localStorage.getItem('dz-local-location'))
      localStorage.setItem('dz-local-location', JSON.stringify({ state: { at: { lat: 12.9716, lng: 77.6412, title: 'Indiranagar', line: 'Indiranagar, Bengaluru' } }, version: 0 }));
  });
  const c = customer;

  await c.goto(`${LOCAL}/signup`);
  await c.locator('input[autocomplete=name]').fill('Journey Test');
  await c.locator('input[type=checkbox]').check();
  await uiSignIn(c, freshPhone());
  await expect(c).toHaveURL(/\/shops/);

  await c.goto(`${LOCAL}/s/${STORE_SLUG}`);
  await expect(c.getByRole('heading', { name: STORE_NAME })).toBeVisible();
  await c.locator('button', { hasText: /^add$/i }).first().click();
  await c.getByText('View cart').click();
  await expect(c).toHaveURL(/\/cart/);

  // First visit: the data-protection consent.
  const consent = c.getByRole('dialog', { name: /Consent to providing personal information/ });
  if (await consent.waitFor({ timeout: 8_000 }).then(() => true, () => false)) {
    await consent.getByRole('checkbox', { name: 'Agree to all' }).check();
    await consent.getByRole('button', { name: 'I Agree and Consent' }).click();
    await expect(consent).toBeHidden();
  }

  await c.getByRole('link', { name: 'Add', exact: true }).click();
  await expect(c).toHaveURL(/\/addresses\/new/);
  await c.getByPlaceholder('e.g. Flat 302, Lake View Apartments').fill('Flat 1, Test Residency');
  await c.locator('label', { hasText: /Street and area/ }).locator('input').fill('100 Feet Road, Indiranagar');
  await c.locator('label', { hasText: /PIN code/ }).locator('input').fill('560038');
  await c.locator('label', { hasText: /^City/ }).locator('input').fill('Bengaluru');
  await c.locator('label', { hasText: /^State/ }).locator('input').fill('Karnataka');
  await c.getByRole('button', { name: 'Save address' }).click();
  await expect(c).toHaveURL(/\/cart/);

  await c.getByRole('button', { name: /& place order/ }).click();
  // The test payment page (PAYMENT_GATEWAY=dummy): no real money.
  await expect(c.getByText('TEST PAYMENT')).toBeVisible();
  orderNo = (await c.getByText(/Order DEL-\d+/).innerText()).match(/DEL-\d+/)![0];
  await c.getByRole('button', { name: /^Pay ₹/ }).click();
  await expect(c).toHaveURL(/\/orders\/[0-9a-f-]{36}/);
  orderId = c.url().match(/orders\/([0-9a-f-]{36})/)![1];
  await expect(c.getByText(orderNo, { exact: false }).filter({ visible: true }).first()).toBeVisible();
  await expect(c.getByText('Waiting for the shop to confirm').first()).toBeVisible();
});

test('the shop accepts, prepares and marks it ready', async () => {
  const s = shop;
  const status = async () => (await call<any>('GET', `/partners/stores/${storeId}/orders/${orderId}`, owner)).status as string;
  await s.goto(`${PARTNERS}/stores/${storeId}/orders`);
  const card = () => s.locator('article, li, [data-order]').filter({ hasText: orderNo }).filter({ visible: true }).first();

  // New tab: accept (a shop with auto-accept on skips this).
  if ((await status()) === 'PLACED') {
    await tab(s, 'New').click();
    await card().getByRole('button', { name: /^Accept/ }).click();
    const confirm = s.getByRole('dialog').getByRole('button', { name: /^Accept/ });
    if (await confirm.isVisible().catch(() => false)) await confirm.click();
    await expect.poll(status).not.toBe('PLACED');
  }

  // Preparing tab: mark it ready.
  await tab(s, 'Preparing').click();
  await expect(card()).toBeVisible();
  const start = card().getByRole('button', { name: 'Start preparing' });
  if (await start.isVisible().catch(() => false)) await start.click();
  await card().getByRole('button', { name: /ready/i }).first().click();
  // The packing checklist: items in the bag, bag sealed, bill inside.
  const sure = s.getByRole('dialog', { name: new RegExp(`${orderNo} ready`) });
  if (await sure.waitFor({ timeout: 5_000 }).then(() => true, () => false)) {
    for (const box of await sure.getByRole('checkbox').all()) await box.check();
    await sure.getByRole('button', { name: /order ready/i }).click();
  }
  await expect.poll(status).toMatch(/READY/);
});

let rider: string;
let riderCode = '';
let taskId = '';

test('operations give it to a driver', async () => {
  const sim = await call<{ riders: { id: string; code: string; name: string; phone: string }[] }>('POST', '/dev/dispatch/riders', founder, { storeId, count: 1, radiusKm: 1 });
  const r = sim.riders[0];
  riderCode = r.code;
  rider = await signIn(`+91${r.phone}`, 'RIDER');

  const list = await call<any>('GET', `/admin/dispatch/tasks?tab=UNASSIGNED&search=${orderNo}`, founder);
  const row = (list.items ?? list.tasks ?? list.rows ?? [])[0];
  expect(row, `${orderNo} is waiting for a driver`).toBeTruthy();
  taskId = row.taskId ?? row.id;
  await call('POST', `/admin/dispatch/tasks/${taskId}/assign`, founder, { riderId: r.id, note: 'Journey test' });

  // The board in the admin console shows the driver on it.
  const a = ops;
  await a.goto(`${ADMIN}/dispatch`);
  await a.getByRole('tab', { name: /assigned/i }).or(a.getByRole('button', { name: /^Assigned/ })).first().click();
  const onBoard = a.getByRole('row').filter({ hasText: orderNo });
  await expect(onBoard).toBeVisible();
  await expect(onBoard).toContainText('Driver assigned');
  await expect(onBoard).toContainText(r.name);
});

test('the rider picks it up with the handover code', async () => {
  await call('POST', `/rider/tasks/${taskId}/status`, rider, { status: 'EN_ROUTE_TO_PICKUP' });
  await call('POST', `/rider/tasks/${taskId}/status`, rider, { status: 'ARRIVED_AT_PICKUP', lat: store.lat, lng: store.lng });

  // At the shop the rider app shows a 4-digit code; the rider reads it out and the counter types it in.
  const task = await call<any>('GET', `/rider/tasks/${taskId}`, rider);
  const handover = String(task.handover?.code ?? task.task?.handover?.code ?? '');
  expect(handover, 'the rider sees a handover code at the shop').toMatch(/^\d{4}$/);

  const s = shop;
  await s.goto(`${PARTNERS}/stores/${storeId}/orders`);
  await tab(s, 'Ready').click();
  const card = s.locator('article, li, [data-order]').filter({ hasText: orderNo }).filter({ visible: true }).first();
  await expect(card).toBeVisible();
  await card.getByLabel(/handover code/i).or(card.getByPlaceholder(/code/i)).first().fill(handover);
  await card.getByRole('button', { name: 'Hand over' }).click();
  await expect.poll(async () => (await call<any>('GET', `/partners/stores/${storeId}/orders/${orderId}`, owner)).status, { message: 'the handover went through' }).not.toBe('READY');

  await customer.reload();
  await expect(customer.getByRole('heading', { name: /on the way/i }).first()).toBeVisible({ timeout: 30_000 });
});

test('the rider delivers with the customer code, and the customer sees it', async () => {
  await call('POST', `/rider/tasks/${taskId}/status`, rider, { status: 'EN_ROUTE_TO_DROP' });
  await call('POST', `/rider/tasks/${taskId}/status`, rider, { status: 'ARRIVED_AT_DROP', lat: 12.9716, lng: 77.6412 });

  // The customer reads the delivery code off their order screen.
  const c = customer;
  await c.reload();
  const box = c.getByText('Share this code with the rider at your door').locator('..');
  const otp = (await box.innerText()).replace(/\D/g, '');
  expect(otp).toMatch(/^\d{4}$/);
  await expect(call('POST', `/rider/tasks/${taskId}/status`, rider, { status: 'DELIVERED', otp: otp === '0000' ? '1111' : '0000' })).rejects.toThrow(/4\d\d/);
  await call('POST', `/rider/tasks/${taskId}/status`, rider, { status: 'DELIVERED', otp });

  await c.reload();
  await expect(c.getByText('Delivered').first()).toBeVisible();
});
