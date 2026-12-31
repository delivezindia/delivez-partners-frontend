import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { downloadFile } from '../../lib/download';
import { useAuth } from '../../lib/auth-store';
import { errorMessageOf, fieldErrorsOf, rupees, uploadDocument, type OnboardingView } from '../../lib/onboarding';
import type { PartnerRole } from '../../lib/types';
import { Card, Chips, CuisinePicker, Field, Stepper, TextArea, TextInput, Toggle } from '../../components/form';
import { DocumentUpload } from '../../components/DocumentUpload';
import { Button, ErrorText } from '../../components/ui';
import { useStoreContext } from './StoreLayout';
import { toast } from '../../components/feedback';
import { useI18n, type LanguageCode } from '../../lib/i18n';
import { PinForm } from './SwitchUser';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface Timing {
  dayOfWeek: number;
  opensAt: string;
  closesAt: string;
}
interface SettingsResponse {
  store: Record<string, unknown> & {
    vertical: string;
    name: string;
    phone: string | null;
    addressLine1: string | null;
    description: string | null;
    cuisines: string[];
    whatsappPhone: string | null;
    email: string | null;
    timings: Timing[];
    holidays: { id: string; date: string; reason: string | null }[];
  };
  hours: { openNow: boolean; nextOpening: string | null };
}

const ALL: PartnerRole[] = ['OWNER', 'MANAGER', 'KITCHEN_LEAD', 'COUNTER_STAFF', 'PHARMACIST', 'ACCOUNTANT'];
const SECTIONS: { key: string; label: string; roles: PartnerRole[] }[] = [
  { key: 'profile', label: 'Store profile', roles: ['OWNER', 'MANAGER'] },
  { key: 'hours', label: 'Hours & holidays', roles: ['OWNER', 'MANAGER'] },
  { key: 'operations', label: 'Delivery & operations', roles: ['OWNER', 'MANAGER'] },
  { key: 'ai', label: 'AI controls', roles: ['OWNER', 'MANAGER'] },
  { key: 'documents', label: 'Documents', roles: ['OWNER', 'MANAGER'] },
  { key: 'bank', label: 'Bank & payouts', roles: ['OWNER', 'ACCOUNTANT'] },
  { key: 'legal', label: 'Agreements', roles: ALL },
  { key: 'me', label: 'My PIN & language', roles: ALL },
];

// P25 Settings
export default function Settings() {
  const { storeId, role } = useStoreContext();
  const [params, setParams] = useSearchParams();
  const allowed = SECTIONS.filter((s) => s.roles.includes(role));
  const tab = allowed.find((s) => s.key === params.get('tab'))?.key ?? allowed[0].key;
  const canEdit = role === 'OWNER' || role === 'MANAGER';
  const settings = useQuery({ queryKey: ['settings', storeId], queryFn: () => api<SettingsResponse>(`/partners/stores/${storeId}/settings`), enabled: canEdit });

  return (
    <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      <nav className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="Settings sections">
        {allowed.map((s) => (
          <button
            key={s.key}
            onClick={() => setParams({ tab: s.key }, { replace: true })}
            className={`whitespace-nowrap rounded-xl px-3 py-2.5 text-left text-sm font-bold transition ${tab === s.key ? 'bg-white text-dz-red shadow-sm ring-1 ring-line' : 'text-ink-2 hover:bg-white'}`}
          >
            {s.label}
          </button>
        ))}
      </nav>
      <div className="min-w-0">
        <h1 className="mb-5 text-[clamp(28px,3.5vw,40px)]">{SECTIONS.find((s) => s.key === tab)?.label}</h1>
        {canEdit && settings.isLoading && ['profile', 'hours', 'operations', 'ai'].includes(tab) && <p className="text-ink-3">Loading…</p>}
        {settings.data && tab === 'profile' && <ProfileSection s={settings.data.store} />}
        {settings.data && tab === 'hours' && <HoursSection data={settings.data} />}
        {settings.data && tab === 'operations' && <OperationsSection s={settings.data.store} />}
        {settings.data && tab === 'ai' && <AiSection s={settings.data.store} />}
        {tab === 'documents' && <DocumentsSection />}
        {tab === 'bank' && <BankSection />}
        {tab === 'legal' && <LegalSection />}
        {tab === 'me' && <MeSection />}
      </div>
    </div>
  );
}

/** PATCH /settings with a saved/error line. */
function useSaveSettings() {
  const { storeId } = useStoreContext();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Record<string, unknown>) => api<SettingsResponse>(`/partners/stores/${storeId}/settings`, { method: 'PATCH', body: patch }),
    onSuccess: (data) => {
      qc.setQueryData(['settings', storeId], data);
      void qc.invalidateQueries({ queryKey: ['store', storeId] });
    },
  });
}

function SaveBar({ m, onSave, children }: { m: ReturnType<typeof useSaveSettings>; onSave: () => void; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 pt-2">
      <Button onClick={onSave} disabled={m.isPending}>
        {m.isPending ? 'Saving…' : 'Save changes'}
      </Button>
      {m.isSuccess && !m.isPending && <span className="text-sm font-bold text-dz-green">✓ Saved</span>}
      {m.error && <ErrorText>{errorMessageOf(m.error)}</ErrorText>}
      {children}
    </div>
  );
}

function ProfileSection({ s }: { s: SettingsResponse['store'] }) {
  const save = useSaveSettings();
  const [f, setF] = useState({ description: s.description ?? '', whatsappPhone: s.whatsappPhone ?? '', email: s.email ?? '' });
  const [cuisines, setCuisines] = useState<string[]>(s.cuisines);
  const errors = fieldErrorsOf(save.error);
  return (
    <div className="space-y-5">
      <Card title="Shown to customers">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Store name" hint="Contact support to rename a live store">
            <TextInput value={s.name} disabled />
          </Field>
          <Field label="Address" hint="Contact support to move your store">
            <TextInput value={s.addressLine1 ?? ''} disabled />
          </Field>
          <Field label="Description" error={errors.description} className="sm:col-span-2">
            <TextArea value={f.description} maxLength={300} onChange={(e) => setF({ ...f, description: e.target.value })} />
          </Field>
        </div>
        {s.vertical === 'EAT' && (
          <Field label="Cuisines" className="mt-4">
            <CuisinePicker value={cuisines} onChange={setCuisines} />
          </Field>
        )}
      </Card>
      <Card title="Contact">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone (login)" hint="Your login number">
            <TextInput value={s.phone ?? ''} disabled />
          </Field>
          <Field label="WhatsApp number" error={errors.whatsappPhone}>
            <TextInput value={f.whatsappPhone} onChange={(e) => setF({ ...f, whatsappPhone: e.target.value })} />
          </Field>
          <Field label="Email" error={errors.email}>
            <TextInput type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </Field>
        </div>
      </Card>
      <SaveBar m={save} onSave={() => save.mutate({ ...f, ...(s.vertical === 'EAT' ? { cuisines } : {}) })} />
    </div>
  );
}

