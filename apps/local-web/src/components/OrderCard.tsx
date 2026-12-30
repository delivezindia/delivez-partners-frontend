import { Link } from 'react-router-dom';
import { ChevronRight, Loader2, MapPin, RotateCcw, Star } from 'lucide-react';
import { VerticalIcon } from './VerticalIcon';
import { rupees } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { orderGroup } from '../lib/orderGroups';
import { STATUS_LABEL, type CustomerOrder } from '../lib/orders';
import type { useReorder } from '../lib/reorder';

const BADGE = {
  ACTIVE: 'bg-dz-yellow text-black',
  DONE: 'bg-dz-green-soft text-dz-green',
  ENDED: 'bg-dz-red-soft text-dz-red',
} as const;

/**
 * One past or ongoing order. On a phone it is the plain row it always was; on a wide screen it also shows the shop's
 * icon and a row of actions: track a live order, order a finished one again, rate it.
 */
export function OrderCard({ o, reorder }: { o: CustomerOrder; reorder: ReturnType<typeof useReorder> }) {
  const { t, locale } = useI18n();
  const group = orderGroup(o);
  const when = new Date(o.placedAt).toLocaleString(locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  const busy = reorder.busy === o.id;
  return (
    <article className="flex flex-col rounded-2xl bg-white ring-1 ring-line transition hover:ring-black lg:hover:-translate-y-0.5 lg:hover:shadow-[0_14px_30px_rgba(0,0,0,0.08)]" data-order-card={o.id} data-group={group}>
      <Link to={`/orders/${o.id}`} className="flex items-center gap-3 p-4">
        <VerticalIcon v={o.store.vertical} className="hidden lg:grid" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <b className="truncate">{o.store.name}</b>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold ${BADGE[group]}`}>{t(STATUS_LABEL[o.status])}</span>
          </div>
          <p className="mt-0.5 truncate text-sm text-ink-2">{o.items.map((i) => `${i.qty} × ${i.name}`).join(', ')}</p>
          <p className="mt-0.5 text-xs text-ink-3">
            {when} · {rupees(o.totals.grandTotal)}
            <span className="hidden lg:inline"> · {o.orderNumber}</span>
            {o.canRate && <span className="ml-1 font-bold text-dz-red lg:hidden">· {t('lc.rate.cta')}</span>}
          </p>
        </div>
        <ChevronRight className="h-5 w-5 shrink-0 text-ink-3" aria-hidden />
      </Link>
      <div className="mt-auto hidden flex-wrap items-center gap-2 border-t border-line px-4 py-3 lg:flex">
        {group === 'ACTIVE' ? (
          <Link to={`/orders/${o.id}`} className="inline-flex items-center gap-1.5 rounded-lg bg-dz-yellow px-3 py-2 text-sm font-extrabold text-black hover:bg-dz-yellow-strong" data-track>
            <MapPin className="h-4 w-4" aria-hidden /> {o.status === 'DRAFT' ? t('lc.ord.view') : t('lc.me.track')}
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => void reorder.run(o)}
            disabled={!!reorder.busy}
            className="inline-flex items-center gap-1.5 rounded-lg border-[1.5px] border-ink px-3 py-1.5 text-sm font-extrabold hover:bg-soft disabled:opacity-50"
            data-order-again
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RotateCcw className="h-4 w-4" aria-hidden />} {t('lc.me.again')}
          </button>
        )}
        {o.canRate && (
          <Link to={`/orders/${o.id}`} className="inline-flex items-center gap-1 rounded-lg px-2 py-2 text-sm font-extrabold text-dz-red hover:bg-dz-red-soft">
            <Star className="h-4 w-4" aria-hidden /> {t('lc.rate.cta')}
          </Link>
        )}
        <Link to={`/orders/${o.id}`} className="ml-auto text-sm font-bold text-ink-2 hover:text-ink hover:underline">
          {t('lc.ord.view')}
        </Link>
      </div>
      {reorder.failed === o.id && (
        <p className="hidden px-4 pb-3 text-sm font-semibold text-dz-red lg:block" role="alert">
          {t('lc.me.againFailed')}
        </p>
      )}
    </article>
  );
}
