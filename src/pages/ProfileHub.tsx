import { BookOpen, ChevronRight, Droplet, FileSpreadsheet, ListChecks, LogOut, Moon, Settings, Target } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useProfile } from '../api/queries';
import { Badge } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { Avatar } from './Settings';

const GROUPS = [
  [
    { to: '/goals', label: 'Goals', desc: 'Calorie, macro, step, sleep & water targets', icon: Target, color: '#fa114f' },
    { to: '/sleep', label: 'Sleep & Energy', desc: 'Daily check-in', icon: Moon, color: '#bf5af2' },
    { to: '/water', label: 'Water Intake', desc: 'Log drinks through the day', icon: Droplet, color: '#40c8e0' },
  ],
  [
    { to: '/foods', label: 'Food Library', desc: 'Search & custom foods', icon: BookOpen, color: '#ff9f0a' },
    { to: '/import', label: 'Excel Import', desc: 'Bulk-add foods', icon: FileSpreadsheet, color: '#30d158' },
    { to: '/workout-master', label: 'Workout Master', desc: 'Exercises by category', icon: ListChecks, color: '#0a84ff' },
  ],
  [
    { to: '/settings', label: 'Settings', desc: 'Profile, photo, export, users', icon: Settings, color: '#8e8e93' },
  ],
];

export default function ProfileHub() {
  const profile = useProfile();
  const { user, signOut } = useAuth();
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div className="flex flex-col items-center pt-2 text-center">
        <Avatar profile={profile.data} size={88} />
        <h1 className="mt-3 max-w-full truncate text-2xl font-bold tracking-tight">{profile.data?.full_name || 'My profile'}</h1>
        <p className="max-w-full truncate text-sm text-gray-500">{user?.email}</p>
        {profile.data?.role === 'admin' && <div className="mt-2"><Badge tone="green">Admin</Badge></div>}
      </div>
      {GROUPS.map((group, gi) => (
        <nav key={gi} aria-label={gi === 0 ? 'Profile' : undefined} className="card overflow-hidden">
          {group.map(({ to, label, desc, icon: Icon, color }, i) => (
            <Link key={to} to={to} className="flex items-center gap-3 pl-4 transition-colors active:bg-surface-2 hover:bg-surface-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: color }}><Icon className="h-[18px] w-[18px]" /></span>
              <span className={`flex min-w-0 flex-1 items-center gap-2 py-3 pr-4 ${i ? 'border-t border-gray-100' : ''}`}>
                <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium">{label}</span><span className="block truncate text-xs text-gray-500">{desc}</span></span>
                <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" />
              </span>
            </Link>
          ))}
        </nav>
      ))}
      <button onClick={signOut} className="card flex w-full items-center justify-center gap-2 px-4 py-3.5 text-[15px] font-semibold text-red-600 active:bg-surface-2">
        <LogOut className="h-4 w-4" />Sign out
      </button>
    </div>
  );
}
