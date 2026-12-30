import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, FlaskConical, Receipt, Search, X } from 'lucide-react';
import { AppHeader } from '../components/AppHeader';
import { OrderCard } from '../components/OrderCard';
import { Button, Skeleton } from '../components/ui';
import { VerticalIcon } from '../components/VerticalIcon';
import { useI18n } from '../lib/i18n';
import { LAB_STATUS, useLabBookings } from '../lib/labs';
import { FILTER_LABEL, ORDER_FILTERS, filterOf, matchesSearch, orderGroup, type OrderFilter } from '../lib/orderGroups';
import { useOrderPages } from '../lib/orders';
import { useReorder } from '../lib/reorder';

// Order history (ongoing first — they're newest) and lab test bookings. Wide screens: the site header, filters,
// search and a two-column grid; phones keep the single list.
export default function Orders() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'labs' ? 'labs' : 'orders';
  const pick = (k: 'orders' | 'labs') => setParams(k === 'labs' ? { tab: 'labs' } : {}, { replace: true });
  const tabs = [
    ['orders', t('lc.ord.tabOrders')],
    ['labs', t('lc.ord.tabLabs')],
  ] as const;
  return (
    <div className="min-h-screen bg-soft pb-12">
      <div className="hidden lg:contents">
        <AppHeader wide="xl" />
      </div>
      <header className="sticky top-0 z-30 border-b border-line bg-white px-4 pt-3 lg:hidden">
        <div className="flex items-center gap-3">
          <Link to="/shops" className="grid h-10 w-10 place-items-center rounded-full hover:bg-soft" aria-label={t('lc.back')}>
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h1 className="text-2xl">{t('lc.ord.all')}</h1>
        </div>
        <nav className="mx-auto mt-2 flex max-w-xl gap-1" role="tablist">
          {tabs.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => pick(k)} className={`flex-1 border-b-[3px] pb-2.5 pt-1 text-sm font-extrabold ${tab === k ? 'border-dz-red text-ink' : 'border-transparent text-ink-3'}`}>
              {label}
            </button>
          ))}
        </nav>
      </header>

      <div className="mx-auto hidden max-w-[1320px] items-end justify-between gap-6 px-6 pb-2 pt-8 lg:flex">
        <div>
          <Link to="/account" className="inline-flex items-center gap-1.5 text-sm font-bold text-ink-2 hover:text-ink">
            <ArrowLeft className="h-4 w-4" aria-hidden /> {t('lc.acc.title')}
          </Link>
          <h1 className="mt-1 text-4xl">{t('lc.ord.all')}</h1>
        </div>
        <nav className="flex gap-1 rounded-xl bg-white p-1 ring-1 ring-line" role="tablist" aria-label={t('lc.ord.all')}>
          {tabs.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => pick(k)} className={`rounded-lg px-5 py-2 text-sm font-extrabold transition ${tab === k ? 'bg-black text-white' : 'text-ink-2 hover:bg-soft'}`}>
              {label}
            </button>
          ))}
        </nav>
      </div>

      <main className="mx-auto max-w-xl space-y-3 px-4 pt-4 lg:max-w-[1320px] lg:px-6">{tab === 'labs' ? <LabList /> : <OrderList />}</main>
    </div>
  );
}

