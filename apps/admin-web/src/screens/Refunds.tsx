import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { Button, Card, Empty, ErrorBox, fmtDate, inputCls, Modal, PageHead } from '../components/ui';
import { CAN, can } from '../lib/types';
import { useMe } from './Layout';

interface Refund {
  id: string;
  state: 'FAILED' | 'STUCK';
  amount: number;
  reason: string;
  failReason: string | null;
  atGateway: boolean;
  createdAt: string;
  failedAt: string | null;
  order: { number: string; status: string };
  store: { id: string; name: string };
  customer: { name: string | null; phoneLast4: string | null };
  paidBy: string | null;
  canRetry: boolean;
  canPayManually: boolean;
}
interface Attention {
  failed: number;
  stuck: number;
  owed: number;
  refunds: Refund[];
}

/** ₹1,200 for whole rupees, ₹1,058.40 when there are paise. */
const rs = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', paise % 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`;

/**
 * Customer refunds that need a person: ones Razorpay refused or the bank sent back, and ones still not done a day after
 * they were made. Finance can send a failed one again (same amount, same payment); support sees them to answer "I never
 * got my money back".
 */
export default function Refunds() {
  const { data: me } = useMe();
  const [retry, setRetry] = useState<Refund | null>(null);
  const [manual, setManual] = useState<Refund | null>(null);
  const { data, isLoading, error } = useQuery({ queryKey: ['refunds-attention'], queryFn: () => api<Attention>('/admin/refunds/attention') });
  const mayRetry = Boolean(me && can(me.role, CAN.retryRefunds));
  return (
    <div>
      <PageHead
        title="Refunds to sort out"
        sub="Customer refunds that failed or are still not done a day later. Until a refund goes through, the customer has not got their money back, and the shop’s payout for that order waits."
      />
      <ErrorBox error={error ? (error as Error).message : null} />
      {data && (
        <div className="mb-4 grid grid-cols-3 gap-3" data-refund-counts>
          <Card title="Failed">
            <p className="text-3xl font-black text-dz-red">{data.failed}</p>
          </Card>
          <Card title="Not done after a day">
            <p className="text-3xl font-black">{data.stuck}</p>
          </Card>
          <Card title="Owed to customers">
            <p className="text-3xl font-black">{rs(data.owed)}</p>
          </Card>
        </div>
      )}
      {isLoading && <p className="text-sm text-ink-3">Loading…</p>}
      {data && !data.refunds.length && <Empty>No refunds need attention. Every customer refund has gone through.</Empty>}
      {data && data.refunds.length > 0 && (
        <Card title="Refunds">
          <ul className="divide-y divide-line">
            {data.refunds.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3" data-refund={r.id} data-refund-state={r.state}>
                <div className="min-w-0">
                  <p className="font-bold">
                    {rs(r.amount)} · <Link className="underline" to={`/orders?q=${r.order.number}`}>{r.order.number}</Link> ·{' '}
                    <Link className="underline" to={`/stores/${r.store.id}`}>{r.store.name}</Link>
                  </p>
                  <p className="text-sm text-ink-2">
                    {r.customer.name ?? 'Customer'}
                    {r.customer.phoneLast4 ? ` (phone ending ${r.customer.phoneLast4})` : ''} · {r.paidBy ?? 'no online payment'} · {r.reason}
                  </p>
                  {r.state === 'FAILED' ? (
                    <p className="mt-1 text-sm font-semibold text-dz-red" data-fail-reason>
                      Failed{r.failedAt ? ` on ${fmtDate(r.failedAt)}` : ''}: {r.failReason ?? 'no reason given'}
                    </p>
                  ) : (
                    <p className="mt-1 text-sm text-ink-2">
                      Made {fmtDate(r.createdAt)}.{' '}
                      {r.atGateway
                        ? 'Razorpay has it and has not finished; Delivez asks Razorpay about it every 30 seconds.'
                        : 'Not sent to Razorpay yet: online payments may be switched off on this server, or finance has stopped refunds in Vault (it goes once they are back on).'}
                    </p>
                  )}
                </div>
                {r.state === 'FAILED' &&
                  (mayRetry ? (
                    <div className="flex flex-wrap gap-2">
                      {r.canRetry && (
                        <Button variant="dark" onClick={() => setRetry(r)} data-refund-retry={r.id}>
                          Send again
                        </Button>
                      )}
                      {r.canPayManually && (
                        <Button variant="outline" onClick={() => setManual(r)} data-refund-manual={r.id}>
                          Paid another way
                        </Button>
                      )}
                    </div>
                  ) : (
                    <p className="max-w-56 text-xs text-ink-3">Finance can send this again, or record paying the customer another way.</p>
                  ))}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {retry && <RetryModal refund={retry} onClose={() => setRetry(null)} />}
      {manual && <ManualModal refund={manual} onClose={() => setManual(null)} />}
    </div>
  );
}

function RetryModal({ refund, onClose }: { refund: Refund; onClose: () => void }) {
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const go = useMutation({
    mutationFn: () => api<{ message: string }>(`/admin/refunds/${refund.id}/retry`, { method: 'POST', body: note.trim() ? { note: note.trim() } : {} }),
    onSuccess: (r) => {
      setDone(r.message);
      void qc.invalidateQueries({ queryKey: ['refunds-attention'] });
    },
  });
  return (
    <Modal title={`Send ${rs(refund.amount)} back to the customer again`} onClose={onClose}>
      {done ? (
        <>
          <p className="mb-4 text-sm font-semibold text-dz-green" data-retry-done>
            {done}
          </p>
          <Button onClick={onClose}>Close</Button>
        </>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-2">
            {refund.order.number}: a new refund of {rs(refund.amount)} goes to the same payment ({refund.paidBy}). The failed one is kept, marked as sent again.
          </p>
          <p className="mb-4 text-sm text-ink-2">
            It failed because: <b>{refund.failReason ?? 'no reason given'}</b>. If the customer’s account or card is closed, sending again will fail too: pay them
            another way instead.
          </p>
          <ErrorBox error={go.error ? (go.error as Error).message : null} />
          <label className="block text-sm font-bold">
            Note (optional)
            <input className={`${inputCls} mt-1 font-normal`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. Customer called support" data-retry-note />
          </label>
          <div className="mt-4 flex gap-2">
            <Button onClick={() => go.mutate()} disabled={go.isPending} data-retry-go>
              Send again
            </Button>
            <Button variant="outline" onClick={onClose} disabled={go.isPending}>
              Back
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}

/** Finance paid the customer by bank transfer or UPI (the gateway could not): record it with its reference. */
function ManualModal({ refund, onClose }: { refund: Refund; onClose: () => void }) {
  const qc = useQueryClient();
  const [method, setMethod] = useState<'BANK_TRANSFER' | 'UPI'>('BANK_TRANSFER');
  const [reference, setReference] = useState('');
  const [bank, setBank] = useState('HDFC-OP');
  const [note, setNote] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const go = useMutation({
    mutationFn: () =>
      api<{ message: string }>(`/admin/refunds/${refund.id}/paid-manually`, { method: 'POST', body: { method, reference: reference.trim(), bank: bank.trim(), ...(note.trim() ? { note: note.trim() } : {}) } }),
    onSuccess: (r) => {
      setDone(r.message);
      void qc.invalidateQueries({ queryKey: ['refunds-attention'] });
    },
  });
  const refOk = /^[A-Za-z0-9/-]{6,40}$/.test(reference.trim());
  return (
    <Modal title={`Record ${rs(refund.amount)} paid to the customer another way`} onClose={onClose}>
      {done ? (
        <>
          <p className="mb-4 text-sm font-semibold text-dz-green" data-manual-done>
            {done}
          </p>
          <Button onClick={onClose}>Close</Button>
        </>
      ) : (
        <>
          <p className="mb-4 text-sm text-ink-2">
            {refund.order.number}: only record this after the money has left the Delivez bank. Delivez Vault books it out of that bank, the refund counts as done, and the
            shop’s payout for the order can go ahead.
          </p>
          <ErrorBox error={go.error ? (go.error as Error).message : null} />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-bold">
              Paid by
              <select className={`${inputCls} mt-1 font-normal`} value={method} onChange={(e) => setMethod(e.target.value as 'BANK_TRANSFER' | 'UPI')} data-manual-method>
                <option value="BANK_TRANSFER">Bank transfer (NEFT / IMPS / RTGS)</option>
                <option value="UPI">UPI</option>
              </select>
            </label>
            <label className="block text-sm font-bold">
              Paid from (Vault bank code)
              <input className={`${inputCls} mt-1 font-normal`} value={bank} onChange={(e) => setBank(e.target.value)} maxLength={20} data-manual-bank />
            </label>
            <label className="block text-sm font-bold sm:col-span-2">
              {method === 'UPI' ? 'UPI reference' : 'UTR'}
              <input className={`${inputCls} mt-1 font-normal`} value={reference} onChange={(e) => setReference(e.target.value)} maxLength={40} placeholder={method === 'UPI' ? 'e.g. 401234567890' : 'e.g. HDFCN26001234567'} data-manual-ref />
            </label>
            <label className="block text-sm font-bold sm:col-span-2">
              Note (optional)
              <input className={`${inputCls} mt-1 font-normal`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. Customer gave their account on a call" data-manual-note />
            </label>
          </div>
          <div className="mt-4 flex gap-2">
            <Button onClick={() => go.mutate()} disabled={go.isPending || !refOk} data-manual-go>
              Record payment
            </Button>
            <Button variant="outline" onClick={onClose} disabled={go.isPending}>
              Back
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}