function HoursSection({ data }: { data: SettingsResponse }) {
  const { storeId } = useStoreContext();
  const qc = useQueryClient();
  const [slots, setSlots] = useState<Timing[]>(data.store.timings.map(({ dayOfWeek, opensAt, closesAt }) => ({ dayOfWeek, opensAt, closesAt })));
  const [holiday, setHoliday] = useState({ date: '', reason: '' });
  const put = (d: SettingsResponse) => qc.setQueryData(['settings', storeId], d);
  const saveHours = useMutation({ mutationFn: () => api<SettingsResponse>(`/partners/stores/${storeId}/timings`, { method: 'PUT', body: { timings: slots } }), onSuccess: (d) => (put(d), void qc.invalidateQueries({ queryKey: ['store', storeId] })) });
  const addHoliday = useMutation({ mutationFn: () => api<SettingsResponse>(`/partners/stores/${storeId}/holidays`, { method: 'POST', body: { date: holiday.date, reason: holiday.reason || undefined } }), onSuccess: (d) => (put(d), setHoliday({ date: '', reason: '' })) });
  const removeHoliday = useMutation({ mutationFn: (id: string) => api<SettingsResponse>(`/partners/stores/${storeId}/holidays/${id}`, { method: 'DELETE' }), onSuccess: put });

  const update = (i: number, patch: Partial<Timing>) => setSlots((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-5">
      <p className={`rounded-xl px-4 py-3 text-sm font-semibold ${data.hours.openNow ? 'bg-dz-green-soft text-dz-green' : 'bg-soft text-ink-2'}`}>
        {data.hours.openNow ? 'Within opening hours now.' : `Outside opening hours now${data.hours.nextOpening ? ` — next opening ${data.hours.nextOpening}` : ''}.`} Your store closes and reopens automatically on this schedule.
      </p>
      <Card title="Weekly hours">
        <div className="space-y-4">
          {DAYS.map((day, d) => {
            const daySlots = slots.map((s, i) => ({ ...s, i })).filter((s) => s.dayOfWeek === d);
            return (
              <div key={day} className="flex flex-wrap items-start gap-3 border-b border-line pb-3 last:border-0">
                <span className="w-24 pt-2.5 font-bold">{day}</span>
                <div className="flex-1 space-y-2">
                  {daySlots.length === 0 && <p className="pt-2.5 text-sm text-ink-3">Closed</p>}
                  {daySlots.map((s) => (
                    <div key={s.i} className="flex flex-wrap items-center gap-2">
                      <input type="time" value={s.opensAt} onChange={(e) => update(s.i, { opensAt: e.target.value })} className="h-11 rounded-[9px] border-[1.5px] border-line px-2" aria-label={`${day} opens`} />
                      <span className="text-ink-3">to</span>
                      <input type="time" value={s.closesAt} onChange={(e) => update(s.i, { closesAt: e.target.value })} className="h-11 rounded-[9px] border-[1.5px] border-line px-2" aria-label={`${day} closes`} />
                      <button type="button" onClick={() => setSlots((x) => x.filter((_, j) => j !== s.i))} className="px-2 text-sm font-bold text-ink-3 hover:text-dz-red" aria-label="Remove slot">
                        ✕
                      </button>
                      {s.closesAt <= s.opensAt && <span className="text-xs font-semibold text-dz-red">Closing must be after opening</span>}
                    </div>
                  ))}
                </div>
                <button type="button" onClick={() => setSlots((x) => [...x, { dayOfWeek: d, opensAt: daySlots.at(-1)?.closesAt && daySlots.at(-1)!.closesAt < '22:00' ? '18:00' : '10:00', closesAt: '22:00' }])} className="pt-2.5 text-sm font-bold text-dz-red">
                  + Add {daySlots.length ? 'shift' : 'hours'}
                </button>
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button onClick={() => saveHours.mutate()} disabled={saveHours.isPending}>
            {saveHours.isPending ? 'Saving…' : 'Save hours'}
          </Button>
          {saveHours.isSuccess && <span className="text-sm font-bold text-dz-green">✓ Saved</span>}
          {saveHours.error && <ErrorText>{errorMessageOf(saveHours.error)}</ErrorText>}
        </div>
      </Card>

      <Card title="Holidays">
        <p className="mb-3 text-sm text-ink-2">On these dates you're closed all day.</p>
        <ul className="mb-4 divide-y divide-line">
          {data.store.holidays.length === 0 && <li className="py-2 text-sm text-ink-3">No upcoming holidays.</li>}
          {data.store.holidays.map((h) => (
            <li key={h.id} className="flex items-center justify-between py-2 text-sm">
              <span>
                <b>{new Date(h.date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}</b>
                {h.reason && <span className="text-ink-3"> · {h.reason}</span>}
              </span>
              <button type="button" className="font-bold text-ink-3 hover:text-dz-red" onClick={() => removeHoliday.mutate(h.id)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Date">
            <TextInput type="date" min={today} value={holiday.date} onChange={(e) => setHoliday({ ...holiday, date: e.target.value })} />
          </Field>
          <Field label="Reason (optional)" className="min-w-48 flex-1">
            <TextInput value={holiday.reason} maxLength={120} onChange={(e) => setHoliday({ ...holiday, reason: e.target.value })} placeholder="Diwali" />
          </Field>
          <Button variant="dark" disabled={!holiday.date || addHoliday.isPending} onClick={() => addHoliday.mutate()}>
            Add holiday
          </Button>
        </div>
        {addHoliday.error && <ErrorText>{errorMessageOf(addHoliday.error)}</ErrorText>}
      </Card>
    </div>
  );
}

function OperationsSection({ s }: { s: SettingsResponse['store'] }) {
  const save = useSaveSettings();
  const v = s as unknown as Record<string, number | boolean | null>;
  const [o, setO] = useState({
    supportsDelivery: v.supportsDelivery as boolean,
    supportsPickup: v.supportsPickup as boolean,
    deliveryRadiusKm: v.deliveryRadiusKm as number,
    defaultPrepMinutes: v.defaultPrepMinutes as number,
    peakPrepMinutes: v.peakPrepMinutes as number,
    acceptMultipleOrders: v.acceptMultipleOrders as boolean,
    maxOrdersPerHour: v.maxOrdersPerHour as number | null,
    autoPauseOverloaded: v.autoPauseOverloaded as boolean,
    autoAcceptOrders: v.autoAcceptOrders as boolean,
    allowSubstitutions: v.allowSubstitutions as boolean,
    minOrderAmount: v.minOrderAmount as number,
    packagingFee: v.packagingFee as number,
    collectionFee: (v.collectionFee as number) ?? 0,
    allowGenericSubstitution: v.allowGenericSubstitution as boolean,
    contactIfRxUnclear: v.contactIfRxUnclear as boolean,
  });
  const set = <K extends keyof typeof o>(k: K) => (val: (typeof o)[K]) => setO((x) => ({ ...x, [k]: val }));
  const errors = fieldErrorsOf(save.error);
  const eat = s.vertical === 'EAT';
  const pharmacy = s.vertical === 'PHARMACY';
  const lab = s.vertical === 'DIAGNOSTICS';

  return (
    <div className="space-y-5">
      <Card title={lab ? 'Sample collection' : 'Delivery & pickup'}>
        <div className="space-y-3">
          <Toggle checked={o.supportsDelivery} onChange={set('supportsDelivery')} label={lab ? 'Home sample collection' : 'Delivery by Delivez riders'} />
          <Toggle checked={o.supportsPickup} onChange={set('supportsPickup')} label={lab ? 'Walk-in at the lab' : 'Customer pickup'} />
          {errors.supportsDelivery && <ErrorText>{errors.supportsDelivery}</ErrorText>}
          {o.supportsDelivery && (
            <Field label={lab ? 'Collection radius' : 'Delivery radius'} hint={lab ? undefined : 'Soft-launch (LIMITED) stores are capped at 2 km'}>
              <Stepper value={o.deliveryRadiusKm} onChange={set('deliveryRadiusKm')} min={1} max={15} unit="km" />
            </Field>
          )}
          {lab && o.supportsDelivery && (
            <Field label="Home collection fee (₹)" hint="0 for free collection">
              <TextInput inputMode="decimal" value={o.collectionFee / 100} onChange={(e) => set('collectionFee')(Math.round(Number(e.target.value.replace(/[^\d.]/g, '') || 0) * 100))} />
            </Field>
          )}
          <Field label="Minimum order (₹)">
            <TextInput inputMode="decimal" value={o.minOrderAmount / 100} onChange={(e) => set('minOrderAmount')(Math.round(Number(e.target.value.replace(/[^\d.]/g, '') || 0) * 100))} />
          </Field>
        </div>
      </Card>
      {!lab && (
      <Card title="Prep time">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Normal" error={errors.defaultPrepMinutes}>
            <Stepper value={o.defaultPrepMinutes} onChange={set('defaultPrepMinutes')} min={5} max={90} step={5} unit="min" />
          </Field>
          <Field label="At peak hours" error={errors.peakPrepMinutes}>
            <Stepper value={o.peakPrepMinutes} onChange={set('peakPrepMinutes')} min={5} max={120} step={5} unit="min" />
          </Field>
        </div>
      </Card>
      )}
      <Card title="Capacity">
        <div className="space-y-3">
          <Toggle checked={o.acceptMultipleOrders} onChange={set('acceptMultipleOrders')} label="Accept several orders at once" />
          <Toggle checked={o.autoAcceptOrders} onChange={set('autoAcceptOrders')} label="Auto-accept new orders" hint="Orders are accepted with your normal prep time — use only if someone always watches the screen" />
          <Field label="Max orders per hour" hint="We switch you to Busy when you reach it. Leave empty for no limit.">
            <TextInput inputMode="numeric" value={o.maxOrdersPerHour ?? ''} onChange={(e) => set('maxOrdersPerHour')(e.target.value ? Number(e.target.value.replace(/\D/g, '')) : null)} placeholder="No limit" />
          </Field>
          <Toggle checked={o.autoPauseOverloaded} onChange={set('autoPauseOverloaded')} label="Pause new orders for 15 min when overloaded" />
          {!eat && !pharmacy && !lab && <Toggle checked={o.allowSubstitutions} onChange={set('allowSubstitutions')} label="Offer substitutes for out-of-stock items" hint="The customer approves each substitute" />}
          {eat && (
            <Field label="Packaging charge per order (₹)" error={errors.packagingFee}>
              <TextInput inputMode="decimal" value={o.packagingFee / 100} onChange={(e) => set('packagingFee')(Math.round(Number(e.target.value.replace(/[^\d.]/g, '') || 0) * 100))} />
            </Field>
          )}
        </div>
      </Card>
      {pharmacy && (
        <Card title="Prescription rules">
          <div className="space-y-3">
            <Toggle checked={o.allowGenericSubstitution} onChange={set('allowGenericSubstitution')} label="Allow generic substitutes (with customer approval)" />
            <Toggle checked={o.contactIfRxUnclear} onChange={set('contactIfRxUnclear')} label="Contact the customer if a prescription is unclear" />
          </div>
        </Card>
      )}
      <SaveBar m={save} onSave={() => save.mutate(o)} />
    </div>
  );
}

function AiSection({ s }: { s: SettingsResponse['store'] }) {
  const save = useSaveSettings();
  const v = s as unknown as Record<string, number | boolean>;
  const [o, setO] = useState({
    aiPrepEnabled: v.aiPrepEnabled as boolean,
    aiAlertsEnabled: v.aiAlertsEnabled as boolean,
    aiAutoExtendEta: v.aiAutoExtendEta as boolean,
    aiMenuAutoPause: v.aiMenuAutoPause as boolean,
    aiAggressiveness: v.aiAggressiveness as number,
  });
  const set = <K extends keyof typeof o>(k: K) => (val: (typeof o)[K]) => setO((x) => ({ ...x, [k]: val }));
  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-ai-bg px-4 py-3 text-sm text-ai-accent">
        AI features are advisory and arrive in a later phase. Nothing runs without your switch — these settings are saved now so they apply the day the features go live.
      </p>
      <Card>
        <div className="space-y-3">
          <Toggle checked={o.aiPrepEnabled} onChange={set('aiPrepEnabled')} label="Prep-time suggestions" hint="Suggests a prep time for each order; you always choose" />
          <Toggle checked={o.aiAlertsEnabled} onChange={set('aiAlertsEnabled')} label="Delay risk alerts" hint="Warns you before an order is likely to run late" />
          <Toggle checked={o.aiAutoExtendEta} onChange={set('aiAutoExtendEta')} label="Auto-extend customer ETA" hint="Gives the customer an honest ETA when you're running behind" />
          <Toggle checked={o.aiMenuAutoPause} onChange={set('aiMenuAutoPause')} label="Pause complex items at peak" hint="Temporarily hides items marked complex when the kitchen is overloaded" />
          <Field label={`How proactive should suggestions be? (${o.aiAggressiveness})`}>
            <input type="range" min={0} max={100} step={10} value={o.aiAggressiveness} onChange={(e) => set('aiAggressiveness')(Number(e.target.value))} className="w-full accent-[var(--color-dz-red)]" />
            <div className="flex justify-between text-xs text-ink-3">
              <span>Cautious</span>
              <span>Proactive</span>
            </div>
          </Field>
        </div>
      </Card>
      <SaveBar m={save} onSave={() => save.mutate(o)} />
    </div>
  );
}

function DocumentsSection() {
  const { storeId } = useStoreContext();
  const { data: documents, refetch, isLoading, error } = useQuery({
    queryKey: ['documents', storeId],
    queryFn: () => api<OnboardingView['documents']>(`/partners/stores/${storeId}/documents`),
  });
  if (error) return <ErrorText>{errorMessageOf(error)}</ErrorText>;
  if (isLoading || !documents) return <p className="text-ink-3">Loading…</p>;
  const data = { documents };
  const latest = (type: string) => data.documents.uploaded.find((d) => d.type === type);
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-2">Keep licences up to date — an expired FSSAI or drug licence limits or suspends your store. Re-uploads are reviewed by our compliance team.</p>
      {[...data.documents.required.map((d) => ({ ...d, required: true })), ...data.documents.optional.map((d) => ({ ...d, required: false }))].map((d) => (
        <DocumentUpload key={d.type} storeId={storeId} type={d.type} label={d.label} required={d.required} current={latest(d.type)} onUploaded={() => void refetch()} />
      ))}
    </div>
  );
}

type Branch = { bank: string; branch: string | null; city: string | null };
/** The bank and branch of a complete IFSC (null while it is incomplete or unknown). */
function useBranch(storeId: string, ifsc: string, onFound?: (b: Branch) => void) {
  const [branch, setBranch] = useState<Branch | null>(null);
  useEffect(() => {
    const code = ifsc.trim().toUpperCase();
    setBranch(null);
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(code)) return;
    let live = true;
    api<Branch>(`/partners/stores/${storeId}/ifsc/${code}`)
      .then((b) => {
        if (!live) return;
        setBranch(b);
        onFound?.(b);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ifsc, storeId]);
  return branch;
}
const branchText = (b: Branch | null) => (b ? `${b.bank}${b.branch ? ` · ${b.branch}` : ''}${b.city ? `, ${b.city}` : ''}` : undefined);

/** A shop whose account is not verified yet enters one here (after go-live a verified account changes only through support). */
function NewBankAccount({ storeId, holder, onDone }: { storeId: string; holder: string; onDone: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ accountHolderName: holder, accountNumber: '', confirmAccountNumber: '', ifsc: '', bankName: '' });
  const [proof, setProof] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  // Show the bank and branch for a complete IFSC, and fill the bank name from it.
  const branch = useBranch(storeId, form.ifsc, (b) => setForm((f) => (f.bankName ? f : { ...f, bankName: b.bank })));

  async function save() {
    setErrors({});
    setError('');
    if (form.accountNumber !== form.confirmAccountNumber) return setErrors({ confirmAccountNumber: 'The account numbers do not match' });
    setBusy(true);
    try {
      const r = await api<{ verificationStatus: string }>(`/partners/stores/${storeId}/bank-account`, { method: 'PUT', body: { ...form, ifsc: form.ifsc.trim().toUpperCase() } });
      // The cancelled cheque or passbook is what finance checks when the name does not match.
      if (proof) await uploadDocument(storeId, proof, { type: 'BANK_PROOF' }).catch(() => toast.error('The account is saved, but the bank proof did not upload. Add it under Documents.'));
      toast.success(r.verificationStatus === 'VERIFIED' ? 'Account verified. Payouts go to this account.' : 'Account saved. Our finance team will check it against your bank proof.');
      void qc.invalidateQueries({ queryKey: ['bank', storeId] });
      void qc.invalidateQueries({ queryKey: ['documents', storeId] });
      onDone();
    } catch (e) {
      setErrors(fieldErrorsOf(e));
      setError(errorMessageOf(e) ?? 'Could not save');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 space-y-3 rounded-[12px] border-[1.5px] border-line p-4" data-new-bank-form>
      <Field label="Name on the account" error={errors.accountHolderName}>
        <TextInput value={form.accountHolderName} onChange={set('accountHolderName')} autoComplete="off" />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Account number" error={errors.accountNumber}>
          <TextInput value={form.accountNumber} onChange={set('accountNumber')} inputMode="numeric" autoComplete="off" data-bank-number />
        </Field>
        <Field label="Account number again" error={errors.confirmAccountNumber}>
          <TextInput value={form.confirmAccountNumber} onChange={set('confirmAccountNumber')} inputMode="numeric" autoComplete="off" onPaste={(e) => e.preventDefault()} data-bank-confirm />
        </Field>
        <Field label="IFSC" hint={branchText(branch)} error={errors.ifsc}>
          <TextInput value={form.ifsc} onChange={set('ifsc')} className="uppercase" autoComplete="off" data-bank-ifsc />
        </Field>
        <Field label="Bank name" error={errors.bankName}>
          <TextInput value={form.bankName} onChange={set('bankName')} />
        </Field>
      </div>
      <Field label="Cancelled cheque or passbook page" hint="Needed if the name on the account is not your business or your own name">
        <input type="file" accept="image/*,application/pdf" onChange={(e) => setProof(e.target.files?.[0] ?? null)} className="text-sm" data-bank-proof />
      </Field>
      {error && <ErrorText>{error}</ErrorText>}
      <div className="flex gap-2">
        <Button onClick={() => void save()} disabled={busy || !form.accountHolderName.trim() || !form.accountNumber || !form.ifsc} data-bank-save>
          {busy ? 'Checking…' : 'Save and verify'}
        </Button>
        <Button variant="ghost" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

type PendingChange = { id: string; accountHolderName: string; accountNumberLast4: string | null; ifsc: string | null; bankName: string | null; activatesAt: string; createdAt: string };
const fmtWhen = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Changing a verified account: the new account, then a code sent to the owner's phone. It takes effect 48 hours later. */
function ChangeBankAccount({ storeId, holder, onDone }: { storeId: string; holder: string; onDone: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ accountHolderName: holder, accountNumber: '', confirmAccountNumber: '', ifsc: '', bankName: '' });
  const [otp, setOtp] = useState<{ requestId: string; phoneLast4: string; devCode?: string } | null>(null);
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const branch = useBranch(storeId, form.ifsc, (b) => setForm((f) => (f.bankName ? f : { ...f, bankName: b.bank })));
  const ready = form.accountHolderName.trim() && /^\d{9,18}$/.test(form.accountNumber) && form.accountNumber === form.confirmAccountNumber && !!branch;

  async function sendCode() {
    setError('');
    setErrors({});
    if (form.accountNumber !== form.confirmAccountNumber) return setErrors({ confirmAccountNumber: 'The account numbers do not match' });
    setBusy(true);
    try {
      setOtp(await api<{ requestId: string; phoneLast4: string; devCode?: string }>(`/partners/stores/${storeId}/bank-account/change/otp`, { method: 'POST' }));
    } catch (e) {
      setError(errorMessageOf(e) ?? 'Could not send the code');
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setError('');
    setErrors({});
    setBusy(true);
    try {
      await api(`/partners/stores/${storeId}/bank-account/change`, { method: 'POST', body: { ...form, ifsc: form.ifsc.trim().toUpperCase(), otpRequestId: otp!.requestId, otp: code.trim() } });
      toast.success('Change requested. It takes effect in 48 hours.');
      void qc.invalidateQueries({ queryKey: ['bank', storeId] });
      onDone();
    } catch (e) {
      setErrors(fieldErrorsOf(e));
      setError(errorMessageOf(e) ?? 'Could not change the account');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 space-y-3 rounded-[12px] border-[1.5px] border-line p-4" data-change-bank-form>
      <p className="text-sm font-bold">New payout account</p>
      <Field label="Name on the account" hint="Your business name or your own name" error={errors.accountHolderName}>
        <TextInput value={form.accountHolderName} onChange={set('accountHolderName')} disabled={!!otp} autoComplete="off" />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Account number" error={errors.accountNumber}>
          <TextInput value={form.accountNumber} onChange={set('accountNumber')} disabled={!!otp} inputMode="numeric" autoComplete="off" data-chg-number />
        </Field>
        <Field label="Account number again" error={errors.confirmAccountNumber}>
          <TextInput value={form.confirmAccountNumber} onChange={set('confirmAccountNumber')} disabled={!!otp} inputMode="numeric" autoComplete="off" onPaste={(e) => e.preventDefault()} data-chg-confirm />
        </Field>
        <Field label="IFSC" hint={branchText(branch)} error={errors.ifsc}>
          <TextInput value={form.ifsc} onChange={set('ifsc')} disabled={!!otp} className="uppercase" autoComplete="off" data-chg-ifsc />
        </Field>
        <Field label="Bank name" error={errors.bankName}>
          <TextInput value={form.bankName} onChange={set('bankName')} disabled={!!otp} />
        </Field>
      </div>
      {otp ? (
        <Field label={`Code sent to your phone ending ${otp.phoneLast4}`} hint={otp.devCode ? `Test code: ${otp.devCode}` : undefined} error={errors.otp}>
          <TextInput value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} autoComplete="one-time-code" className="w-40" data-chg-otp />
        </Field>
      ) : null}
      {error && <ErrorText>{error}</ErrorText>}
      <div className="flex flex-wrap gap-2">
        {otp ? (
          <Button onClick={() => void confirm()} disabled={busy || code.trim().length !== 6} data-chg-confirm-go>
            {busy ? 'Checking…' : 'Confirm change'}
          </Button>
        ) : (
          <Button onClick={() => void sendCode()} disabled={busy || !ready} data-chg-send>
            {busy ? 'Sending…' : 'Send code to my phone'}
          </Button>
        )}
        <Button variant="ghost" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
      </div>
      <p className="text-xs text-ink-3">The new account must be in your business name or your own. It takes effect 48 hours after you confirm; payouts keep going to your current account until then.</p>
    </div>
  );
}

const BANK_LABEL: Record<string, string> = { VERIFIED: 'verified', PENNY_DROP_PENDING: 'being checked', FAILED: 'not accepted', UNVERIFIED: 'not verified' };

function BankSection() {
  const { storeId, role } = useStoreContext();
  const [entering, setEntering] = useState(false);
  const qc = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => api(`/partners/stores/${storeId}/bank-account/change`, { method: 'DELETE' }),
    onSuccess: () => (toast.success('Change cancelled. Payouts stay with your current account.'), void qc.invalidateQueries({ queryKey: ['bank', storeId] })),
    onError: (e) => toast.error(errorMessageOf(e) ?? 'Could not cancel'),
  });
  const { data, isLoading, error } = useQuery({
    queryKey: ['bank', storeId],
    queryFn: () => api<{ settlementCycle: string; commissionPct: number; pendingChange: PendingChange | null; account: { accountHolderName: string; accountNumberLast4: string | null; ifsc: string | null; bankName: string | null; upiId: string | null; verificationStatus: string; reviewNote?: string | null } | null }>(`/partners/stores/${storeId}/bank-account`),
  });
  if (isLoading) return <p className="text-ink-3">Loading…</p>;
  if (error || !data) return <ErrorText>{errorMessageOf(error)}</ErrorText>;
  return (
    <div className="space-y-5">
      <Card title="Payout account">
        {data.account ? (
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-extrabold">{data.account.accountHolderName}</p>
              <p className="text-sm text-ink-2">{data.account.accountNumberLast4 ? `${data.account.bankName ?? 'Account'} ••••${data.account.accountNumberLast4} · ${data.account.ifsc}` : data.account.upiId}</p>
              {data.account.verificationStatus === 'PENNY_DROP_PENDING' && <p className="mt-1 text-xs text-ink-2">Our finance team is checking this account against your bank proof. Payouts start once it is verified.</p>}
              {data.account.verificationStatus === 'FAILED' && data.account.reviewNote && (
                <p className="mt-1 text-xs font-bold text-dz-red" data-bank-review-note>
                  Not accepted: {data.account.reviewNote}
                </p>
              )}
            </div>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${data.account.verificationStatus === 'VERIFIED' ? 'border-dz-green bg-dz-green-soft text-dz-green' : data.account.verificationStatus === 'FAILED' ? 'border-dz-red text-dz-red' : 'border-dz-yellow-strong bg-dz-yellow-soft'}`}>
              {BANK_LABEL[data.account.verificationStatus] ?? data.account.verificationStatus.replace(/_/g, ' ').toLowerCase()}
            </span>
          </div>
        ) : (
          <p className="text-ink-3">No payout account yet.</p>
        )}
        {data.pendingChange && (
          <div className="mt-4 rounded-[12px] border-[1.5px] border-dz-yellow-strong bg-dz-yellow-soft p-4" data-bank-change-waiting>
            <p className="font-extrabold">
              Changing to {data.pendingChange.bankName ?? 'account'} ••••{data.pendingChange.accountNumberLast4} on {fmtWhen(data.pendingChange.activatesAt)}
            </p>
            <p className="mt-1 text-sm text-ink-2">Payouts go to your current account until then. If you did not ask for this, cancel it now and call partner support.</p>
            {role === 'OWNER' && (
              <Button variant="ghost" className="mt-3 min-h-10" onClick={() => cancel.mutate()} disabled={cancel.isPending} data-cancel-bank-change>
                Cancel this change
              </Button>
            )}
          </div>
        )}
        {data.account?.verificationStatus === 'VERIFIED' ? (
          data.pendingChange ? null : role !== 'OWNER' ? (
            <p className="mt-4 text-sm text-ink-2">Only the store owner can change the payout account.</p>
          ) : entering ? (
            <ChangeBankAccount storeId={storeId} holder={data.account.accountHolderName} onDone={() => setEntering(false)} />
          ) : (
            <div className="mt-4">
              <Button variant="ghost" onClick={() => setEntering(true)} data-change-bank>
                Change payout account
              </Button>
              <p className="mt-2 text-xs text-ink-3">For your safety, a change is confirmed with a code sent to your phone and takes effect 48 hours later.</p>
            </div>
          )
        ) : role !== 'OWNER' ? (
          <p className="mt-4 text-sm text-ink-2">Only the store owner can enter the payout account.</p>
        ) : entering ? (
          <NewBankAccount storeId={storeId} holder={data.account?.accountHolderName ?? ''} onDone={() => setEntering(false)} />
        ) : (
          <Button variant={data.account?.verificationStatus === 'FAILED' ? 'primary' : 'ghost'} className="mt-4" onClick={() => setEntering(true)} data-new-bank>
            {data.account ? 'Enter a different account' : 'Add your payout account'}
          </Button>
        )}
      </Card>
      <NextPayoutCard />
      <PayoutsCard />
      <Card title="Commercials">
        <dl className="grid grid-cols-[160px_1fr] gap-y-2 text-sm">
          <dt className="text-ink-3">Commission</dt>
          <dd className="font-bold">{data.commissionPct}%</dd>
          <dt className="text-ink-3">Settlement</dt>
          <dd className="font-bold">{data.settlementCycle.replace(/_/g, ' ').toLowerCase()}</dd>
          <dt className="text-ink-3">Example</dt>
          <dd>On a {rupees(50000)} order you receive {rupees(50000 * (1 - data.commissionPct / 100))} (before any refunds or penalties).</dd>
        </dl>
      </Card>
    </div>
  );
}

type Payout = { id: string; periodStart: string; periodEnd: string; grossSales: number; commission: number; refunds: number; adjustments: number; netPayable: number; status: string; utr: string | null; paidAt: string | null; hasStatement?: boolean };

const day = (d: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
const signed = (paise: number) => (paise < 0 ? `− ${rupees(-paise)}` : paise > 0 ? `+ ${rupees(paise)}` : rupees(0));

type NextPayout =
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

const NEXT_HEADLINE: Record<string, string> = {
  PAYING: 'Payment on its way',
  DUE: 'Ready for your next payout',
  BANK_CHANGE: 'Waiting for your new account to be approved',
  WAITING: 'Coming up, not due yet',
  NONE: 'Nothing owed right now',
};

/** What the shop is owed but not yet paid, live from finance (Delivez Vault): being paid, ready, or not yet due. */
function NextPayoutCard() {
  const { storeId } = useStoreContext();
  const { data, isLoading } = useQuery({
    queryKey: ['payouts-next', storeId],
    queryFn: () => api<NextPayout>(`/partners/stores/${storeId}/payouts/next`),
    staleTime: 60_000,
  });
  if (isLoading || !data || data.state === 'OFF') return null;
  if (data.state === 'SETTING_UP' || data.state === 'UNAVAILABLE')
    return (
      <Card title="Next payout">
        <p className="text-sm text-ink-3" data-next-payout={data.state}>
          {data.state === 'SETTING_UP'
            ? 'Our finance team is setting up your payouts. Your sales are counted from your first order and paid once this is done.'
            : 'We could not load your next payout just now. Please try again in a few minutes.'}
        </p>
      </Card>
    );
  if (!('due' in data)) return null;
  const d = data.due;
  const cycle = data.cycleDays <= 1 ? 'the next day' : `${data.cycleDays} days after the order`;
  const big = data.paying ? data.paying.amount : data.state === 'WAITING' ? data.notYetDue.online + data.notYetDue.cash : d.amount;
  return (
    <Card title="Next payout">
      <div data-next-payout={data.state}>
        <p className="text-xs font-bold uppercase tracking-wide text-ink-3">{NEXT_HEADLINE[data.state]}</p>
        <p className="mt-1 text-4xl font-black">{rupees(Math.max(big, 0))}</p>
        {data.paying && (
          <p className="mt-1 text-sm text-ink-2">
            {data.paying.approved ? 'Approved by finance and being sent to your bank account.' : 'Finance is approving this payment.'} It usually reaches your bank within 1–2 working days.
          </p>
        )}
        {data.state === 'DUE' && <p className="mt-1 text-sm text-ink-2">From {d.orders} order{d.orders === 1 ? '' : 's'} and charges up to today. It goes out in the next payment finance makes.</p>}
        {data.state === 'BANK_CHANGE' && (
          <p className="mt-1 text-sm text-ink-2">
            {data.bank?.newAccount
              ? `Finance is checking your new account ending ${data.bank.newAccount}. This is paid as soon as it is approved.`
              : 'This is paid as soon as finance approves your new payout account.'}
          </p>
        )}
        {(data.state === 'DUE' || data.state === 'BANK_CHANGE') && (
          <dl className="mt-4 grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
            <dt className="text-ink-3">Sales</dt>
            <dd className="text-right">{rupees(d.sales)}</dd>
            <dt className="text-ink-3">Commission and fees</dt>
            <dd className="text-right">{d.fees ? `− ${rupees(d.fees)}` : rupees(0)}</dd>
            {d.refunds !== 0 && (<><dt className="text-ink-3">Refunds</dt><dd className="text-right">− {rupees(d.refunds)}</dd></>)}
            {d.adjustments !== 0 && (<><dt className="text-ink-3">Adjustments</dt><dd className="text-right">{signed(d.adjustments)}</dd></>)}
            {d.reserveHeld !== 0 && (<><dt className="text-ink-3">Held back for refunds</dt><dd className="text-right">− {rupees(d.reserveHeld)}</dd></>)}
            {d.reserveReleased !== 0 && (<><dt className="text-ink-3">Held earlier, now released</dt><dd className="text-right">+ {rupees(d.reserveReleased)}</dd></>)}
            <dt className="border-t border-line pt-1 font-bold">To be paid</dt>
            <dd className="border-t border-line pt-1 text-right font-extrabold">{rupees(d.amount)}</dd>
          </dl>
        )}
        {d.amount < 0 && !data.paying && <p className="mt-2 text-sm text-ink-2">Charges are more than sales so far ({rupees(-d.amount)}); this comes off your next sales.</p>}
        <ul className="mt-4 space-y-1 text-sm text-ink-2">
          {data.notYetDue.online > 0 && (
            <li>
              <b>{rupees(data.notYetDue.online)}</b> in online payments is not due yet{data.notYetDue.from ? ` — ready from ${day(data.notYetDue.from)}` : ''} (you are paid {cycle}).
            </li>
          )}
          {data.notYetDue.cash > 0 && <li><b>{rupees(data.notYetDue.cash)}</b> in cash collected by riders is counted once it is banked.</li>}
          {data.onHold > 0 && <li><b>{rupees(data.onHold)}</b> is on hold while a customer dispute about those orders is open.</li>}
          {data.reserve.held > 0 && (
            <li>
              <b>{rupees(data.reserve.held)}</b> is held back against refunds and chargebacks{data.reserve.nextReleaseOn ? `; the next part is released on ${day(data.reserve.nextReleaseOn)}` : ''}.
            </li>
          )}
        </ul>
        {data.bank?.paidTo && (
          <p className="mt-3 text-xs text-ink-3" data-paid-to>
            Payouts go to your account ending {data.bank.paidTo}
            {data.bank.newAccount ? ` until your new account ending ${data.bank.newAccount} is approved` : ''}.
          </p>
        )}
      </div>
    </Card>
  );
}

/** Downloads one payout's statement (CSV): every payment, fee, refund and reserve line, adding up to what was paid. */
function StatementLink({ storeId, payout }: { storeId: string; payout: Payout }) {
  const [busy, setBusy] = useState(false);
  const get = async () => {
    setBusy(true);
    try {
      const n = await downloadFile(`/partners/stores/${storeId}/payouts/${payout.id}/statement.csv`, `delivez-payout-${(payout.paidAt ?? payout.periodEnd).slice(0, 10)}.csv`, 'The statement could not be downloaded. Please try again.');
      toast.success(`Statement downloaded: ${n} line${n === 1 ? '' : 's'}.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The statement could not be downloaded.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" onClick={get} disabled={busy} className="mt-1 text-xs font-bold text-dz-red underline disabled:opacity-50" data-statement>
      {busy ? 'Downloading…' : 'Download statement'}
    </button>
  );
}

/** What Delivez has paid into the payout account, as finance (Delivez Vault) recorded each payment. */
function PayoutsCard() {
  const { storeId } = useStoreContext();
  const { data, isLoading, error } = useQuery({
    queryKey: ['payouts', storeId],
    queryFn: () => api<{ totalPaid: number; lastPaidAt: string | null; payouts: Payout[] }>(`/partners/stores/${storeId}/payouts`),
  });
  return (
    <Card title="Payouts">
      {isLoading ? (
        <p className="text-ink-3">Loading…</p>
      ) : error || !data ? (
        <ErrorText>{errorMessageOf(error)}</ErrorText>
      ) : data.payouts.length === 0 ? (
        <p className="text-ink-3">No payouts yet. Each payout appears here once Delivez has paid it, with the bank reference (UTR).</p>
      ) : (
        <>
          <p className="mb-3 text-sm text-ink-2">
            {rupees(data.totalPaid)} paid in the last {data.payouts.length} payout{data.payouts.length === 1 ? '' : 's'}
            {data.lastPaidAt ? `; the latest on ${day(data.lastPaidAt)}` : ''}.
          </p>
          <div className="overflow-x-auto rounded-[14px] border border-line">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-soft text-left text-xs uppercase tracking-wide text-ink-3">
                <tr>
                  <th className="px-4 py-3">Orders up to</th>
                  <th className="px-4 py-3 text-right">Sales</th>
                  <th className="px-4 py-3 text-right">Commission and fees</th>
                  <th className="px-4 py-3 text-right">Refunds</th>
                  <th className="px-4 py-3 text-right">Adjustments</th>
                  <th className="px-4 py-3 text-right">Paid to you</th>
                  <th className="px-4 py-3">Paid on</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.payouts.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3">
                      <b className="block">{day(p.periodEnd)}</b>
                      <span className="text-xs text-ink-3">from {day(p.periodStart)}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">{rupees(p.grossSales)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">{p.commission ? `− ${rupees(p.commission)}` : rupees(0)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">{p.refunds ? `− ${rupees(p.refunds)}` : rupees(0)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">{signed(p.adjustments)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-extrabold">{rupees(p.netPayable)}</td>
                    <td className="px-4 py-3">
                      {p.status === 'PAID' ? (
                        <>
                          <b className="block">{day(p.paidAt)}</b>
                          {p.utr && <span className="block text-xs text-ink-3">UTR {p.utr}</span>}
                          {p.hasStatement && <StatementLink storeId={storeId} payout={p} />}
                        </>
                      ) : (
                        <span className="text-ink-3">{p.status.replace(/_/g, ' ').toLowerCase()}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-ink-3">Adjustments include money held back for possible refunds or chargebacks, and its release later. For a question about a payout, contact partner support with the UTR.</p>
        </>
      )}
    </Card>
  );
}

function LegalSection() {
  const { storeId, role } = useStoreContext();
  const qc = useQueryClient();
  type Legal = { required: { id: string; title: string; version: string; state: string | null; contentUrl: string; accepted: boolean; acceptedAt: string | null }[]; complete: boolean };
  const { data, isLoading } = useQuery({ queryKey: ['legal', storeId], queryFn: () => api<Legal>(`/partners/stores/${storeId}/legal`) });
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const accept = useMutation({
    mutationFn: (ids: string[]) => api<Legal>(`/partners/stores/${storeId}/legal/accept`, { method: 'POST', body: { acceptedDocIds: ids } }),
    onSuccess: (d) => {
      qc.setQueryData(['legal', storeId], d);
      void qc.invalidateQueries({ queryKey: ['me'] });
    },
  });
  if (isLoading || !data) return <p className="text-ink-3">Loading…</p>;
  const pending = data.required.filter((d) => !d.accepted);
  return (
    <div className="space-y-4">
      {data.required.map((d) => (
        <label key={d.id} className="flex items-start gap-3 rounded-[14px] border border-line bg-white p-4">
          {!d.accepted && role === 'OWNER' ? (
            <input type="checkbox" className="mt-1 h-5 w-5 accent-[var(--color-dz-red)]" checked={checked.has(d.id)} onChange={(e) => setChecked((s) => { const n = new Set(s); e.target.checked ? n.add(d.id) : n.delete(d.id); return n; })} />
          ) : (
            <span className={`mt-0.5 grid h-6 w-6 place-items-center rounded-full text-xs font-bold ${d.accepted ? 'bg-dz-green text-white' : 'bg-dz-yellow-soft'}`}>{d.accepted ? '✓' : '!'}</span>
          )}
          <span className="flex-1 text-sm">
            <b className="block">
              {d.title}
              {d.state ? ` — ${d.state}` : ''}
            </b>
            <span className="text-ink-3">
              Version {d.version} ·{' '}
              <a href={d.contentUrl} target="_blank" rel="noreferrer" className="underline">
                read
              </a>
              {d.acceptedAt ? ` · accepted ${new Date(d.acceptedAt).toLocaleDateString()}` : ' · not yet accepted'}
            </span>
          </span>
        </label>
      ))}
      {pending.length > 0 && role === 'OWNER' && (
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={pending.some((p) => !checked.has(p.id)) || accept.isPending} onClick={() => accept.mutate(pending.map((p) => p.id))}>
            Accept updated agreements
          </Button>
          {accept.error && <ErrorText>{errorMessageOf(accept.error)}</ErrorText>}
        </div>
      )}
      {pending.length > 0 && role !== 'OWNER' && <p className="text-sm text-ink-2">The store owner needs to accept the updated agreements.</p>}
      {pending.length === 0 && <p className="text-sm font-bold text-dz-green">All agreements are up to date.</p>}
    </div>
  );
}

function MeSection() {
  const { t, lang, languages, setLanguage, loading } = useI18n();
  // Confirm in the new language, once its translations have loaded.
  const [justSaved, setJustSaved] = useState(false);
  useEffect(() => {
    if (justSaved && !loading) {
      toast.success(t('settings.languageSaved'));
      setJustSaved(false);
    }
  }, [justSaved, loading, t]);
  return (
    <div className="space-y-5">
      <Card title="My PIN for shared tablets">
        <p className="mb-4 text-sm text-ink-2">With a PIN, you can switch to your account on the store tablet without an OTP.</p>
        <PinForm />
      </Card>
      <Card title={t('settings.languageTitle')}>
        <Chips
          options={languages.map((l) => ({ value: l.code, label: l.label }))}
          value={[lang]}
          onChange={(v) => v[0] && v[0] !== lang && void setLanguage(v[0] as LanguageCode).then(() => setJustSaved(true))}
        />
        <p className="mt-3 text-xs text-ink-3">{t('settings.languageHint')}</p>
      </Card>
    </div>
  );
}

