import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { Button, Card, Empty, ErrorBox, fmtDate, inputCls, Modal, PageHead } from '../components/ui';
import { CAN, can } from '../lib/types';
import { useMe } from './Layout';

type Tab = 'PENDING' | 'VERIFIED' | 'FAILED';
type BankStatus = 'PENNY_DROP_PENDING' | 'VERIFIED' | 'FAILED' | 'UNVERIFIED';
interface Row {
  id: string;
  accountHolderName: string;
  accountNumberLast4: string | null;
  ifsc: string | null;
  bankName: string | null;
  verificationStatus: BankStatus;
  nameMatchScore: number | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  legalName: string;
  ownerName: string | null;
  stores: { id: string; name: string; status: string }[];
}
interface Full {
  storeId: string;
  storeName: string;
  legalName: string;
  ownerName: string | null;
  account: (Omit<Row, 'legalName' | 'ownerName' | 'stores'> & { accountNumber: string | null }) | null;
}

const TABS: { s: Tab | ''; l: string }[] = [
  { s: 'PENDING', l: 'To check' },
  { s: 'VERIFIED', l: 'Verified' },
  { s: 'FAILED', l: 'Not accepted' },
  { s: '', l: 'All' },
];
const CHIP: Record<BankStatus, [string, string]> = {
  PENNY_DROP_PENDING: ['border-dz-yellow-strong bg-dz-yellow-soft', 'To check'],
  VERIFIED: ['border-dz-green bg-dz-green-soft text-dz-green', 'Verified'],
  FAILED: ['border-dz-red text-dz-red', 'Not accepted'],
  UNVERIFIED: ['border-line', 'Not verified'],
};
const pct = (n: number | null) => (n == null ? '—' : `${Math.round(n * 100)}%`);

/**
 * Shop bank accounts. When the name on the account matches the business or owner name less than 80%, the account
 * waits here: finance compares it with the shop's bank proof and verifies it (Delivez Vault then pays the shop into
 * it) or sends it back with a note the owner sees.
 */
interface Change {
  id: string;
  accountHolderName: string;
  accountNumberLast4: string | null;
  ifsc: string | null;
  bankName: string | null;
  activatesAt: string;
  createdAt: string;
  legalName: string;
  current: { accountNumberLast4: string | null; ifsc: string | null } | null;
  stores: { id: string; name: string; status: string }[];
}

export default function ShopBankAccounts() {
  const { data: me } = useMe();
  if (me && !can(me.role, CAN.verifyBank)) return <ChangesOnly />;
  return <AccountsAndChanges />;
}

/** Support: only the waiting changes (they stop one when the owner says it was not them). */
function ChangesOnly() {
  return (
    <div className="space-y-5">
      <PageHead title="Shop bank accounts" sub="Changes of payout accounts waiting for their 48 hours. Stop one if the owner says they did not ask for it." />
      <WaitingChanges />
    </div>
  );
}

