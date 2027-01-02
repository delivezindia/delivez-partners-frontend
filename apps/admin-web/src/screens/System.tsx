import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { api, errorText } from '../lib/api';
import { Button, Card, ErrorBox, PageHead } from '../components/ui';

type Level = 'ok' | 'warn' | 'error';
interface Status {
  overall: Level;
  checks: { level: Level; area: string; message: string }[];
  build: { version: string; commit: string | null; commitDate: string | null; startedAt: string; node: string; environment: string; uptimeSeconds: number };
  database: { ok: boolean; latencyMs: number };
  redis: { mode: 'redis' | 'memory'; ok: boolean };
  push: { sender: { mode: 'firebase' | 'log'; projectId: string | null; problem: string | null }; webReady: boolean; missingWebSettings: string[]; activeDevices: number; last24h: { sent: number; failed: number } };
  sms: { provider: string; whatsapp: string; templates: { code: string; set: boolean }[]; last24h: Record<string, number> };
  login: { codesShownOnScreen: boolean };
  addresses: { publicApiUrl: string | null; corsOrigins: string[]; partnersWebUrl: string | null };
  uploads: { dir: string; writable: boolean };
}

const ICON = {
  ok: <CheckCircle2 className="h-5 w-5 shrink-0 text-dz-green" aria-label="OK" />,
  warn: <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" aria-label="Warning" />,
  error: <XCircle className="h-5 w-5 shrink-0 text-dz-red" aria-label="Problem" />,
};
const OVERALL: Record<Level, { text: string; cls: string }> = {
  ok: { text: 'All systems working', cls: 'bg-dz-green-soft text-dz-green border-dz-green' },
  warn: { text: 'Working, with warnings', cls: 'bg-amber-50 text-amber-800 border-amber-400' },
  error: { text: 'Something needs fixing', cls: 'bg-dz-red-soft text-dz-red border-dz-red' },
};
const ago = (s: number) => (s < 3600 ? `${Math.round(s / 60)} min` : s < 86_400 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86_400)} days`);
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—');

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-line py-1.5 text-sm last:border-0">
      <span className="text-ink-3">{label}</span>
      <span className="text-right font-semibold">{children}</span>
    </div>
  );
}

/** Is this server set up correctly? Push, SMS, database, Redis, uploads, version — no secret values shown. */
export default function System() {
  const q = useQuery({ queryKey: ['system-status'], queryFn: () => api<Status>('/admin/system/status'), refetchInterval: 30_000 });
  const check = useMutation({ mutationFn: () => api<{ ok: boolean; error?: string; ms: number }>('/admin/system/push-check', { method: 'POST' }) });
  const s = q.data;

  return (
    <div className="space-y-5">
      <PageHead
        title="System"
        sub="Is this server set up correctly? Shows on/off states only — never passwords or keys."
        actions={
          <Button variant="outline" onClick={() => void q.refetch()} disabled={q.isFetching}>
            <RefreshCw className={`h-4 w-4 ${q.isFetching ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        }
      />
      <ErrorBox error={q.error ? errorText(q.error) : null} />
      {s && (
        <>
          <div className={`flex flex-wrap items-center justify-between gap-3 rounded-[14px] border-[1.5px] px-5 py-4 ${OVERALL[s.overall].cls}`} data-overall={s.overall}>
            <b className="flex items-center gap-2 text-lg">{ICON[s.overall]} {OVERALL[s.overall].text}</b>
            <span className="text-sm font-semibold">
              Version {s.build.version}
              {s.build.commit && ` · ${s.build.commit}`} · {s.build.environment} · up {ago(s.build.uptimeSeconds)}
            </span>
          </div>

          {s.login.codesShownOnScreen && s.build.environment === 'production' && (
            <p className="rounded-[14px] border-[1.5px] border-dz-red bg-dz-red-soft px-5 py-3 font-semibold text-dz-red" role="alert">
              Test mode is ON: login codes are shown on screen, so anyone can sign in as any number. Turn off OTP_SHOW_IN_RESPONSE (or connect MSG91) before real partners use the app.
            </p>
          )}

          <Card title="Checks">
            <ul className="divide-y divide-line">
              {s.checks.map((c, i) => (
                <li key={i} className="flex items-start gap-3 py-2.5" data-level={c.level}>
                  {ICON[c.level]}
                  <span className="w-24 shrink-0 font-bold">{c.area}</span>
                  <span className="text-sm">{c.message}</span>
                </li>
              ))}
            </ul>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card
              title="Push notifications"
              actions={
                <Button variant="dark" className="min-h-9 px-3 text-sm" disabled={check.isPending} onClick={() => check.mutate()}>
                  {check.isPending ? 'Checking…' : 'Check Firebase connection'}
                </Button>
              }
            >
              {check.data && (
                <p className={`mb-3 flex items-start gap-2 rounded-lg px-3 py-2 text-sm font-semibold ${check.data.ok ? 'bg-dz-green-soft text-dz-green' : 'bg-dz-red-soft text-dz-red'}`} data-push-check={check.data.ok ? 'ok' : 'fail'}>
                  {check.data.ok ? ICON.ok : ICON.error}
                  {check.data.ok ? `Firebase accepted the key (${check.data.ms} ms). Server-side push is working.` : check.data.error}
                </p>
              )}
              {check.error && <ErrorBox error={errorText(check.error)} />}
              <Row label="Sending">{s.push.sender.mode === 'firebase' ? `Firebase · ${s.push.sender.projectId}` : 'Not sending (log only)'}</Row>
              <Row label="Browsers can turn on alerts">{s.push.webReady ? 'Yes' : `No — missing ${s.push.missingWebSettings.join(', ')}`}</Row>
              <Row label="Devices with alerts on">{s.push.activeDevices}</Row>
              <Row label="Last 24 h">{s.push.last24h.sent} sent · {s.push.last24h.failed} failed</Row>
              {s.push.activeDevices === 0 && <p className="mt-2 text-xs text-ink-3">No device has turned on alerts on this server yet. Open the Partners app → Notifications → Turn on alerts.</p>}
            </Card>

            <Card title="SMS & WhatsApp">
              <Row label="SMS">{s.sms.provider === 'DEV' ? 'Not connected (DEV)' : s.sms.provider}</Row>
              <Row label="WhatsApp">{s.sms.whatsapp === 'DEV' ? 'Not connected (DEV)' : s.sms.whatsapp}</Row>
              <Row label="Login codes on screen">{s.login.codesShownOnScreen ? 'Yes (test mode)' : 'No'}</Row>
              <Row label="MSG91 templates">
                {s.sms.templates.filter((t) => t.set).length}/{s.sms.templates.length} set
              </Row>
              <Row label="Last 24 h">{Object.entries(s.sms.last24h).map(([k, v]) => `${v} ${k.toLowerCase().replace(/_/g, ' ')}`).join(' · ') || 'none'}</Row>
            </Card>

            <Card title="Server">
              <Row label="Database">{s.database.ok ? `Connected · ${s.database.latencyMs} ms` : 'NOT reachable'}</Row>
              <Row label="Redis">{s.redis.mode === 'memory' ? 'Not configured (in-memory)' : s.redis.ok ? 'Connected' : 'NOT reachable'}</Row>
              <Row label="Uploads folder">{s.uploads.writable ? 'Writable' : 'NOT writable'}</Row>
              <Row label="Version">
                {s.build.version}
                {s.build.commit ? ` (${s.build.commit}, ${when(s.build.commitDate)})` : ''}
              </Row>
              <Row label="Started">{when(s.build.startedAt)}</Row>
              <Row label="Node.js">{s.build.node}</Row>
            </Card>

            <Card title="Addresses">
              <Row label="API (PUBLIC_API_URL)">{s.addresses.publicApiUrl ?? '— (same domain)'}</Row>
              <Row label="Partners app">{s.addresses.partnersWebUrl ?? '—'}</Row>
              <Row label="Allowed frontends">{s.addresses.corsOrigins.length ? s.addresses.corsOrigins.map((o) => <span key={o} className="block">{o}</span>) : '— (localhost only)'}</Row>
            </Card>
          </div>
        </>
      )}
      <AppErrors />
    </div>
  );
}

