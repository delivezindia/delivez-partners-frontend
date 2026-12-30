import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Briefcase, FlaskConical, Home, LayoutDashboard, LifeBuoy, LogOut, MapPin, Pencil, Plus, Receipt, Settings, Trash2, UserRound, type LucideIcon } from 'lucide-react';
import { AccountOverview } from '../components/AccountOverview';
import { AppHeader } from '../components/AppHeader';
import { Field, Select, TextInput, Toggle } from '../components/form';
import { scrollToId } from '../components/home/kit';
import { Button, ErrorText } from '../components/ui';
import { api } from '../lib/api';
import { openConsentDialog } from '../components/Consent';
import { useAuth } from '../lib/auth-store';
import { useI18n, type LanguageCode, type MsgKey } from '../lib/i18n';
import { ADDRESS_LABEL } from '../lib/labels';
import { useDeliverTo } from '../lib/location';
import { useAddresses, useDeleteAddress, useMe } from '../lib/queries';
import type { Me } from '../lib/types';
import { useWide } from '../lib/useWide';
import { messageOf, safeNext } from './Login';
import { PushCard } from '../components/PushCard';
import { disablePush } from '../lib/push';
import { LiveMap } from '../components/LiveMap';

const ICON = { HOME: Home, WORK: Briefcase, OTHER: MapPin };

/** The parts of the page the desktop sidebar scrolls to, in page order. */
const SECTIONS = ['overview', 'profile', 'addresses', 'settings'] as const;
type SectionId = (typeof SECTIONS)[number];

