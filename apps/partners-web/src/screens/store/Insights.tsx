import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Star, TrendingDown, TrendingUp } from 'lucide-react';
import { api } from '../../lib/api';
import { useI18n, type MsgKey } from '../../lib/i18n';
import { rupees } from '../../lib/onboarding';
import { Chips } from '../../components/form';
import { EmptyState, SkeletonList } from '../../components/feedback';
import { MiniBars, type Bar } from '../../components/MiniBars';
import { OrderRecord, type OrderRecordData } from './OrderRecord';
import { useStoreContext } from './StoreLayout';

type Days = 7 | 30 | 90;
interface Totals { orders: number; sold: number; cancelled: number; rejected: number; missed: number; sales: number; avgOrderValue: number | null }
interface Insights {
  days: Days;
  totals: Totals;
  previous: Totals;
  change: { orders: number | null; sales: number | null; avgOrderValue: number | null };
  completionPct: number | null;
  prep: { avgMinutes: number | null; onTimePct: number | null; timedOrders: number };
  acceptSeconds: number | null;
  fulfilment: { delivery: number; pickup: number };
  daily: { date: string; orders: number; sold: number; sales: number }[];
  hours: { hour: number; orders: number }[];
  topItems: { name: string; qty: number; sales: number }[];
  ratings: { count: number; avg: number | null; stars: { stars: number; count: number }[] };
  record: OrderRecordData;
}

