import type { MsgKey } from './i18n';
import type { CustomerOrder } from './orders';

/** The filters on My orders. ACTIVE also holds orders still waiting for payment, so they are easy to find and pay. */
export const ORDER_FILTERS = ['ALL', 'ACTIVE', 'DONE', 'ENDED'] as const;
export type OrderFilter = (typeof ORDER_FILTERS)[number];
export type OrderGroup = Exclude<OrderFilter, 'ALL'>;

export const FILTER_LABEL: Record<OrderFilter, MsgKey> = {
  ALL: 'lc.ord.f.ALL',
  ACTIVE: 'lc.ord.f.ACTIVE',
  DONE: 'lc.ord.f.DONE',
  ENDED: 'lc.ord.f.ENDED',
};

export const filterOf = (s: string | null): OrderFilter => ((ORDER_FILTERS as readonly string[]).includes(s ?? '') ? (s as OrderFilter) : 'ALL');

const DONE: CustomerOrder['status'][] = ['DELIVERED', 'COMPLETED'];

/** Delivered, still going (or waiting for payment), or ended without delivery (cancelled, rejected, failed, refunded). */
export function orderGroup(o: Pick<CustomerOrder, 'status' | 'active'>): OrderGroup {
  if (DONE.includes(o.status)) return 'DONE';
  return o.active ? 'ACTIVE' : 'ENDED';
}

/** Shop name, order number or any item name contains the search words. */
export function matchesSearch(o: CustomerOrder, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return o.store.name.toLowerCase().includes(q) || o.orderNumber.toLowerCase().includes(q) || o.items.some((i) => i.name.toLowerCase().includes(q));
}

/** Numbers for the account overview, from the orders loaded so far. Unpaid drafts are not counted as placed. */
export function orderStats(list: CustomerOrder[]) {
  const placed = list.filter((o) => o.status !== 'DRAFT');
  const done = placed.filter((o) => orderGroup(o) === 'DONE');
  // Items handed back at the door are refunded at once, so they are not money spent.
  const spent = done.reduce((s, o) => s + o.totals.grandTotal - o.returns.reduce((r, x) => r + x.amount, 0), 0);
  return {
    placed: placed.length,
    delivered: done.length,
    spent: Math.max(0, spent),
    live: placed.filter((o) => orderGroup(o) === 'ACTIVE').length,
  };
}

/** Shops ordered from most often (ties: the most recent first), for "Your favourite shops". */
export function favouriteShops(list: CustomerOrder[], max = 3) {
  const byShop = new Map<string, { store: CustomerOrder['store']; count: number; last: string }>();
  for (const o of list) {
    if (o.status === 'DRAFT') continue;
    const s = byShop.get(o.store.id);
    if (s) s.count += 1;
    else byShop.set(o.store.id, { store: o.store, count: 1, last: o.placedAt });
  }
  return [...byShop.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last)).slice(0, max);
}
