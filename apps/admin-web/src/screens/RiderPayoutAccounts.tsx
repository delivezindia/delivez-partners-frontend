import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { Button, Card, Empty, ErrorBox, fmtDate, inputCls, Modal, PageHead } from '../components/ui';

type Status = 'PENDING' | 'VERIFIED' | 'REJECTED';
interface Row {
  riderId: string;
  riderCode: string;
  riderName: string | null;
  riderStatus: string;
  hub: string | null;
  applicationId: string | null;
  accountHolderName: string;
  accountNumberLast4: string;
  ifsc: string;
  status: Status;
  reviewNote: string | null;
  updatedAt: string;
}
interface Full {
  riderId: string;
  riderCode: string;
  riderName: string | null;
  account: (Omit<Row, 'riderId' | 'riderCode' | 'riderName' | 'riderStatus' | 'hub' | 'applicationId'> & { accountNumber: string }) | null;
}

const TABS: { s: Status | ''; l: string }[] = [
  { s: 'PENDING', l: 'To check' },
  { s: 'VERIFIED', l: 'Checked' },
  { s: 'REJECTED', l: 'Not accepted' },
  { s: '', l: 'All' },
];
const CHIP: Record<Status, string> = {
  PENDING: 'border-dz-yellow-strong bg-dz-yellow-soft',
  VERIFIED: 'border-dz-green bg-dz-green-soft text-dz-green',
  REJECTED: 'border-dz-red text-dz-red',
};
const LABEL: Record<Status, string> = { PENDING: 'To check', VERIFIED: 'Checked', REJECTED: 'Not accepted' };

/**
 * Riders' payout accounts: the rider types the account into the rider app; ops compare it with the bank proof
 * (cancelled cheque or passbook) sent at sign-up. A checked account goes to Delivez Vault, which pays riders into it.
 */
