import clsx from 'clsx';
import {
  Activity, BarChart3, BookOpen, Droplet, Dumbbell, FileSpreadsheet, Footprints, Home, LayoutDashboard, ListChecks, LogOut,
  Moon, Settings, Target, User, Utensils, Apple, Pill,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useProfile } from '../api/queries';
import { useAuth } from '../hooks/useAuth';

const WEB_NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/diary', label: 'Food Diary', icon: Utensils },
  { to: '/foods', label: 'Food Library', icon: BookOpen },
  { to: '/import', label: 'Excel Import', icon: FileSpreadsheet },
  { to: '/workouts', label: 'Workout Logs', icon: Dumbbell },
  { to: '/gym-plan', label: 'Gym Plan', icon: ListChecks },
  { to: '/workout-master', label: 'Workout Master', icon: ListChecks, admin: true },
  { to: '/activity', label: 'Activity & Steps', icon: Footprints },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
  { to: '/sleep', label: 'Sleep & Energy', icon: Moon },
  { to: '/water', label: 'Water Intake', icon: Droplet },
  { to: '/medicines', label: 'Medicine Intake', icon: Pill },
  { to: '/goals', label: 'Goals', icon: Target },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const MOBILE_NAV = [
  { to: '/', label: 'Summary', icon: Home, match: ['/'] },
  { to: '/diary', label: 'Food', icon: Apple, match: ['/diary', '/foods', '/import'] },
  { to: '/activity', label: 'Activity', icon: Activity, match: ['/activity', '/workouts', '/gym-plan', '/sleep', '/water', '/medicines'] },
  { to: '/reports', label: 'Trends', icon: BarChart3, match: ['/reports'] },
  { to: '/profile', label: 'Profile', icon: User, match: ['/profile', '/goals', '/settings', '/workout-master'] },
];

/** Secondary tabs shown on mobile within the Food and Activity sections. */
const SECTION_TABS: Record<string, { to: string; label: string }[]> = {
  food: [{ to: '/diary', label: 'Diary' }, { to: '/foods', label: 'Library' }, { to: '/import', label: 'Import' }],
  activity: [{ to: '/activity', label: 'Steps' }, { to: '/workouts', label: 'Logs' }, { to: '/gym-plan', label: 'Gym Plan' }, { to: '/sleep', label: 'Sleep' }, { to: '/water', label: 'Water' }, { to: '/medicines', label: 'Meds' }],
};

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-brand-500 text-black">
        <svg viewBox="0 0 32 32" className="h-5 w-5" aria-hidden><path d="M9 17l4 4 10-10" stroke="currentColor" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </div>
      <span className="text-[17px] font-bold tracking-tight">MyFit <span className="text-brand-500">Tracker</span></span>
    </div>
  );
}

export default function Layout() {
  const { pathname } = useLocation();
  const { signOut, user } = useAuth();
  const profile = useProfile();
  const isAdmin = profile.data?.role === 'admin';
  const section = ['/diary', '/foods', '/import'].includes(pathname) ? 'food' : ['/activity', '/workouts', '/gym-plan', '/sleep', '/water', '/medicines'].includes(pathname) ? 'activity' : null;
  const scrolled = useScrolled();

  // iOS-style: each screen starts at the top when you switch tabs
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  return (
    <div className="min-h-dvh bg-canvas lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-white/5 bg-canvas px-3 py-5 lg:flex">
        <div className="px-3 pb-6"><Logo /></div>
        <nav aria-label="Main" className="flex-1 space-y-0.5 overflow-y-auto">
          {WEB_NAV.map(({ to, label, icon: Icon, end, admin }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => clsx('flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                isActive ? 'bg-surface text-brand-500' : 'text-gray-600 hover:bg-surface hover:text-gray-900')}>
              <Icon className="h-[18px] w-[18px]" />
              <span className="flex-1">{label}</span>
              {admin && isAdmin && <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-gray-500">Admin</span>}
            </NavLink>
          ))}
        </nav>
        <div className="mt-4 rounded-2xl bg-surface p-3">
          <p className="truncate text-sm font-medium text-gray-900">{profile.data?.full_name || 'My account'}</p>
          <p className="truncate text-xs text-gray-500">{user?.email}</p>
          <button onClick={signOut} className="mt-3 flex items-center gap-2 text-sm text-gray-500 hover:text-gray-800">
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Mobile top bar – transparent at rest, frosted once content scrolls under it */}
        <header className={clsx('pt-safe sticky top-0 z-30 transition-colors lg:hidden',
          scrolled || section ? 'border-b border-white/5 bg-canvas/75 backdrop-blur-xl backdrop-saturate-150' : 'bg-canvas')}>
          {section ? (
            <nav aria-label="Section" className="mx-4 my-2 flex gap-0.5 rounded-[10px] bg-surface-2 p-0.5">
              {SECTION_TABS[section].map((t) => (
                <NavLink key={t.to} to={t.to} end
                  className={({ isActive }) => clsx('flex-1 rounded-lg py-1.5 text-center text-[13px] font-semibold transition-colors', isActive ? 'bg-gray-400 text-white shadow-sm' : 'text-gray-600')}>
                  {t.label}
                </NavLink>
              ))}
            </nav>
          ) : <div className="h-1" />}
        </header>

        <main id="main" className="mx-auto w-full max-w-6xl px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-3 sm:px-6 lg:px-8 lg:pb-10 lg:pt-8">
          <Outlet />
        </main>
      </div>

      {/* Mobile tab bar */}
      <nav aria-label="Main" className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#121212]/80 backdrop-blur-xl backdrop-saturate-150 lg:hidden">
        <ul className="mx-auto flex max-w-md">
          {MOBILE_NAV.map(({ to, label, icon: Icon, match }) => {
            const active = match.includes(pathname);
            return (
              <li key={to} className="flex-1">
                <NavLink to={to} aria-current={active ? 'page' : undefined}
                  className={clsx('flex flex-col items-center gap-1 pb-1.5 pt-2 text-[10px] font-medium tracking-wide transition-colors', active ? 'text-brand-500' : 'text-gray-500')}>
                  <Icon className={clsx('h-6 w-6', active && 'stroke-[2.4]')} />
                  {label}
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

function useScrolled(threshold = 8) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > threshold);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [threshold]);
  return scrolled;
}
