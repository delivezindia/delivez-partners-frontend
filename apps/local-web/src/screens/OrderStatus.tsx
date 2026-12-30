import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bike, Check, CreditCard, CircleCheck, MapPin, Phone, RotateCcw, Wallet, XCircle } from 'lucide-react';
import { AppHeader } from '../components/AppHeader';
import { Modal } from '../components/Modal';
import { NotFoundPage } from '../components/NotFoundPage';
import { PushCard } from '../components/PushCard';
import { DoorCheck, HelpLink, RateOrder, RxStatus, Substitutions } from '../components/OrderExtras';
import { Button, ErrorText, Skeleton } from '../components/ui';
import { api, newIdempotencyKey } from '../lib/api';
import { rupees } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { CANCEL_REASON, normalizeOrder, PAY_LABEL, STATUS_LABEL, STEPS, useOrder, type CustomerOrder } from '../lib/orders';
import { messageOf } from './Login';
import { useReorder } from '../lib/reorder';
import { payWithRazorpay, type CheckoutParams } from '../lib/razorpay';
import { LiveMap } from '../components/LiveMap';
import { VERTICAL_LOOK, VerticalIcon } from '../components/VerticalIcon';
import { orderGroup } from '../lib/orderGroups';

const BADGE = {
  ACTIVE: 'bg-dz-yellow text-black',
  DONE: 'bg-dz-green-soft text-dz-green',
  ENDED: 'bg-dz-red-soft text-dz-red',
} as const;

