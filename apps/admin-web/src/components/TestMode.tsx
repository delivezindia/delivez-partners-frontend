import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';
import { api, errorText } from '../lib/api';
import { CAN, can, type AdminRole } from '../lib/types';

/**
 * Rider test mode. ON = riders can mark "arrived" and "delivered" from anywhere (the location check is skipped), so the
 * flow can be tested without going to the pickup or the receiver. Codes, photos and checks stay as normal. OFF = normal.
 */
type TestMode = { enabled: boolean; updatedAt: string | null };
const KEY = ['rider-test-mode'];

export function useRiderTestMode() {
  return useQuery({ queryKey: KEY, queryFn: () => api<TestMode>('/admin/dispatch/test-mode'), refetchInterval: 15_000, retry: false });
}

/** The switch (Driver assignment screen). Only the roles that manage the team can change it; others see its state. */
export function TestModeButton({ role }: { role?: AdminRole }) {
  const qc = useQueryClient();
  const q = useRiderTestMode();
  const set = useMutation({
    mutationFn: (enabled: boolean) => api<TestMode>('/admin/dispatch/test-mode', { method: 'POST', body: { enabled } }),
    onSuccess: (data) => qc.setQueryData(KEY, data),
    onError: (e) => window.alert(errorText(e)),
  });
  if (!q.data) return null;
  const on = q.data.enabled;
  const allowed = can(role, CAN.team);
  const toggle = () => {
    if (!on && !window.confirm('Turn TEST MODE on?\n\nRiders will be able to mark "arrived" and "delivered" from anywhere — the location check is skipped for every rider and every order until you turn it off.\n\nPickup and delivery codes, photos and item checks stay as normal.')) return;
    set.mutate(!on);
  };
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      data-test-mode={on ? 'on' : 'off'}
      disabled={!allowed || set.isPending}
      title={allowed ? (on ? 'Riders can complete orders from anywhere. Click to go back to normal.' : 'Let riders complete orders without being at the location (for testing).') : 'Only the founder / head of ops can change test mode'}
      onClick={toggle}
      className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border-[1.5px] px-3.5 text-sm font-extrabold transition disabled:cursor-not-allowed disabled:opacity-60 ${on ? 'border-dz-red bg-dz-red text-white' : 'border-line bg-white text-ink hover:border-ink'}`}
    >
      <FlaskConical size={16} />
      Test mode
      <span className={`relative inline-block h-5 w-9 rounded-full ${on ? 'bg-white/35' : 'bg-line'}`} aria-hidden>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} />
      </span>
      <span>{on ? 'ON' : 'OFF'}</span>
    </button>
  );
}

/** Shown on every screen while test mode is on, so it is never left on by mistake. */
export function TestModeBanner() {
  const q = useRiderTestMode();
  if (!q.data?.enabled) return null;
  return (
    <div role="status" data-test-mode-banner className="bg-dz-red px-5 py-2 text-center text-sm font-extrabold text-white">
      <FlaskConical size={15} className="mr-1.5 inline -translate-y-px" />
      TEST MODE IS ON — riders can mark orders arrived and delivered from anywhere. Turn it off in Driver assignment when testing is done.
    </div>
  );
}
