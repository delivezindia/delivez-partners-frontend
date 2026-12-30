import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bike, MapPin, PackageCheck, Receipt, Wallet, type LucideIcon } from 'lucide-react';
import { OrderCard } from './OrderCard';
import { Skeleton } from './ui';
import { VerticalIcon } from './VerticalIcon';
import { rupees } from '../lib/format';
import { useI18n, type MsgKey } from '../lib/i18n';
import { KIND_LABEL, type ShopPage } from '../lib/labels';
import { favouriteShops, orderGroup, orderStats, type OrderFilter } from '../lib/orderGroups';
import { STATUS_LABEL, useOrderPages, type CustomerOrder } from '../lib/orders';
import { useReorder } from '../lib/reorder';
import type { Vertical } from '../lib/types';

/** Older order pages loaded for the numbers (20 orders a page). Past this the counts show "+". */
const STAT_PAGES = 5;

const SECTIONS: (Vertical | ShopPage)[] = ['EAT', 'GROCERY', 'PHARMACY', 'LOCAL_STORES', 'STREET', 'DIAGNOSTICS'];

/**
 * Desktop account dashboard: a greeting with the customer's numbers, orders on their way, recent orders with
 * "Order again", favourite shops and shortcuts to every section. Mounted on wide screens only.
 */
