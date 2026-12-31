import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Activity, BadgePercent, Landmark, RotateCcw, Bike, BarChart3, Car, ClipboardList, Clock, FileCheck2, KeyRound, LayoutDashboard, LifeBuoy, Map, MapPinned, MessageSquareText, ScrollText, ShieldCheck, Store, Truck, Users, type LucideIcon } from 'lucide-react';
import { api, useAuth } from '../lib/api';
import { CAN, can, DISPATCH_ONLY, type AdminMe, type AdminRole } from '../lib/types';
import { Brand } from '../components/ui';
import { AdminBell } from '../components/AdminBell';
import { TestModeBanner } from '../components/TestMode';
import { disablePush } from '../lib/push';

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => api<AdminMe>('/admin/me'), staleTime: 5 * 60_000 });

const NAV: { to: string; label: string; icon: LucideIcon; end?: boolean; roles?: AdminRole[] }[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/stores', label: 'Stores', icon: Store },
  { to: '/orders', label: 'Orders', icon: ClipboardList },
  { to: '/dispatch', label: 'Driver assignment', icon: Truck },
  { to: '/riders', label: 'Riders', icon: Bike },
  { to: '/attendance', label: 'Attendance', icon: Clock },
  { to: '/vehicles', label: 'Vehicles', icon: Car },
  { to: '/support', label: 'Support', icon: LifeBuoy },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
  { to: '/coupons', label: 'Coupons', icon: BadgePercent, roles: CAN.couponsView },
  { to: '/documents', label: 'Documents', icon: FileCheck2 },
  { to: '/bank-accounts', label: 'Shop bank accounts', icon: Landmark, roles: CAN.cancelBankChange },
  { to: '/refunds', label: 'Refunds', icon: RotateCcw, roles: CAN.viewRefunds },
  { to: '/team', label: 'Team', icon: Users, roles: CAN.team },
  { to: '/map', label: 'Map & areas', icon: MapPinned },
  { to: '/permissions', label: 'Roles', icon: KeyRound },
  { to: '/cities', label: 'Cities', icon: Map },
  { to: '/legal', label: 'Legal', icon: ScrollText },
  { to: '/audit', label: 'Audit log', icon: ShieldCheck, roles: CAN.audit },
  { to: '/system', label: 'System', icon: Activity, roles: CAN.system },
  // Local dev phone for SMS / WhatsApp; never shown in a production build.
  ...(import.meta.env.DEV ? [{ to: '/dev/messages', label: 'Messages (dev)', icon: MessageSquareText }] : []),
];

export default function Layout() {
  const { data: me, isLoading } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const isAm = me?.role === 'ACCOUNT_MANAGER';
  // City dispatchers get the Driver assignment screen and nothing else.
  const dispatchOnly = can(me?.role, DISPATCH_ONLY);
  // Only once we know who this is: account managers and dispatchers can't read the console's data (they'd just get 403s).
  const pending = useQuery({ queryKey: ['documents', 'PENDING'], queryFn: () => api<{ superseded: boolean }[]>('/admin/documents?status=PENDING'), refetchInterval: 30_000, enabled: !!me && !isAm && !dispatchOnly });
  const pendingCount = pending.data?.filter((d) => !d.superseded).length ?? 0;
  const nav = dispatchOnly ? NAV.filter((n) => n.to === '/dispatch') : NAV.filter((n) => !n.roles || can(me?.role, n.roles));

  async function logout() {
    await disablePush();
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    useAuth.getState().clear();
    qc.clear();
    navigate('/login', { replace: true });
  }

  const link = (n: (typeof NAV)[number]) => (
    <NavLink
      key={n.to}
      to={n.to}
      end={n.end}
      className={({ isActive }) =>
        `flex shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 py-2 text-sm font-bold transition ${isActive ? 'text-dz-red shadow-[inset_0_-3px_0_var(--color-dz-red)]' : 'text-black/80 hover:text-dz-red'}`
      }
    >
      <n.icon className="h-4 w-4" aria-hidden />
      {n.label}
      {n.to === '/documents' && pendingCount > 0 && <span className="rounded-full bg-dz-red px-1.5 text-xs text-white">{pendingCount}</span>}
    </NavLink>
  );

  // Account managers have their own phone-first view and no access to the console pages. Until we know the role,
  // render nothing, so a console page (and its data requests) doesn't start for someone who can't see it.
  if (isLoading) return <div className="min-h-screen bg-soft" />;
  if (isAm) return <Navigate to="/am" replace />;
  if (dispatchOnly && location.pathname !== '/dispatch') return <Navigate to="/dispatch" replace />;

  return (
    <div className="min-h-screen bg-soft">
      <header className="dz-header sticky top-0 z-40">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-4 px-5">
          <Brand />
          <div className="ml-auto flex items-center gap-3 text-sm">
            <AdminBell />
            {me && (
              <span className="hidden text-right leading-tight sm:block">
                <b className="block">{me.user.fullName ?? me.user.phone}</b>
                <span className="text-xs">
                  {me.role === 'DISPATCHER' ? 'Driver assignment' : me.role.replace(/_/g, ' ')} · <span data-my-area>{me.scope?.label ?? (me.allCities ? 'All cities' : me.cities.map((c) => c.name).join(', '))}</span>
                </span>
              </span>
            )}
            <button type="button" onClick={logout} className="rounded-lg border-[1.5px] border-black px-3 py-1.5 font-bold hover:bg-black/5">
              Log out
            </button>
          </div>
        </div>
        {/* Phones: one swipeable row. Laptop and up: wraps to a second line instead of hiding the last items. */}
        <nav className="mx-auto flex max-w-[1400px] gap-1 overflow-x-auto border-t border-black/10 px-3 [scrollbar-width:none] lg:flex-wrap lg:overflow-visible" aria-label="Admin">
          {nav.map(link)}
        </nav>
      </header>
      <TestModeBanner />
      <main className="mx-auto max-w-[1400px] px-5 py-6">
        <Outlet />
      </main>
    </div>
  );
}