function OrderList() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const filter = filterOf(params.get('f'));
  const [query, setQuery] = useState('');
  const orders = useOrderPages();
  const reorder = useReorder();
  const list = useMemo(() => orders.data?.pages.flatMap((p) => p.orders) ?? [], [orders.data]);
  const counts = useMemo(() => {
    const c: Record<OrderFilter, number> = { ALL: list.length, ACTIVE: 0, DONE: 0, ENDED: 0 };
    for (const o of list) c[orderGroup(o)] += 1;
    return c;
  }, [list]);
  const shown = list.filter((o) => (filter === 'ALL' || orderGroup(o) === filter) && matchesSearch(o, query));
  const setFilter = (f: OrderFilter) => setParams(f === 'ALL' ? {} : { f }, { replace: true });
  // More orders may be on older pages: the counts say "20+" until all are loaded.
  const more = orders.hasNextPage ? '+' : '';

  return (
    <>
      {list.length > 0 && (
        <div className="hidden items-center gap-3 pb-2 lg:flex" data-order-filters>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('lc.ord.all')}>
            {ORDER_FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-extrabold ring-1 transition ${filter === f ? 'bg-black text-white ring-black' : 'bg-white text-ink ring-line hover:ring-black'}`}
                data-filter={f}
              >
                {t(FILTER_LABEL[f])}
                <span className={`rounded-full px-1.5 text-xs ${filter === f ? 'bg-white/20' : 'bg-soft text-ink-2'}`}>
                  {counts[f]}
                  {more}
                </span>
              </button>
            ))}
          </div>
          <label className="relative ml-auto w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('lc.ord.search')}
              aria-label={t('lc.ord.search')}
              className="h-11 w-full rounded-xl bg-white pl-9 pr-9 text-sm ring-1 ring-line outline-none focus:ring-2 focus:ring-black"
              data-order-search
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full hover:bg-soft" aria-label={t('lc.dash.clear')}>
                <X className="h-4 w-4" />
              </button>
            )}
          </label>
        </div>
      )}
      {orders.isLoading && (
        <div className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className={`h-24 lg:h-36 ${i > 2 ? 'hidden lg:block' : ''}`} />
          ))}
        </div>
      )}
      {!orders.isLoading && list.length === 0 && (
        <div className="rounded-2xl bg-white p-10 text-center ring-1 ring-line">
          <Receipt className="mx-auto h-10 w-10 text-ink-3" aria-hidden />
          <p className="mt-3 font-bold">{t('lc.ord.none')}</p>
          <Link to="/shops" className="mt-3 inline-block font-bold text-dz-red underline">
            {t('lc.cart.browse')}
          </Link>
        </div>
      )}
      {list.length > 0 && shown.length === 0 && (
        <div className="rounded-2xl bg-white p-10 text-center ring-1 ring-line" data-no-match>
          <Search className="mx-auto h-10 w-10 text-ink-3" aria-hidden />
          <p className="mt-3 font-bold">{t('lc.ord.noMatch')}</p>
        </div>
      )}
      <div className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">
        {shown.map((o) => (
          <OrderCard key={o.id} o={o} reorder={reorder} />
        ))}
      </div>
      {orders.hasNextPage && (
        <Button variant="ghost" className="w-full lg:mx-auto lg:flex lg:w-auto lg:min-w-80" disabled={orders.isFetchingNextPage} onClick={() => void orders.fetchNextPage()} data-older-orders>
          {t('lc.ord.older')}
        </Button>
      )}
    </>
  );
}

function LabList() {
  const { t, locale } = useI18n();
  const q = useLabBookings();
  const list = q.data?.bookings ?? [];
  return (
    <>
      {q.isLoading && [0, 1].map((i) => <Skeleton key={i} className="h-24" />)}
      {!q.isLoading && list.length === 0 && (
        <div className="rounded-2xl bg-white p-10 text-center ring-1 ring-line">
          <FlaskConical className="mx-auto h-10 w-10 text-ink-3" aria-hidden />
          <p className="mt-3 font-bold">{t('lc.lb.none')}</p>
          <Link to="/shops?v=DIAGNOSTICS" className="mt-3 inline-block font-bold text-dz-red underline">
            {t('lc.lb.find')}
          </Link>
        </div>
      )}
      <div className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">
        {list.map((b) => (
          <Link key={b.id} to={`/bookings/${b.id}`} className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-line transition hover:ring-black lg:hover:-translate-y-0.5 lg:hover:shadow-[0_14px_30px_rgba(0,0,0,0.08)]">
            <VerticalIcon v="DIAGNOSTICS" className="hidden lg:grid" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <b className="truncate">{b.lab.name}</b>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold ${b.status === 'REPORT_READY' ? 'bg-dz-green-soft text-dz-green' : b.active ? 'bg-dz-yellow text-black' : 'bg-dz-red-soft text-dz-red'}`}>{t(LAB_STATUS[b.status])}</span>
              </div>
              <p className="mt-0.5 truncate text-sm text-ink-2">{b.tests.map((x) => x.name).join(', ')}</p>
              <p className="mt-0.5 text-xs text-ink-3">
                {new Date(b.slotStart).toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })} · {b.collectionType === 'HOME' ? t('lc.lb.home') : t('lc.lb.walkIn')}
              </p>
            </div>
            <ChevronRight className="h-5 w-5 shrink-0 text-ink-3" aria-hidden />
          </Link>
        ))}
      </div>
    </>
  );
}