interface AppError {
  id: string;
  source: 'API' | 'PARTNERS' | 'ADMIN' | 'LOCAL' | 'RIDER';
  message: string;
  stack: string | null;
  where: string | null;
  release: string | null;
  count: number;
  firstSeenAt: string;
  lastSeenAt: string;
  lastCorrelationId: string | null;
  userAgent: string | null;
  resolvedAt: string | null;
}
const SOURCE: Record<AppError['source'], string> = { API: 'API', PARTNERS: 'Partner app', ADMIN: 'Admin console', LOCAL: 'Customer app', RIDER: 'Rider app' };
const STATES = [
  ['open', 'Not fixed'],
  ['fixed', 'Marked fixed'],
  ['all', 'All'],
] as const;

/** Errors people hit in the apps and the API, grouped; mark one fixed after a fix is deployed. */
function AppErrors() {
  const [state, setState] = useState<(typeof STATES)[number][0]>('open');
  const [source, setSource] = useState<'' | AppError['source']>('');
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['app-errors', state, source],
    queryFn: () => api<{ items: AppError[]; open: number; last24h: number }>(`/admin/system/errors?state=${state}${source ? `&source=${source}` : ''}`),
    refetchInterval: 60_000,
    staleTime: 0, // switching tabs shows the latest, not a cached list
  });
  const act = useMutation({
    mutationFn: ({ id, to }: { id: string; to: 'resolve' | 'reopen' }) => api(`/admin/system/errors/${id}/${to}`, { method: 'POST' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['app-errors'] });
      void qc.invalidateQueries({ queryKey: ['system-status'] });
    },
  });
  const d = q.data;

  return (
    <Card
      title={`App errors${d ? ` · ${d.open} not fixed` : ''}`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-line p-0.5" role="tablist" aria-label="Which errors">
            {STATES.map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={state === k} onClick={() => setState(k)} className={`rounded-md px-3 py-1 text-sm font-bold ${state === k ? 'bg-ink text-white' : 'text-ink-2'}`}>
                {label}
              </button>
            ))}
          </div>
          <select aria-label="From" value={source} onChange={(e) => setSource(e.target.value as typeof source)} className="h-9 rounded-lg border border-line bg-white px-2 text-sm font-semibold">
            <option value="">Every app</option>
            {Object.entries(SOURCE).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </div>
      }
    >
      <p className="mb-3 text-sm text-ink-3">
        Screens that crashed and server errors, grouped: the same error again only adds to its count. Numbers, emails and tokens are removed before anything is stored. Mark an error fixed once the fix is live — it opens again by itself if it comes back.
      </p>
      <ErrorBox error={q.error ? errorText(q.error) : act.error ? errorText(act.error) : null} />
      {d && d.items.length === 0 && (
        <p className="flex items-center gap-2 py-3 text-sm font-semibold text-dz-green" data-errors-empty>
          {ICON.ok} {state === 'open' ? 'No errors waiting for a fix.' : 'Nothing here.'}
        </p>
      )}
      <ul className="divide-y divide-line">
        {d?.items.map((e) => (
          <li key={e.id} className="py-3" data-app-error={e.source}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="break-words font-mono text-sm font-bold">{e.message}</p>
                <p className="mt-1 text-xs text-ink-3">
                  <b className="text-ink-2">{SOURCE[e.source]}</b>
                  {e.where && <> · {e.where}</>} · {e.count} time{e.count === 1 ? '' : 's'} · last {when(e.lastSeenAt)} · first {when(e.firstSeenAt)}
                  {e.release && <> · build {e.release}</>}
                  {e.resolvedAt && <> · marked fixed {when(e.resolvedAt)}</>}
                </p>
              </div>
              {e.resolvedAt ? (
                <Button variant="outline" className="min-h-9 px-3 text-sm" disabled={act.isPending} onClick={() => act.mutate({ id: e.id, to: 'reopen' })}>
                  Open again
                </Button>
              ) : (
                <Button variant="dark" className="min-h-9 px-3 text-sm" disabled={act.isPending} onClick={() => act.mutate({ id: e.id, to: 'resolve' })}>
                  Mark fixed
                </Button>
              )}
            </div>
            {(e.stack || e.lastCorrelationId || e.userAgent) && (
              <details className="mt-2">
                <summary className="cursor-pointer text-xs font-bold text-ink-2">Details for the developers</summary>
                {e.lastCorrelationId && <p className="mt-1 text-xs text-ink-3">Request id (search the API log for it): <span className="font-mono">{e.lastCorrelationId}</span></p>}
                {e.userAgent && <p className="mt-1 text-xs text-ink-3">Browser: {e.userAgent}</p>}
                {e.stack && <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-soft p-3 text-xs leading-relaxed">{e.stack}</pre>}
              </details>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