/** Verified accounts a shop is changing: OTP-confirmed, they take effect 48 hours after the request. */
function WaitingChanges() {
  const [stop, setStop] = useState<Change | null>(null);
  const { data, error } = useQuery({ queryKey: ['shop-bank-changes'], queryFn: () => api<{ changes: Change[] }>('/admin/shop-bank-changes'), refetchInterval: 60_000 });
  if (error) return <ErrorBox error={(error as Error).message} />;
  if (!data) return null;
  return (
    <Card title={`Changes waiting (${data.changes.length})`}>
      {!data.changes.length ? (
        <p className="text-sm text-ink-3">No shop is changing its payout account.</p>
      ) : (
        <div className="divide-y divide-line">
          {data.changes.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-bank-change-row={c.stores[0]?.name}>
              <div className="text-sm">
                <b>{c.stores[0]?.name ?? c.legalName}</b>
                <div className="text-ink-2">
                  ••••{c.current?.accountNumberLast4 ?? '—'} → <b className="font-mono">••••{c.accountNumberLast4}</b> {c.ifsc}
                  {c.bankName ? ` · ${c.bankName}` : ''} · {c.accountHolderName}
                </div>
                <div className="text-xs text-ink-3">
                  Asked {fmtDate(c.createdAt)} · takes effect {fmtDate(c.activatesAt)}
                </div>
              </div>
              {c.stores[0] && (
                <Button variant="outline" onClick={() => setStop(c)} data-stop-bank-change={c.stores[0].name}>
                  Stop this change
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
      {stop && <StopChangeModal change={stop} onClose={() => setStop(null)} />}
    </Card>
  );
}

function StopChangeModal({ change, onClose }: { change: Change; onClose: () => void }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const go = useMutation({
    mutationFn: () => api(`/admin/stores/${change.stores[0].id}/bank-account/cancel-change`, { method: 'POST', body: { reason: reason.trim() } }),
    onSuccess: () => (void qc.invalidateQueries({ queryKey: ['shop-bank-changes'] }), onClose()),
  });
  return (
    <Modal title={`Stop the change for ${change.stores[0].name}`} onClose={onClose}>
      <p className="mb-4 text-sm text-ink-2">Payouts stay with the current account ••••{change.current?.accountNumberLast4}. The owner is told by SMS and WhatsApp.</p>
      <ErrorBox error={go.error ? (go.error as Error).message : null} />
      <label className="block text-sm font-bold">
        Why
        <input className={`${inputCls} mt-1 font-normal`} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Owner called: they did not ask for this" data-stop-reason />
      </label>
      <div className="mt-4 flex gap-2">
        <Button onClick={() => go.mutate()} disabled={go.isPending || reason.trim().length < 5} data-stop-go>
          Stop the change
        </Button>
        <Button variant="outline" onClick={onClose} disabled={go.isPending}>
          Back
        </Button>
      </div>
    </Modal>
  );
}

function AccountsAndChanges() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('status') ?? 'PENDING') as Tab | '';
  const [open, setOpen] = useState<{ storeId: string; label: string } | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ['shop-bank-accounts', tab],
    queryFn: () => api<{ counts: Partial<Record<Tab, number>>; accounts: Row[] }>(`/admin/shop-bank-accounts${tab ? `?status=${tab}` : ''}`),
    refetchInterval: 30_000,
  });
  return (
    <div className="space-y-5">
      <PageHead title="Shop bank accounts" sub="Accounts whose name did not match the business or owner name well enough. Check each against the shop's cancelled cheque or passbook before the shop is paid into it." />
      <div className="flex gap-1 overflow-x-auto border-b-[1.5px] border-line" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.l}
            role="tab"
            aria-selected={tab === t.s}
            onClick={() => setParams({ status: t.s }, { replace: true })}
            className={`-mb-[1.5px] shrink-0 border-b-[3px] px-3 py-2.5 text-sm font-bold ${tab === t.s ? 'border-dz-red text-dz-red' : 'border-transparent text-ink-3 hover:text-ink'}`}
          >
            {t.l}
            {t.s && data?.counts[t.s] ? <span className="ml-1.5 rounded-full bg-soft px-1.5 text-xs">{data.counts[t.s]}</span> : null}
          </button>
        ))}
      </div>
      <ErrorBox error={error ? (error as Error).message : null} />
      {isLoading && <p className="text-ink-3">Loading…</p>}
      {!isLoading && !error && !data?.accounts.length && <Empty>{tab === 'PENDING' ? 'No accounts to check.' : 'None.'}</Empty>}
      {!!data?.accounts.length && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-3">
              <tr>
                <th className="px-4 py-3">Shop</th>
                <th className="px-4 py-3">Name on account</th>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3">Name match</th>
                <th className="px-4 py-3">Added</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {data.accounts.map((r) => {
                const s = r.stores[0];
                return (
                  <tr key={r.id} className="border-b border-line last:border-0 hover:bg-soft" data-bank-row={s?.name}>
                    <td className="px-4 py-3">
                      {s ? (
                        <Link to={`/stores/${s.id}`} className="block font-bold hover:text-dz-red">
                          {s.name}
                        </Link>
                      ) : (
                        <b className="block">—</b>
                      )}
                      <span className="text-xs text-ink-3">
                        {r.legalName}
                        {r.ownerName ? ` · owner ${r.ownerName}` : ''}
                        {r.stores.length > 1 ? ` · ${r.stores.length} shops` : ''}
                      </span>
                    </td>
                    <td className="px-4 py-3">{r.accountHolderName}</td>
                    <td className="px-4 py-3 font-mono">
                      ••••{r.accountNumberLast4}
                      <div className="text-xs text-ink-3">
                        {r.ifsc}
                        {r.bankName ? ` · ${r.bankName}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3">{pct(r.nameMatchScore)}</td>
                    <td className="px-4 py-3">{fmtDate(r.createdAt)}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${CHIP[r.verificationStatus][0]}`}>{CHIP[r.verificationStatus][1]}</span>
                      {r.reviewNote && <div className="mt-1 text-xs text-ink-3">{r.reviewNote}</div>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {r.verificationStatus === 'PENNY_DROP_PENDING' && s && (
                        <Button variant="outline" onClick={() => setOpen({ storeId: s.id, label: s.name })} data-check-bank={s.name}>
                          Check
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
      {open && <CheckBankModal storeId={open.storeId} label={open.label} onClose={() => setOpen(null)} />}
      <WaitingChanges />
    </div>
  );
}

/** Shown from this screen and from the store review's Payouts card. */
export function CheckBankModal({ storeId, label, onClose }: { storeId: string; label: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const full = useQuery({ queryKey: ['shop-bank-account', storeId], queryFn: () => api<Full>(`/admin/stores/${storeId}/bank-account`), staleTime: 0, gcTime: 0 });
  const decide = useMutation({
    mutationFn: (verdict: 'verify' | 'reject') => api(`/admin/stores/${storeId}/bank-account/${verdict}`, { method: 'POST', body: verdict === 'reject' ? { note: note.trim() } : {} }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['shop-bank-accounts'] });
      void qc.invalidateQueries({ queryKey: ['store', storeId] });
      onClose();
    },
  });
  const a = full.data?.account;
  const pending = a?.verificationStatus === 'PENNY_DROP_PENDING';
  return (
    <Modal title={`Check ${label}'s bank account`} onClose={onClose}>
      <p className="mb-4 text-sm text-ink-2">
        Compare it with the shop's cancelled cheque or passbook (the Bank proof document).{' '}
        <Link to={`/stores/${storeId}`} target="_blank" className="font-bold underline">
          Open the shop's documents
        </Link>
      </p>
      <ErrorBox error={full.error ? (full.error as Error).message : decide.error ? (decide.error as Error).message : null} />
      {full.isLoading && <p className="text-ink-3">Loading…</p>}
      {a && (
        <dl className="mb-5 grid grid-cols-[150px_1fr] gap-y-2 rounded-[12px] bg-soft p-4 text-sm">
          <dt className="text-ink-3">Name on account</dt>
          <dd className="font-bold">{a.accountHolderName}</dd>
          <dt className="text-ink-3">Account number</dt>
          <dd className="font-mono text-base font-bold tracking-wider" data-full-number>
            {a.accountNumber ?? '—'}
          </dd>
          <dt className="text-ink-3">IFSC</dt>
          <dd className="font-mono font-bold">
            {a.ifsc}
            {a.bankName ? <span className="font-sans font-normal text-ink-3"> · {a.bankName}</span> : null}
          </dd>
          <dt className="text-ink-3">Business name</dt>
          <dd>{full.data?.legalName}</dd>
          <dt className="text-ink-3">Owner</dt>
          <dd>{full.data?.ownerName ?? '—'}</dd>
          <dt className="text-ink-3">Name match</dt>
          <dd>{pct(a.nameMatchScore)}</dd>
        </dl>
      )}
      {a && !pending && <p className="text-sm text-ink-2">This account is already {CHIP[a.verificationStatus][1].toLowerCase()}.</p>}
      {pending &&
        (rejecting ? (
          <div className="space-y-3">
            <label className="block text-sm font-bold">
              What is wrong (the shop owner sees this)
              <input className={`${inputCls} mt-1 font-normal`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Name on the cheque is a different business" data-bank-reject-note />
            </label>
            <div className="flex gap-2">
              <Button onClick={() => decide.mutate('reject')} disabled={decide.isPending || note.trim().length < 5} data-bank-reject-go>
                Send back to the shop
              </Button>
              <Button variant="outline" onClick={() => setRejecting(false)} disabled={decide.isPending}>
                Back
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <Button variant="green" onClick={() => decide.mutate('verify')} disabled={decide.isPending} data-verify-bank>
              It matches: verify
            </Button>
            <Button variant="outline" onClick={() => setRejecting(true)} disabled={decide.isPending} data-bank-reject>
              It does not match
            </Button>
          </div>
        ))}
    </Modal>
  );
}