export default function RiderPayoutAccounts() {
  const [params, setParams] = useSearchParams();
  const status = (params.get('status') ?? 'PENDING') as Status | '';
  const [open, setOpen] = useState<Row | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ['rider-payout-accounts', status],
    queryFn: () => api<{ counts: Partial<Record<Status, number>>; accounts: Row[] }>(`/admin/riders/payout-accounts${status ? `?status=${status}` : ''}`),
    refetchInterval: 30_000,
  });
  return (
    <div className="space-y-5">
      <PageHead
        title="Rider payout accounts"
        sub="Check each account against the rider's bank proof before riders are paid into it. Checked accounts are sent to Delivez Vault for rider payouts."
        actions={
          <Link to="/riders" className="text-sm font-bold underline">
            Back to riders
          </Link>
        }
      />
      <div className="flex gap-1 overflow-x-auto border-b-[1.5px] border-line" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.l}
            role="tab"
            aria-selected={status === t.s}
            onClick={() => setParams({ status: t.s }, { replace: true })}
            className={`-mb-[1.5px] shrink-0 border-b-[3px] px-3 py-2.5 text-sm font-bold ${status === t.s ? 'border-dz-red text-dz-red' : 'border-transparent text-ink-3 hover:text-ink'}`}
          >
            {t.l}
            {t.s && data?.counts[t.s] ? <span className="ml-1.5 rounded-full bg-soft px-1.5 text-xs">{data.counts[t.s]}</span> : null}
          </button>
        ))}
      </div>
      <ErrorBox error={error ? (error as Error).message : null} />
      {isLoading && <p className="text-ink-3">Loading…</p>}
      {!isLoading && !error && !data?.accounts.length && <Empty>{status === 'PENDING' ? 'No accounts to check. Riders add them in the rider app.' : 'None.'}</Empty>}
      {!!data?.accounts.length && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-3">
              <tr>
                <th className="px-4 py-3">Rider</th>
                <th className="px-4 py-3">Account holder</th>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3">Entered</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {data.accounts.map((r) => (
                <tr key={r.riderId} className="border-b border-line last:border-0 hover:bg-soft" data-payout-row={r.riderCode}>
                  <td className="px-4 py-3">
                    <b className="block">{r.riderName ?? 'No name yet'}</b>
                    <span className="text-xs text-ink-3">
                      {r.riderCode}
                      {r.hub ? ` · ${r.hub}` : ''}
                    </span>
                  </td>
                  <td className="px-4 py-3">{r.accountHolderName}</td>
                  <td className="px-4 py-3 font-mono">
                    ••••{r.accountNumberLast4}
                    <div className="text-xs text-ink-3">{r.ifsc}</div>
                  </td>
                  <td className="px-4 py-3">{fmtDate(r.updatedAt)}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${CHIP[r.status]}`}>{LABEL[r.status]}</span>
                    {r.reviewNote && <div className="mt-1 text-xs text-ink-3">{r.reviewNote}</div>}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {r.status === 'PENDING' && (
                      <Button variant="outline" onClick={() => setOpen(r)} data-check-payout={r.riderCode}>
                        Check
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {open && <CheckModal row={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function CheckModal({ row, onClose }: { row: Row; onClose: () => void }) {
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const full = useQuery({ queryKey: ['rider-payout-account', row.riderId], queryFn: () => api<Full>(`/admin/riders/${row.riderId}/payout-account`), staleTime: 0, gcTime: 0 });
  const decide = useMutation({
    mutationFn: (verdict: 'verify' | 'reject') => api(`/admin/riders/${row.riderId}/payout-account/${verdict}`, { method: 'POST', body: verdict === 'reject' ? { note: note.trim() } : {} }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['rider-payout-accounts'] });
      onClose();
    },
  });
  const a = full.data?.account;
  return (
    <Modal title={`Check ${row.riderCode}'s account`} onClose={onClose}>
      <p className="mb-4 text-sm text-ink-2">
        Compare it with the rider's bank proof (cancelled cheque or passbook).
        {row.applicationId && (
          <>
            {' '}
            <Link to={`/riders/${row.applicationId}`} target="_blank" className="font-bold underline">
              Open the rider's documents
            </Link>
          </>
        )}
      </p>
      <ErrorBox error={full.error ? (full.error as Error).message : decide.error ? (decide.error as Error).message : null} />
      {full.isLoading && <p className="text-ink-3">Loading…</p>}
      {a && (
        <dl className="mb-5 grid grid-cols-[150px_1fr] gap-y-2 rounded-[12px] bg-soft p-4 text-sm">
          <dt className="text-ink-3">Name on account</dt>
          <dd className="font-bold">{a.accountHolderName}</dd>
          <dt className="text-ink-3">Account number</dt>
          <dd className="font-mono text-base font-bold tracking-wider" data-full-number>
            {a.accountNumber}
          </dd>
          <dt className="text-ink-3">IFSC</dt>
          <dd className="font-mono font-bold">{a.ifsc}</dd>
          <dt className="text-ink-3">Rider</dt>
          <dd>{full.data?.riderName ?? '—'}</dd>
        </dl>
      )}
      {rejecting ? (
        <div className="space-y-3">
          <label className="block text-sm font-bold">
            What is wrong (the rider sees this)
            <input className={`${inputCls} mt-1 font-normal`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Account number does not match the cheque" data-reject-note />
          </label>
          <div className="flex gap-2">
            <Button onClick={() => decide.mutate('reject')} disabled={decide.isPending || note.trim().length < 5}>
              Send back to the rider
            </Button>
            <Button variant="outline" onClick={() => setRejecting(false)} disabled={decide.isPending}>
              Back
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button variant="green" onClick={() => decide.mutate('verify')} disabled={!a || decide.isPending} data-verify-payout>
            It matches: mark checked
          </Button>
          <Button variant="outline" onClick={() => setRejecting(true)} disabled={!a || decide.isPending}>
            It does not match
          </Button>
        </div>
      )}
    </Modal>
  );
}