// Profile, language and saved addresses. On a wide screen it is the customer's dashboard: a sidebar, an overview of
// their orders, and the same sections laid out in two columns. Phones keep the single column.
export default function Account() {
  const { t, lang, languages, setLanguage } = useI18n();
  const [params] = useSearchParams();
  const welcome = params.get('welcome') === '1';
  const next = safeNext(params.get('next'));
  const navigate = useNavigate();
  const qc = useQueryClient();
  const wide = useWide();
  const dashboard = wide && !welcome;
  const me = useMe();
  const addresses = useAddresses();
  const remove = useDeleteAddress();
  const deliverTo = useDeliverTo();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState(true);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  // Fill the form once when the profile arrives — never over what the customer has started typing.
  const filled = useRef(false);
  useEffect(() => {
    if (!me.data || filled.current) return;
    filled.current = true;
    setName((typed) => typed || me.data.fullName || '');
    setEmail((typed) => typed || me.data.email || '');
    // New customers start with WhatsApp order updates on; they can switch it off here.
    setWhatsapp(welcome ? true : me.data.whatsappOptIn);
  }, [me.data, welcome]);

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const updated = await api<Me>('/local/me', { method: 'PATCH', body: { fullName: name.trim(), email: email.trim() || null, whatsappOptIn: whatsapp } });
      qc.setQueryData(['me'], updated);
      const s = useAuth.getState();
      if (s.user) s.setSession({ accessToken: s.accessToken!, refreshToken: s.refreshToken!, user: { ...s.user, fullName: updated.fullName } });
      if (welcome) return navigate(next, { replace: true });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(messageOf(err, t('lc.err.network')));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    const { refreshToken, clear } = useAuth.getState();
    // Leave this signed-in page first, or it would bounce to the login page once the session is gone.
    navigate('/', { replace: true });
    await disablePush();
    await api('/auth/logout', { method: 'POST', body: { refreshToken } }).catch(() => undefined);
    clear();
    qc.clear();
    // A saved address belongs to the account; keep only a plain pin for browsing.
    if (deliverTo.at?.addressId) deliverTo.set({ ...deliverTo.at, addressId: undefined });
  }

  const deskHeading = (key: MsgKey) => <h2 className="mb-3 hidden text-2xl lg:block">{t(key)}</h2>;

  return (
    <div className="min-h-screen bg-soft pb-16">
      {dashboard && <AppHeader wide="xl" />}
      <header className={`sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-white px-4 py-3 ${welcome ? '' : 'lg:hidden'}`}>
        {!welcome && (
          <Link to="/shops" className="grid h-10 w-10 place-items-center rounded-full hover:bg-soft" aria-label={t('lc.back')}>
            <ArrowLeft className="h-5 w-5" />
          </Link>
        )}
        <h1 className="text-2xl">{welcome ? t('lc.acc.welcome') : t('lc.acc.title')}</h1>
      </header>
      <div className={welcome ? '' : 'lg:mx-auto lg:grid lg:max-w-[1320px] lg:grid-cols-[272px_minmax(0,1fr)] lg:items-start lg:gap-8 lg:px-6 lg:pt-8'}>
        {dashboard && <Sidebar me={me.data} onLogout={() => void logout()} />}
        <main className={`mx-auto max-w-xl space-y-4 px-4 pt-4 ${welcome ? '' : 'lg:max-w-none lg:space-y-10 lg:px-0 lg:pt-0'}`}>
          {dashboard && <AccountOverview name={me.data?.fullName} />}

          <div id="profile" className="scroll-mt-24">
            {!welcome && deskHeading('lc.me.profile')}
            <div className={`space-y-4 ${welcome ? '' : 'lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0'}`}>
              <form onSubmit={saveProfile} className="space-y-4 rounded-2xl bg-white p-4 ring-1 ring-line lg:p-6" data-profile-form>
                {welcome && <p className="text-ink-2">{t('lc.acc.welcomeBody')}</p>}
                <p className="text-sm text-ink-2">
                  {t('lc.acc.phone')} <b className="text-ink">{me.data?.phone}</b>
                </p>
                <Field label={t('lc.acc.name')}>
                  <TextInput value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} autoComplete="name" autoFocus={welcome} />
                </Field>
                <Field label={t('lc.acc.email')} hint={t('lc.acc.emailHint')}>
                  <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                </Field>
                <Toggle checked={whatsapp} onChange={setWhatsapp} label={t('lc.acc.whatsapp')} hint={t('lc.acc.whatsappHint')} />
                <ErrorText>{error}</ErrorText>
                <Button type="submit" className={`w-full ${welcome ? '' : 'lg:w-auto lg:min-w-48'}`} disabled={busy || name.trim().length < 2}>
                  {welcome ? t('lc.acc.continue') : saved ? t('lc.saved') : t('lc.save')}
                </Button>
              </form>
              {!welcome && <PushCard />}
            </div>
          </div>

          {!welcome && (
            <>
              <nav className="divide-y divide-line overflow-hidden rounded-2xl bg-white ring-1 ring-line lg:hidden">
                {(
                  [
                    ['/orders', Receipt, t('lc.ord.all')],
                    ['/orders?tab=labs', FlaskConical, t('lc.lb.mine')],
                    ['/help', LifeBuoy, t('lc.help.title')],
                  ] as const
                ).map(([to, Icon, label]) => (
                  <Link key={to} to={to} className="flex items-center gap-3 p-4 font-bold hover:bg-soft">
                    <Icon className="h-5 w-5 text-ink-2" aria-hidden />
                    <span className="flex-1">{label}</span>
                    <ArrowRight className="h-4 w-4 text-ink-2" aria-hidden />
                  </Link>
                ))}
              </nav>

              <section id="addresses" className="scroll-mt-24 rounded-2xl bg-white p-4 ring-1 ring-line lg:p-6" data-addresses>
                <div className="mb-2 flex items-center justify-between lg:mb-4">
                  <h2 className="text-xl lg:text-2xl">{t('lc.acc.addresses')}</h2>
                  <Link to="/addresses/new?next=/account" className="inline-flex items-center gap-1 text-sm font-bold text-dz-red lg:rounded-lg lg:bg-dz-red lg:px-3 lg:py-2 lg:text-white lg:hover:bg-dz-red-deep">
                    <Plus className="h-4 w-4" aria-hidden /> {t('lc.acc.add')}
                  </Link>
                </div>
                {addresses.data?.length === 0 && <p className="py-3 text-sm text-ink-2">{t('lc.acc.noAddresses')}</p>}
                <div className={addresses.data?.length ? 'lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-6' : ''}>
                  {!!addresses.data?.length && (
                    <LiveMap
                      pins={addresses.data.map((a) => ({ id: a.id, at: { lat: a.lat, lng: a.lng }, kind: 'drop' as const, icon: ICON[a.label], label: t(ADDRESS_LABEL[a.label]) }))}
                      label={t('lc.acc.addresses')}
                      className="mb-2 aspect-[16/7] w-full rounded-2xl lg:mb-0 lg:aspect-[4/3]"
                    />
                  )}
                  <ul className="divide-y divide-line lg:divide-y-0 lg:space-y-2">
                    {addresses.data?.map((a) => {
                      const Icon = ICON[a.label];
                      return (
                        <li key={a.id} className="flex items-start gap-3 py-3 lg:rounded-xl lg:p-3 lg:ring-1 lg:ring-line lg:transition lg:hover:ring-black">
                          <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                          <div className="min-w-0 flex-1">
                            <b>{t(ADDRESS_LABEL[a.label])}</b>
                            {a.isDefault && <span className="ml-2 rounded bg-dz-yellow-soft px-1.5 text-xs font-bold">{t('lc.acc.default')}</span>}
                            <p className="text-sm text-ink-2">{[a.line1, a.line2, a.landmark, `${a.cityName} ${a.pincode}`].filter(Boolean).join(', ')}</p>
                          </div>
                          <Link to={`/addresses/${a.id}/edit?next=/account`} className="grid h-9 w-9 place-items-center rounded-full hover:bg-soft" aria-label={t('lc.edit')}>
                            <Pencil className="h-4 w-4" />
                          </Link>
                          <button
                            type="button"
                            className="grid h-9 w-9 place-items-center rounded-full text-dz-red hover:bg-dz-red-soft"
                            aria-label={t('lc.delete')}
                            onClick={() => {
                              if (!confirm(t('lc.acc.deleteConfirm'))) return;
                              remove.mutate(a.id);
                              if (deliverTo.at?.addressId === a.id) deliverTo.set({ ...deliverTo.at, addressId: undefined });
                            }}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </section>

              <div id="settings" className="scroll-mt-24">
                {deskHeading('lc.me.settings')}
                <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
                  <section className="rounded-2xl bg-white p-4 ring-1 ring-line lg:p-6">
                    <button type="button" onClick={openConsentDialog} data-open-consent className="flex w-full items-center justify-between gap-3 text-left">
                      <span>
                        <span className="block font-bold">Consent preferences</span>
                        <span className="block text-sm text-ink-2">What you agreed to share with Delivez, and whether you receive offers</span>
                      </span>
                      <span aria-hidden className="text-xl text-ink-3">›</span>
                    </button>
                  </section>

                  <section className="rounded-2xl bg-white p-4 ring-1 ring-line lg:p-6">
                    <Field label={t('lc.acc.language')}>
                      <Select value={lang} onChange={(e) => void setLanguage(e.target.value as LanguageCode)}>
                        {languages.map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.label} · {l.english}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </section>
                </div>
              </div>

              <Button variant="ghost" className="w-full lg:hidden" onClick={() => void logout()}>
                <LogOut className="h-4 w-4" aria-hidden /> {t('lc.acc.logout')}
              </Button>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

/** Desktop: who is signed in, and links to every part of the account. The part on screen is highlighted. */
function Sidebar({ me, onLogout }: { me: Me | undefined; onLogout: () => void }) {
  const { t } = useI18n();
  const active = useSectionInView();
  const initials =
    (me?.fullName ?? '')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || '?';
  const jump: { id: SectionId; icon: LucideIcon; label: MsgKey }[] = [
    { id: 'overview', icon: LayoutDashboard, label: 'lc.me.overview' },
    { id: 'profile', icon: UserRound, label: 'lc.me.profile' },
    { id: 'addresses', icon: MapPin, label: 'lc.acc.addresses' },
    { id: 'settings', icon: Settings, label: 'lc.me.settings' },
  ];
  const pages: { to: string; icon: LucideIcon; label: MsgKey }[] = [
    { to: '/orders', icon: Receipt, label: 'lc.ord.all' },
    { to: '/orders?tab=labs', icon: FlaskConical, label: 'lc.lb.mine' },
    { to: '/help', icon: LifeBuoy, label: 'lc.help.title' },
  ];
  const row = 'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left font-bold transition';
  return (
    <aside className="sticky top-24 space-y-4" data-account-sidebar>
      <div className="rounded-2xl bg-white p-5 ring-1 ring-line">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-dz-yellow text-xl font-black text-black" aria-hidden>
          {initials}
        </span>
        <b className="mt-3 block truncate text-lg">{me?.fullName || t('lc.acc.title')}</b>
        <span className="block text-sm text-ink-2">{me?.phone}</span>
      </div>
      <nav className="space-y-1 rounded-2xl bg-white p-2 ring-1 ring-line" aria-label={t('lc.acc.title')}>
        {jump.map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            type="button"
            onClick={() => scrollToId(id)}
            aria-current={active === id ? 'true' : undefined}
            className={`${row} ${active === id ? 'bg-black text-white' : 'hover:bg-soft'}`}
            data-jump={id}
          >
            <Icon className={`h-5 w-5 ${active === id ? 'text-dz-yellow' : 'text-ink-2'}`} aria-hidden />
            {t(label)}
          </button>
        ))}
        <hr className="mx-3 my-2 border-line" />
        {pages.map(({ to, icon: Icon, label }) => (
          <Link key={to} to={to} className={`${row} group hover:bg-soft`}>
            <Icon className="h-5 w-5 text-ink-2" aria-hidden />
            <span className="flex-1">{t(label)}</span>
            <ArrowRight className="h-4 w-4 text-ink-3 transition group-hover:translate-x-0.5 group-hover:text-ink" aria-hidden />
          </Link>
        ))}
        <hr className="mx-3 my-2 border-line" />
        <button type="button" onClick={onLogout} className={`${row} text-dz-red hover:bg-dz-red-soft`} data-sidebar-logout>
          <LogOut className="h-5 w-5" aria-hidden /> {t('lc.acc.logout')}
        </button>
      </nav>
    </aside>
  );
}

/** Which section is in the upper part of the window, for the sidebar's highlight. */
function useSectionInView(): SectionId {
  const [active, setActive] = useState<SectionId>('overview');
  useEffect(() => {
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting);
        const first = SECTIONS.find((id) => seen.get(id));
        if (first) setActive(first);
      },
      // A band across the upper third of the window, below the sticky header.
      { rootMargin: '-80px 0px -60% 0px' },
    );
    // The overview arrives with the orders; look the sections up once the page has drawn.
    const t = setTimeout(() => SECTIONS.forEach((id) => { const el = document.getElementById(id); if (el) io.observe(el); }), 0);
    return () => {
      clearTimeout(t);
      io.disconnect();
    };
  }, []);
  return active;
}