const dayLabel = (date: string, days: Days) =>
  new Date(`${date}T00:00:00+05:30`).toLocaleDateString('en-IN', days === 7 ? { weekday: 'short', day: 'numeric', timeZone: 'Asia/Kolkata' } : { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;

// How the shop did: sales, orders, speed, busy hours and best sellers over the last 7, 30 or 90 days.
export default function Insights() {
  const { storeId } = useStoreContext();
  const { t } = useI18n();
  const [days, setDays] = useState<Days>(7);
  const q = useQuery({ queryKey: ['insights', storeId, days], queryFn: () => api<Insights>(`/partners/stores/${storeId}/insights?days=${days}`) });
  const d = q.data;

  return (
    <div className="space-y-5" data-insights>
      <div>
        <h1 className="text-[clamp(28px,3.5vw,40px)]">{t('tab.insights')}</h1>
        <p className="text-ink-2">{t('in.subtitle')}</p>
      </div>
      <Chips<string> options={(['7', '30', '90'] as const).map((n) => ({ value: n, label: t(`in.days.${n}` as MsgKey) }))} value={[String(days)]} onChange={([n]) => setDays(Number(n) as Days)} />

      {q.isLoading && <SkeletonList rows={4} />}
      {q.isError && <p className="text-dz-red">{t('in.failed')}</p>}
      {d && d.totals.orders === 0 && d.ratings.count === 0 && <EmptyState icon={BarChart3} title={t('in.empty')} body={t('in.emptyBody')} />}
      {d && (d.totals.orders > 0 || d.ratings.count > 0) && (
        <>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile k="sales" label={t('in.sales')} value={rupees(d.totals.sales)} change={d.change.sales} hint={t('in.salesHint')} />
            <Tile k="orders" label={t('in.orders')} value={String(d.totals.orders)} change={d.change.orders} hint={t('in.ordersHint', { n: d.totals.sold })} />
            <Tile k="aov" label={t('in.aov')} value={d.totals.avgOrderValue != null ? rupees(d.totals.avgOrderValue) : '–'} change={d.change.avgOrderValue} />
            <Tile
              k="completion"
              label={t('in.completion')}
              value={d.completionPct != null ? `${d.completionPct}%` : '–'}
              hint={t('in.lost', { c: d.totals.cancelled, r: d.totals.rejected, m: d.totals.missed })}
            />
          </section>

          <OrderRecord r={d.record} storeId={storeId} />

          <Chart title={t('in.daily')} attr="data-daily" bars={d.daily.map((x) => ({ label: dayLabel(x.date, d.days), value: x.sales, tip: [rupees(x.sales), t('in.nOrders', { n: x.orders })] }))} />

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="dz-card space-y-3 p-5" data-speed>
              <h2 className="text-lg font-extrabold">{t('in.speed')}</h2>
              <Row label={t('in.prep')} value={d.prep.avgMinutes != null ? t('in.minutes', { n: d.prep.avgMinutes }) : '–'} />
              <Row label={t('in.onTime')} value={d.prep.onTimePct != null ? `${d.prep.onTimePct}%` : '–'} sub={d.prep.timedOrders ? t('in.ofOrders', { n: d.prep.timedOrders }) : undefined} />
              <Row label={t('in.accept')} value={d.acceptSeconds != null ? (d.acceptSeconds < 90 ? t('in.seconds', { n: d.acceptSeconds }) : t('in.minutes', { n: Math.round(d.acceptSeconds / 6) / 10 })) : '–'} />
              <Row label={t('in.split')} value={`${d.fulfilment.delivery} · ${d.fulfilment.pickup}`} sub={t('in.splitHint')} />
              <Row
                label={t('in.rating')}
                value={d.ratings.avg != null ? <span className="inline-flex items-center gap-1">{d.ratings.avg.toFixed(1)} <Star className="h-4 w-4 fill-dz-yellow text-[#d4a106]" aria-hidden /></span> : '–'}
                sub={d.ratings.count ? t('rv.ratings', { n: d.ratings.count }) : undefined}
              />
            </section>

            <section className="dz-card p-5" data-top-items>
              <h2 className="mb-3 text-lg font-extrabold">{t('in.top')}</h2>
              {d.topItems.length === 0 ? (
                <p className="text-sm text-ink-2">{t('in.topNone')}</p>
              ) : (
                <ol className="space-y-2">
                  {d.topItems.map((it, i) => (
                    <li key={it.name} className="flex items-baseline gap-3 text-sm">
                      <span className="w-5 text-right tabular-nums text-ink-3">{i + 1}</span>
                      <span className="flex-1 truncate font-bold">{it.name}</span>
                      <span className="tabular-nums text-ink-2">×{it.qty}</span>
                      <span className="w-20 text-right tabular-nums">{rupees(it.sales)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          <Chart title={t('in.hours')} sub={t('in.hoursHint')} attr="data-hours" bars={d.hours.map((h) => ({ label: hourLabel(h.hour), value: h.orders, tip: [`${hourLabel(h.hour)}–${hourLabel((h.hour + 1) % 24)}`, t('in.nOrders', { n: h.orders })] }))} />
        </>
      )}
    </div>
  );
}

function Tile({ k, label, value, change, hint }: { k: string; label: string; value: string; change?: number | null; hint?: string }) {
  const { t } = useI18n();
  return (
    <div className="dz-card p-4" data-tile={k}>
      <p className="text-sm text-ink-2">{label}</p>
      <p className="mt-1 text-2xl font-extrabold tabular-nums sm:text-3xl">{value}</p>
      {change != null && (
        <p className={`mt-1 inline-flex items-center gap-1 text-sm font-bold ${change >= 0 ? 'text-dz-green' : 'text-dz-red'}`} data-change>
          {change >= 0 ? <TrendingUp className="h-4 w-4" aria-hidden /> : <TrendingDown className="h-4 w-4" aria-hidden />}
          {t('in.vsBefore', { n: `${change > 0 ? '+' : ''}${change}%` })}
        </p>
      )}
      {hint && <p className="mt-1 text-xs text-ink-3">{hint}</p>}
    </div>
  );
}

function Row({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line pb-2 last:border-0">
      <span className="text-ink-2">
        {label}
        {sub && <span className="block text-xs text-ink-3">{sub}</span>}
      </span>
      <b className="tabular-nums">{value}</b>
    </div>
  );
}

function Chart({ title, sub, bars, attr }: { title: string; sub?: string; bars: Bar[]; attr: string }) {
  return (
    <section className="dz-card p-5" {...{ [attr]: true }}>
      <h2 className="text-lg font-extrabold">{title}</h2>
      {sub && <p className="text-sm text-ink-2">{sub}</p>}
      <div className="mt-4">
        <MiniBars bars={bars} height={160} label={title} />
      </div>
    </section>
  );
}
