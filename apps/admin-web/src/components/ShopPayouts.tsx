import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { api, errorText, useAuth } from '../lib/api';
import { apiUrl } from '../lib/config';
import { Card, ErrorBox } from './ui';

type Next =
  | { state: 'OFF' | 'SETTING_UP' | 'UNAVAILABLE' }
  | {
      state: 'PAYING' | 'BANK_CHANGE' | 'DUE' | 'WAITING' | 'NONE';
      asOf: string;
      cycleDays: number;
      paying: { amount: number; approved: boolean } | null;
      due: { amount: number; orders: number; sales: number; fees: number; refunds: number; adjustments: number; reserveHeld: number; reserveReleased: number };
      notYetDue: { online: number; from: string | null; cash: number };
      onHold: number;
      reserve: { held: number; nextReleaseOn: string | null };
      bank?: { paidTo: string | null; newAccount: string | null };
    };
type Payout = { id: string; periodStart: string; periodEnd: string; grossSales: number; commission: number; refunds: number; adjustments: number; netPayable: number; status: string; utr: string | null; paidAt: string | null; hasStatement?: boolean };
type ShopPayouts = { next: Next; vault: { merchant: string; run: string | null } | null; totalPaid: number; lastPaidAt: string | null; payouts: Payout[] };

/** ₹1,200 for whole rupees, ₹1,058.40 when there are paise. */
const rs = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', paise % 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`;
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—');

/** What the shop sees on its Payouts card, in one line, so support can read it out on the phone. */
function nextLine(n: Next): string {
  switch (n.state) {
    case 'OFF':
      return 'Delivez Vault is not connected on this server, so the next payout cannot be shown.';
    case 'SETTING_UP':
      return 'Finance has not yet set this shop up for payouts in Vault (it is set up from the shop’s first order or profile).';
    case 'UNAVAILABLE':
      return 'Vault could not be reached just now. Try again in a few minutes.';
    case 'PAYING':
      return `${rs(n.paying!.amount)} is in a payment ${n.paying!.approved ? 'approved by finance and being sent' : 'waiting for finance approval'}.`;
    case 'BANK_CHANGE':
      return n.bank?.newAccount
        ? `${rs(n.due.amount)} is ready but held: the partner app has account ••${n.bank.newAccount} and Vault pays ••${n.bank.paidTo ?? '—'}. Finance approves the bank change on Vault’s Settlement configuration, or confirms paying the old account in the run.`
        : `${rs(n.due.amount)} is ready but held until finance approves the shop’s new payout account.`;
    case 'DUE':
      return `${rs(n.due.amount)} is ready for the next payment (${n.due.orders} order${n.due.orders === 1 ? '' : 's'}).`;
    case 'WAITING':
      return `Nothing ready yet: ${rs(n.notYetDue.online + n.notYetDue.cash)} is still inside the ${n.cycleDays}-day payout cycle or not yet banked.`;
    default:
      return 'Nothing is owed to the shop right now.';
  }
}

/** A shop's payouts for finance and support: next payout as the shop sees it, payout history and statements. */
export function ShopPayoutsCard({ storeId }: { storeId: string }) {
  const { data, isLoading, error } = useQuery({ queryKey: ['store-payouts', storeId], queryFn: () => api<ShopPayouts>(`/admin/stores/${storeId}/payouts`) });
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const download = async (p: Payout) => {
    setBusy(p.id);
    setFailed(null);
    try {
      const res = await fetch(apiUrl(`/v1/admin/stores/${storeId}/payouts/${p.id}/statement.csv`), { headers: { authorization: `Bearer ${useAuth.getState().accessToken ?? ''}` } });
      if (!res.ok) {
        const e = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(e?.error?.message ?? 'The statement could not be downloaded.');
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await res.blob());
      a.download = `delivez-payout-${(p.paidAt ?? p.periodEnd).slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'The statement could not be downloaded.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card title="Payouts">
      {isLoading ? (
        <p className="text-ink-3">Loading…</p>
      ) : error || !data ? (
        <ErrorBox error={errorText(error)} />
      ) : (
        <div className="space-y-4" data-store-payouts={data.next.state}>
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-ink-3">Next payout</p>
            <p className="mt-1 text-sm" data-next-line>{nextLine(data.next)}</p>
            {"bank" in data.next && data.next.bank?.paidTo && (
              <p className={`mt-1 text-xs ${data.next.bank.newAccount ? "font-bold text-dz-red" : "text-ink-3"}`} data-paid-to>
                Vault pays account ••{data.next.bank.paidTo}
                {data.next.bank.newAccount ? `; the partner app has ••${data.next.bank.newAccount}. Runs leave this shop out until finance approves the bank change in Vault or confirms the old account.` : "."}
              </p>
            )}
            {'due' in data.next && (data.next.notYetDue.online > 0 || data.next.notYetDue.cash > 0 || data.next.onHold > 0 || data.next.reserve.held > 0) && (
              <ul className="mt-2 space-y-0.5 text-xs text-ink-2">
                {data.next.notYetDue.online > 0 && <li>{rs(data.next.notYetDue.online)} online payments not due yet{data.next.notYetDue.from ? `, ready from ${day(data.next.notYetDue.from)}` : ''}</li>}
                {data.next.notYetDue.cash > 0 && <li>{rs(data.next.notYetDue.cash)} rider cash not yet banked</li>}
                {data.next.onHold > 0 && <li>{rs(data.next.onHold)} on hold for an open dispute or chargeback</li>}
                {data.next.reserve.held > 0 && <li>{rs(data.next.reserve.held)} reserve held{data.next.reserve.nextReleaseOn ? `, next release ${day(data.next.reserve.nextReleaseOn)}` : ''}</li>}
              </ul>
            )}
            {data.vault && (
              <p className="mt-2 text-xs text-ink-3">
                In Vault: merchant <b>{data.vault.merchant}</b>
                {data.vault.run && <> · settlement run <b>{data.vault.run}</b></>}
              </p>
            )}
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-ink-3">Paid</p>
            {data.payouts.length === 0 ? (
              <p className="mt-1 text-sm text-ink-3">No payouts yet.</p>
            ) : (
              <>
                <p className="mt-1 text-sm">
                  {rs(data.totalPaid)} in the last {data.payouts.length} payout{data.payouts.length === 1 ? '' : 's'}; the latest on {day(data.lastPaidAt)}.
                </p>
                <ul className="mt-2 divide-y divide-line text-sm">
                  {data.payouts.slice(0, 12).map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-payout-row>
                      <span>
                        <b>{rs(p.netPayable)}</b> · orders up to {day(p.periodEnd)}
                        <span className="block text-xs text-ink-3">
                          {p.status === 'PAID' ? `Paid ${day(p.paidAt ?? p.periodEnd)}${p.utr ? ` · UTR ${p.utr}` : ''}` : p.status.replace(/_/g, ' ').toLowerCase()}
                        </span>
                      </span>
                      {p.hasStatement && (
                        <button type="button" onClick={() => void download(p)} disabled={busy === p.id} className="inline-flex items-center gap-1 text-xs font-bold underline disabled:opacity-50" data-admin-statement>
                          <Download className="h-3.5 w-3.5" aria-hidden /> {busy === p.id ? 'Downloading…' : 'Statement'}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {failed && <p className="mt-2 text-sm font-bold text-dz-red">{failed}</p>}
          </div>
        </div>
      )}
    </Card>
  );
}
