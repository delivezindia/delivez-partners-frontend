import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useI18n, type MsgKey } from '../../lib/i18n';

export type RecordReason = 'MISSED' | 'DECLINED' | 'STORE_CANCELLED' | 'ACCEPT_LATE' | 'READY_LATE';
export type RecordFlag = 'MISSED' | 'REJECTS' | 'SLOW';
export interface OrderRecordData {
  slaPct: number | null;
  previousSlaPct: number | null;
  judged: number;
  missed: { count: number; pct: number };
  declined: { count: number; pct: number };
  readyLate: { count: number; of: number; pct: number };
  flags: RecordFlag[];
  thresholds: { minOrders: number; missedPct: number; declinedPct: number; readyLatePct: number; acceptMinutes: number; prepGraceMinutes: number };
  againstCount: number;
  against: { orderNumber: string; placedAt: string; reason: RecordReason; minutes: number | null }[];
}

/** Rows shown before "Show all". */
const FOLDED = 5;

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

function Stat({ k, label, value, limit, bad }: { k: string; label: string; value: string; limit: string; bad: boolean }) {
  return (
    <div className={`rounded-xl p-3 ${bad ? 'bg-dz-red/10' : 'bg-soft'}`} data-record-stat={k}>
      <p className="text-sm text-ink-2">{label}</p>
      <p className={`text-2xl font-extrabold tabular-nums ${bad ? 'text-dz-red' : ''}`}>{value}</p>
      <p className="text-xs text-ink-3">{limit}</p>
    </div>
  );
}

/**
 * P21 SLA health: the shop's order record with the same rules Delivez's account managers and the admin
 * "Store health" report use — so a shop sees what Delivez sees, and what to do about it.
 */
export function OrderRecord({ r, storeId }: { r: OrderRecordData; storeId: string }) {
  const { t } = useI18n();
  const th = r.thresholds;
  const good = r.flags.length === 0;
  const [all, setAll] = useState(false);
  const shown = all ? r.against : r.against.slice(0, FOLDED);
  return (
    <section className="dz-card space-y-4 p-5" data-record>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold">{t('rec.title')}</h2>
          <p className="text-sm text-ink-2">{t('rec.subtitle', { a: th.acceptMinutes, g: th.prepGraceMinutes })}</p>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${good ? 'bg-dz-green/15 text-dz-green' : 'bg-dz-red/10 text-dz-red'}`} data-record-badge>
          {good ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : <AlertTriangle className="h-4 w-4" aria-hidden />}
          {good ? t('rec.good') : t('rec.attention')}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          k="sla"
          label={t('rec.sla')}
          value={r.slaPct != null ? `${r.slaPct}%` : '–'}
          limit={r.previousSlaPct != null ? t('rec.before', { n: `${r.previousSlaPct}%` }) : t('rec.ofOrders', { n: r.judged })}
          bad={false}
        />
        <Stat k="missed" label={t('rec.missed')} value={`${r.missed.count} · ${r.missed.pct}%`} limit={t('rec.limit', { n: th.missedPct })} bad={r.flags.includes('MISSED')} />
        <Stat k="declined" label={t('rec.declined')} value={`${r.declined.count} · ${r.declined.pct}%`} limit={t('rec.limit', { n: th.declinedPct })} bad={r.flags.includes('REJECTS')} />
        <Stat k="late" label={t('rec.readyLate')} value={`${r.readyLate.count} · ${r.readyLate.pct}%`} limit={t('rec.limit', { n: th.readyLatePct })} bad={r.flags.includes('SLOW')} />
      </div>

      {r.flags.length > 0 && (
        <ul className="space-y-2" data-record-tips>
          {r.flags.map((f) => (
            <li key={f} className="flex gap-2 rounded-xl border border-dz-red/30 p-3 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-dz-red" aria-hidden />
              <span>{t(`rec.tip.${f}` as MsgKey)}</span>
            </li>
          ))}
        </ul>
      )}

      <div>
        <h3 className="mb-2 text-sm font-bold">{t('rec.against', { n: r.againstCount })}</h3>
        {r.against.length === 0 ? (
          <p className="text-sm text-ink-2">{t('rec.none')}</p>
        ) : (
          <ul className="divide-y divide-line text-sm" data-record-list>
            {shown.map((a) => (
              <li key={a.orderNumber} className="flex flex-wrap items-baseline gap-x-3 py-2">
                <Link to={`/stores/${storeId}/orders/${a.orderNumber}`} className="font-bold underline">
                  {a.orderNumber}
                </Link>
                <span className="flex-1">{t(`rec.r.${a.reason}` as MsgKey, { n: a.minutes ?? 0 })}</span>
                <span className="text-xs text-ink-3">{when(a.placedAt)}</span>
              </li>
            ))}
          </ul>
        )}
        {!all && r.against.length > FOLDED && (
          <button type="button" className="mt-1 text-sm font-bold underline" onClick={() => setAll(true)} data-record-all>
            {t('rec.showAll', { n: r.against.length })}
          </button>
        )}
        {all && r.againstCount > r.against.length && <p className="mt-1 text-xs text-ink-3">{t('rec.more', { n: r.againstCount - r.against.length })}</p>}
      </div>
      <p className="text-xs text-ink-3">{t('rec.note', { n: th.minOrders })}</p>
    </section>
  );
}