export function AccountOverview({ name }: { name: string | null | undefined }) {
  const { t } = useI18n();
  const orders = useOrderPages();
  const reorder = useReorder();
  const pages = orders.data?.pages.length ?? 0;
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = orders;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && pages < STAT_PAGES) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, pages]);

  const list = useMemo(() => orders.data?.pages.flatMap((p) => p.orders) ?? [], [orders.data]);
  const stats = orderStats(list);
  const live = list.filter((o) => o.status !== 'DRAFT' && orderGroup(o) === 'ACTIVE').slice(0, 4);
  const recent = list.slice(0, 4);
  const favs = favouriteShops(list);
  const more = orders.hasNextPage ? '+' : '';
  const first = name?.trim().split(/\s+/)[0];

  const tiles: { icon: LucideIcon; label: MsgKey; value: string; f: OrderFilter }[] = [
    { icon: Receipt, label: 'lc.me.statOrders', value: `${stats.placed}${more}`, f: 'ALL' },
    { icon: PackageCheck, label: 'lc.me.statDelivered', value: `${stats.delivered}${more}`, f: 'DONE' },
    { icon: Wallet, label: 'lc.me.statSpent', value: `${rupees(stats.spent)}${more}`, f: 'DONE' },
    { icon: Bike, label: 'lc.me.statActive', value: String(stats.live), f: 'ACTIVE' },
  ];

  return (
    <section id="overview" className="scroll-mt-24 space-y-8" data-account-overview>
      <div className="relative overflow-hidden rounded-3xl bg-black p-8 text-white">
        <span className="pointer-events-none absolute -right-16 -top-28 h-56 w-56 rounded-full bg-dz-yellow opacity-90" aria-hidden />
        <span className="pointer-events-none absolute right-40 -top-8 h-16 w-16 rounded-full bg-dz-red" aria-hidden />
        <div className="relative max-w-[70%]">
          <p className="text-sm font-extrabold uppercase tracking-wide text-dz-yellow">{t('lc.me.overview')}</p>
          <h2 className="mt-1 text-4xl" data-greeting>
            {first ? t('lc.me.hi', { name: first }) : t('lc.me.hiThere')}
          </h2>
          <p className="mt-2 text-neutral-300">{t('lc.me.sub')}</p>
        </div>
        <div className="relative mt-8 grid grid-cols-4 gap-3">
          {tiles.map(({ icon: Icon, label, value, f }) => (
            <Link
              key={label}
              to={f === 'ALL' ? '/orders' : `/orders?f=${f}`}
              className="group rounded-2xl bg-white/10 p-4 ring-1 ring-white/10 backdrop-blur transition hover:-translate-y-0.5 hover:bg-white hover:text-black"
              data-stat={label}
            >
              <Icon className="h-5 w-5 text-dz-yellow transition group-hover:text-dz-red" aria-hidden />
              <span className="mt-3 block text-3xl font-black tabular-nums">{orders.isLoading ? '–' : value}</span>
              <span className="mt-0.5 block text-sm text-neutral-300 group-hover:text-ink-2">{t(label)}</span>
            </Link>
          ))}
        </div>
      </div>

      {live.length > 0 && (
        <div data-live-orders>
          <h2 className="mb-3 flex items-center gap-2 text-2xl">
            <span className="relative flex h-3 w-3" aria-hidden>
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-dz-red opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-dz-red" />
            </span>
            {t('lc.me.live')}
          </h2>
          <div className="grid grid-cols-2 gap-4">
            {live.map((o) => (
              <LiveCard key={o.id} o={o} />
            ))}
          </div>
        </div>
      )}

      <div>
        <div className="mb-3 flex items-end justify-between">
          <h2 className="text-2xl">{t('lc.me.recent')}</h2>
          {list.length > 0 && (
            <Link to="/orders" className="inline-flex items-center gap-1 text-sm font-extrabold text-dz-red hover:underline" data-see-all>
              {t('lc.me.seeAll')} <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          )}
        </div>
        {orders.isLoading && (
          <div className="grid grid-cols-2 gap-4">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-36" />
            ))}
          </div>
        )}
        {!orders.isLoading && list.length === 0 && <p className="rounded-2xl bg-white p-6 text-ink-2 ring-1 ring-line">{t('lc.me.firstOrder')}</p>}
        <div className="grid grid-cols-2 gap-4">
          {recent.map((o) => (
            <OrderCard key={o.id} o={o} reorder={reorder} />
          ))}
        </div>
      </div>

      <div className={`grid gap-6 ${favs.length ? 'grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]' : 'grid-cols-1'}`}>
        {favs.length > 0 && (
          <div className="rounded-2xl bg-white p-5 ring-1 ring-line" data-favourite-shops>
            <h2 className="text-xl">{t('lc.me.favs')}</h2>
            <ul className="mt-3 space-y-1">
              {favs.map(({ store, count }) => (
                <li key={store.id}>
                  <Link to={`/s/${store.slug ?? store.id}`} className="group flex items-center gap-3 rounded-xl p-2 transition hover:bg-soft">
                    <VerticalIcon v={store.vertical} />
                    <span className="min-w-0 flex-1">
                      <b className="block truncate">{store.name}</b>
                      <span className="text-sm text-ink-2">{count === 1 ? t('lc.me.favOnce') : t('lc.me.favMany', { n: count })}</span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-ink-3 transition group-hover:translate-x-0.5 group-hover:text-ink" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="rounded-2xl bg-white p-5 ring-1 ring-line" data-shop-sections>
          <h2 className="text-xl">{t('lc.me.shopBy')}</h2>
          <div className={`mt-3 grid gap-3 ${favs.length ? 'grid-cols-3' : 'grid-cols-6'}`}>
            {SECTIONS.map((k) => (
              <Link key={k} to={`/shops?v=${k}`} className="group flex flex-col items-center gap-2 rounded-2xl p-3 text-center ring-1 ring-line transition hover:-translate-y-0.5 hover:ring-black" data-section={k}>
                <VerticalIcon v={k} size="lg" className="transition group-hover:scale-105" />
                <span className="text-sm font-extrabold">{t(KIND_LABEL[k])}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/** An order on its way: where it is and a big Track button. */
function LiveCard({ o }: { o: CustomerOrder }) {
  const { t, locale } = useI18n();
  const eta = o.etaAt ? new Date(o.etaAt).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : null;
  return (
    <Link to={`/orders/${o.id}`} className="group flex items-center gap-4 rounded-2xl bg-white p-5 ring-2 ring-dz-yellow transition hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(0,0,0,0.08)]" data-live-order={o.id}>
      <VerticalIcon v={o.store.vertical} size="lg" />
      <span className="min-w-0 flex-1">
        <b className="block truncate text-lg">{o.store.name}</b>
        <span className="block font-semibold">{t(STATUS_LABEL[o.status])}</span>
        {eta && <span className="block text-sm text-ink-2">{t('lc.ord.arrivesBy', { time: eta })}</span>}
      </span>
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-dz-yellow px-4 py-2.5 text-sm font-extrabold text-black transition group-hover:bg-dz-yellow-strong">
        <MapPin className="h-4 w-4" aria-hidden /> {t('lc.me.track')}
      </span>
    </Link>
  );
}