// L2/L3 Order status: where it is, the code for the door / counter, what was ordered.
export default function OrderStatus() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const order = useOrder(id);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const o = order.data;
  if (order.isLoading)
    return (
      <div className="mx-auto max-w-xl space-y-3 p-4">
        <Skeleton className="h-32" />
        <Skeleton className="h-48" />
      </div>
    );
  if (!o) return <NotFoundPage title={t('lc.ord.all')} message={t('lc.ord.notFound')} backTo="/orders" backLabel={t('lc.ord.all')} />;

  const flow = STEPS;
  const current = flow.findIndex((s) => s.states.includes(o.status));
  const failed = ['REJECTED', 'CANCELLED', 'DELIVERY_FAILED', 'REFUNDED'].includes(o.status);
  const time = (iso: string) =>
    new Date(iso).toLocaleTimeString(locale, {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Asia/Kolkata',
    });
  const code = o.codes?.delivery;
  const when = (iso: string) => new Date(iso).toLocaleString(locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  const itemCount = o.items.reduce((n, i) => n + i.qty, 0);

  async function cancel() {
    setError('');
    setBusy(true);
    try {
      const updated = normalizeOrder(await api<CustomerOrder>(`/local/orders/${o!.id}/cancel`, { method: 'POST', body: {}, idempotencyKey: newIdempotencyKey() }));
      qc.setQueryData(['order', id], updated);
      qc.invalidateQueries({ queryKey: ['orders'] });
      setConfirmCancel(false);
    } catch (err) {
      setError(messageOf(err, t('lc.err.network')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-soft pb-12">
      <div className="hidden lg:contents">
        <AppHeader wide="xl" />
      </div>
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-white px-4 py-3 lg:hidden">
        <Link to="/orders" className="grid h-10 w-10 place-items-center rounded-full hover:bg-soft" aria-label={t('lc.back')}>
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-2xl">{o.store.name}</h1>
          <p className="text-xs text-ink-3">{o.orderNumber}</p>
        </div>
      </header>

      <div className="mx-auto hidden max-w-[1320px] px-6 pb-2 pt-8 lg:block" data-order-head>
        <Link to="/orders" className="inline-flex items-center gap-1.5 text-sm font-bold text-ink-2 hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden /> {t('lc.ord.all')}
        </Link>
        <div className="mt-3 flex items-center gap-4">
          <VerticalIcon v={o.store.vertical} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-3">
              <h1 className="truncate text-4xl">{o.store.name}</h1>
              <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-extrabold ${BADGE[orderGroup(o)]}`}>{t(STATUS_LABEL[o.status])}</span>
            </div>
            <p className="mt-1 text-sm text-ink-2">
              {o.orderNumber} · {t('lc.od.placedOn', { when: when(o.placedAt) })}
              {o.deliveredAt && <> · {t('lc.od.deliveredOn', { when: when(o.deliveredAt) })}</>} · {t('lc.od.itemsN', { n: itemCount })}
            </p>
          </div>
          {o.store.phone && (
            <a href={`tel:${o.store.phone}`} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-extrabold ring-1 ring-line transition hover:ring-black">
              <Phone className="h-4 w-4" aria-hidden /> {t('lc.ord.callStore')}
            </a>
          )}
        </div>
      </div>

      <main className="mx-auto max-w-xl px-4 pt-4 lg:grid lg:max-w-[1320px] lg:grid-cols-[minmax(0,1fr)_420px] lg:items-start lg:gap-6 lg:px-6">
        <div className="space-y-3 lg:space-y-5">
        {o.awaitingPayment && <PayNow o={o} failed={!!params.get('payfail')} />}

        {params.get('placed') && !failed && !o.awaitingPayment && (
          <p className="dz-rise flex items-center gap-2 rounded-2xl bg-dz-green px-4 py-3 font-bold text-white" role="status">
            <CircleCheck className="h-5 w-5" aria-hidden /> {t('lc.ord.placed')}
          </p>
        )}

        <Substitutions o={o} />

        <section className={`rounded-2xl p-5 ring-1 lg:rounded-3xl lg:p-7 ${failed ? 'bg-dz-red-soft ring-dz-red/20' : 'bg-white ring-line'}`} aria-live="polite">
          <p className="text-xs font-extrabold uppercase tracking-wider text-ink-3">{t('lc.ord.status')}</p>
          <h2 className="mt-1 flex items-center gap-2 text-3xl lg:text-4xl">
            {failed && <XCircle className="h-7 w-7 text-dz-red" aria-hidden />}
            {t(STATUS_LABEL[o.status])}
          </h2>
          {o.active && o.etaAt && <p className="mt-1 text-ink-2">{t('lc.ord.arrivesBy', { time: time(o.etaAt) })}</p>}
          {failed && <CancelOutcome o={o} />}

          {!failed && (
            <ol className="mt-5 grid grid-cols-4 gap-1 lg:mt-7">
              {flow.map((s, i) => {
                const done = i < current || (i === current && ['DELIVERED', 'COMPLETED'].includes(o.status));
                const on = i === current && !done;
                return (
                  <li key={s.key} className="relative text-center">
                    {i > 0 && <span className={`absolute right-1/2 top-5 hidden h-1 w-full -translate-y-1/2 rounded-full lg:block ${i <= current ? 'bg-dz-green' : 'bg-soft'}`} aria-hidden />}
                    <span
                      className={`relative mx-auto grid h-8 w-8 place-items-center rounded-full text-sm font-black lg:h-10 lg:w-10 lg:ring-4 lg:ring-white ${done ? 'bg-dz-green text-white' : on ? 'bg-black text-dz-yellow' : 'bg-soft text-ink-3'}`}
                    >
                      {done ? <Check className="h-4 w-4" /> : i + 1}
                    </span>
                    <span className={`mt-1 block text-[11px] font-bold leading-tight lg:mt-2 lg:text-sm ${done || on ? 'text-ink' : 'text-ink-3'}`}>{t(s.key)}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <RxStatus o={o} />
        <DoorCheck o={o} />
        <RateOrder o={o} />

        {code && (
          <section className="rounded-2xl bg-dz-yellow p-5 text-center ring-1 ring-black/10">
            <p className="text-sm font-bold">{t('lc.ord.codeDelivery')}</p>
            <p className="mt-1 font-display text-5xl tracking-[0.3em]" data-order-code>
              {code}
            </p>
          </section>
        )}

        {o.active && <PushCard compact />}

        {o.active && (o.store.at || o.dropAt) && (
          <LiveMap
            pins={[
              ...(o.store.at ? [{ id: 'shop', at: o.store.at, kind: 'shop' as const, label: o.store.name, icon: VERTICAL_LOOK[o.store.vertical].icon, color: VERTICAL_LOOK[o.store.vertical].accent }] : []),
              ...(o.dropAt ? [{ id: 'drop', at: o.dropAt, kind: 'drop' as const }] : []),
              ...(o.rider?.at ? [{ id: 'rider', at: o.rider.at, kind: 'rider' as const, label: o.rider.name ?? undefined }] : []),
            ]}
            picked="shop"
            route
            label={t('lc.map.order')}
            className="aspect-[16/10] w-full rounded-2xl ring-1 ring-line lg:aspect-[16/8] lg:rounded-3xl"
          />
        )}

        {o.rider && o.active && (
          <section className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-line">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-dz-yellow" aria-hidden>
              <Bike className="h-5 w-5" />
            </span>
            <div className="flex-1">
              <b>{t('lc.ord.rider', { name: o.rider.name ?? '' })}</b>
            </div>
            <a href={`tel:${o.rider.phone}`} className="grid h-10 w-10 place-items-center rounded-full bg-dz-green text-white" aria-label={t('lc.ord.callRider')}>
              <Phone className="h-4 w-4" />
            </a>
          </section>
        )}

        </div>

        <div className="mt-3 space-y-3 lg:sticky lg:top-24 lg:mt-0" data-order-side>
        <section className="rounded-2xl bg-white p-4 ring-1 ring-line lg:rounded-3xl lg:p-6">
          <h2 className="mb-2 flex items-baseline justify-between gap-3 text-xl">
            {t('lc.ord.items')}
            <span className="hidden text-sm font-bold text-ink-3 lg:inline">{t('lc.od.itemsN', { n: itemCount })}</span>
          </h2>
          <ul className="space-y-2 text-sm">
            {o.items.map((i) => (
              <li key={i.id} className="flex justify-between gap-3">
                <span className={i.unavailable ? 'text-ink-3 line-through' : ''}>
                  {i.qty} × {i.name}
                  {(i.variant || i.addons.length > 0) && <span className="block text-xs text-ink-3">{[i.variant, ...i.addons.map((a) => a.name)].filter(Boolean).join(' · ')}</span>}
                </span>
                <span className="font-semibold">{rupees(i.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
            {o.totals.delivery > 0 && (
              <div className="flex justify-between">
                <dt className="text-ink-2">{t('lc.co.deliveryFee')}</dt>
                <dd>{rupees(o.totals.delivery)}</dd>
              </div>
            )}
            {o.coupon?.freeDelivery && (
              <div className="flex justify-between">
                <dt className="text-ink-2">{t('lc.co.deliveryFee')}</dt>
                <dd className="font-semibold text-dz-green">{t('lc.cp.free')}</dd>
              </div>
            )}
            {o.totals.packaging > 0 && (
              <div className="flex justify-between">
                <dt className="text-ink-2">{t('lc.co.packaging')}</dt>
                <dd>{rupees(o.totals.packaging)}</dd>
              </div>
            )}
            {o.totals.discount > 0 && o.coupon && (
              <div className="flex justify-between text-dz-green">
                <dt>{t('lc.cp.line', { code: o.coupon.code })}</dt>
                <dd className="font-semibold">−{rupees(o.totals.discount)}</dd>
              </div>
            )}
            <div className="flex justify-between text-base font-extrabold">
              <dt>{o.payment.mode === 'COD' && o.active ? t('lc.co.toPay') : t('lc.ord.total')}</dt>
              <dd>{rupees(o.totals.grandTotal)}</dd>
            </div>
          </dl>
          {o.coupon && (
            <p className="mt-2 rounded-lg bg-dz-green-soft px-3 py-1.5 text-sm font-semibold text-dz-green" data-order-saved>
              {t('lc.cp.saved', { amount: rupees(o.coupon.saved), code: o.coupon.code })}
            </p>
          )}
          <p className="mt-2 text-xs text-ink-3 lg:mt-4 lg:flex lg:items-center lg:gap-2 lg:rounded-xl lg:bg-soft lg:px-3 lg:py-2.5 lg:text-sm lg:font-semibold lg:text-ink-2">
            <Wallet className="hidden h-4 w-4 shrink-0 lg:block" aria-hidden />
            <span className="hidden font-extrabold text-ink lg:inline">{t('lc.od.payment')}:</span>
            {o.payment.mode === 'COD' ? t('lc.pm.COD') : t('lc.ord.paidVia', { method: PAY_LABEL[o.payment.mode] ? t(PAY_LABEL[o.payment.mode]) : o.payment.mode })}
          </p>
          {o.address && (
            <div className="mt-3 border-t border-line pt-3 text-sm text-ink-2">
              <span className="mb-1 hidden items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-ink-3 lg:flex">
                <MapPin className="h-3.5 w-3.5" aria-hidden /> {t('lc.od.address')}
              </span>
              <p>{o.address}</p>
            </div>
          )}
          {o.note && <p className="mt-2 text-sm italic text-ink-2">“{o.note}”</p>}
        </section>

        {['DELIVERED', 'COMPLETED'].includes(o.status) && <ReorderButton o={o} />}
        {o.canCancel && (
          <Button variant="ghost" className="w-full" onClick={() => setConfirmCancel(true)}>
            {t('lc.ord.cancel')}
          </Button>
        )}
        {!failed && (
          <p className="text-center text-xs text-ink-3">
            <Link to="/refund-policy" className="font-semibold underline underline-offset-2 hover:text-dz-red">
              {t('lc.site.policy')}
            </Link>
          </p>
        )}
        {!o.awaitingPayment && <HelpLink o={o} />}
        {o.store.phone && (
          <a href={`tel:${o.store.phone}`} className="flex min-h-12 items-center justify-center gap-2 rounded-[10px] text-sm font-bold text-ink-2 lg:hidden">
            <Phone className="h-4 w-4" aria-hidden /> {t('lc.ord.callStore')}
          </a>
        )}
        </div>
      </main>

      {confirmCancel && (
        <Modal title={t('lc.ord.cancelTitle')} onClose={() => setConfirmCancel(false)}>
          <p className="text-ink-2">{t('lc.ord.cancelBody')}</p>
          <ErrorText>{error}</ErrorText>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Button variant="ghost" onClick={() => setConfirmCancel(false)}>
              {t('lc.ord.keep')}
            </Button>
            <Button onClick={() => void cancel()} disabled={busy}>
              {t('lc.ord.cancelYes')}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Why it ended and what it means for the customer's money (order SLA). */
function CancelOutcome({ o }: { o: CustomerOrder }) {
  const { t } = useI18n();
  const c = o.cancellation;
  const reason = c && CANCEL_REASON[c.code] ? t(CANCEL_REASON[c.code]) : o.cancelReason;
  const prepaid = o.payment.mode !== 'COD';
  const notOurs = c && c.fault !== 'CUSTOMER';
  return (
    <div className="mt-2 space-y-1.5 text-sm" data-cancel-outcome>
      {reason && <p className="font-semibold text-ink">{reason}</p>}
      {notOurs && <p className="text-ink-2">{t('lc.cx.sorry')}</p>}
      {prepaid && c && c.refunded > 0 && <p className="text-ink-2">{t('lc.cx.refunded', { amount: rupees(c.refunded) })}</p>}
      {prepaid && c && c.refunded > 0 && c.refunded < o.totals.grandTotal && <p className="text-ink-2">{t('lc.cx.partial')}</p>}
      {prepaid && c && c.refunded === 0 && <p className="text-ink-2">{t('lc.cx.noRefund')}</p>}
      {!prepaid && c && c.unpaid === 0 && <p className="text-ink-2">{t('lc.cx.notCharged')}</p>}
      {!prepaid && c && c.unpaid > 0 && <p className="text-ink-2">{t('lc.cx.unpaid', { amount: rupees(c.unpaid) })}</p>}
      <p>
        <Link to="/refund-policy" className="text-xs font-semibold underline underline-offset-2 hover:text-dz-red">
          {t('lc.site.policy')}
        </Link>
      </p>
    </div>
  );
}

/** Placed but unpaid: pay (again) with Razorpay, or cancel with the button below. */
function PayNow({ o, failed }: { o: CustomerOrder; failed: boolean }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState(failed ? t('lc.pay.failed') : '');
  const [test, setTest] = useState(false);
  const holdUntil = new Date(new Date(o.placedAt).getTime() + 15 * 60_000).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  async function pay() {
    setError('');
    setBusy(true);
    try {
      const params = await api<CheckoutParams>(`/local/orders/${o.id}/payment`, { method: 'POST', idempotencyKey: newIdempotencyKey() });
      setTest(params.testMode);
      const paid = await payWithRazorpay(o.id, params, () => setVerifying(true));
      if (paid) {
        qc.setQueryData(['order', o.id], paid);
        qc.invalidateQueries({ queryKey: ['orders'] });
      }
    } catch (err) {
      setError(messageOf(err, t('lc.pay.failed')));
      void qc.invalidateQueries({ queryKey: ['order', o.id] });
    } finally {
      setBusy(false);
      setVerifying(false);
    }
  }
  return (
    <section className="rounded-2xl bg-dz-yellow-soft p-5 ring-1 ring-dz-yellow" data-pay-now>
      <h2 className="flex items-center gap-2 text-2xl">
        <CreditCard className="h-6 w-6" aria-hidden /> {t('lc.pay.pending')}
      </h2>
      <p className="mt-1 text-sm text-ink-2">{t('lc.pay.pendingBody', { time: holdUntil })}</p>
      <ErrorText>{error}</ErrorText>
      <Button className="mt-3 w-full" disabled={busy} onClick={() => void pay()} data-pay-btn>
        {verifying ? t('lc.pay.verifying') : t('lc.pay.payNow', { total: rupees(o.totals.grandTotal) })}
      </Button>
      {test && <p className="mt-2 text-center text-xs font-bold text-ink-3">{t('lc.pay.test')}</p>}
    </section>
  );
}

/** Same basket again, at today's prices — anything unavailable is listed on the basket page. */
function ReorderButton({ o }: { o: CustomerOrder }) {
  const { t } = useI18n();
  const reorder = useReorder();
  return (
    <>
      <Button className="w-full" onClick={() => void reorder.run(o)} disabled={!!reorder.busy} data-reorder={o.id}>
        <RotateCcw className={`h-4 w-4 ${reorder.busy ? 'animate-spin' : ''}`} aria-hidden /> {reorder.busy ? t('lc.ro.busy') : t('lc.ro.cta')}
      </Button>
      {reorder.failed && <ErrorText>{t('lc.ro.fail')}</ErrorText>}
    </>
  );
}
