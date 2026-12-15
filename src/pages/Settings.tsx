import { useQuery } from '@tanstack/react-query';
import { Ban, Camera, CheckCircle2, Download, LogOut, ShieldCheck, User } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useProfile, useSetRole, useSetUserBlocked, useUpdateProfile, useUsers } from '../api/queries';
import { Badge, Button, Card, PageHeader, QueryState, SelectInput, Spinner, TextInput } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { shiftDate, todayISO } from '../lib/dates';
import { calculateBmr } from '../lib/energy';
import { exportRange } from '../lib/export';
import { fmtInt } from '../lib/format';
import { supabase } from '../lib/supabase';
import type { Profile } from '../types';

export function useAvatarUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ['avatar', path],
    enabled: !!path,
    staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from('avatars').createSignedUrl(path!, 3600);
      if (error) throw error;
      return data.signedUrl;
    },
  });
}

export function Avatar({ profile, size = 64 }: { profile: Profile | undefined; size?: number }) {
  const url = useAvatarUrl(profile?.avatar_path);
  return (
    <div className="flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-50 text-brand-700" style={{ width: size, height: size }}>
      {url.data ? <img src={url.data} alt="" className="h-full w-full object-cover" /> : <User className="h-1/2 w-1/2" />}
    </div>
  );
}

export default function Settings() {
  const profile = useProfile();
  const { user, signOut } = useAuth();
  return (
    <>
      <PageHeader title="Settings" subtitle={user?.email} actions={<Button variant="secondary" onClick={signOut}><LogOut className="h-4 w-4" />Sign out</Button>} />
      <QueryState query={profile}>
        {(p) => (
          <div className="grid gap-4 lg:grid-cols-2">
            <ProfileForm profile={p} />
            <div className="space-y-4">
              <ExportCard profile={p} />
              {p.role === 'admin' && <AdminUsers selfId={p.id} />}
            </div>
          </div>
        )}
      </QueryState>
    </>
  );
}

function ProfileForm({ profile }: { profile: Profile }) {
  const update = useUpdateProfile();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [f, setF] = useState({ full_name: '', sex: '', birth_year: '', height_cm: '', weight_kg: '', bmr_override: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setF({
      full_name: profile.full_name ?? '', sex: profile.sex ?? '', birth_year: profile.birth_year ? String(profile.birth_year) : '',
      height_cm: profile.height_cm ? String(profile.height_cm) : '', weight_kg: profile.weight_kg ? String(profile.weight_kg) : '',
      bmr_override: profile.bmr_override ? String(profile.bmr_override) : '',
    });
  }, [profile]);

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));
  const optNum = (v: string) => (v === '' ? null : Number(v));
  const preview = calculateBmr({ sex: (f.sex || null) as Profile['sex'], birth_year: optNum(f.birth_year), height_cm: optNum(f.height_cm), weight_kg: optNum(f.weight_kg), bmr_override: optNum(f.bmr_override) });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const year = new Date().getFullYear();
    const check = (k: keyof typeof f, min: number, max: number, msg: string) => {
      if (f[k] === '') return;
      const n = Number(f[k]);
      if (Number.isNaN(n) || n < min || n > max) errs[k] = msg;
    };
    if (f.full_name.length > 100) errs.full_name = 'Max 100 characters';
    check('birth_year', 1900, year - 10, `Between 1900 and ${year - 10}`);
    check('height_cm', 50, 260, 'Between 50 and 260 cm');
    check('weight_kg', 20, 400, 'Between 20 and 400 kg');
    check('bmr_override', 800, 5000, 'Between 800 and 5000 kcal');
    setErrors(errs);
    if (Object.keys(errs).length) return;
    try {
      await update.mutateAsync({
        full_name: f.full_name.trim() || null, sex: (f.sex || null) as Profile['sex'], birth_year: optNum(f.birth_year) as number | null,
        height_cm: optNum(f.height_cm), weight_kg: optNum(f.weight_kg), bmr_override: optNum(f.bmr_override) as number | null,
      });
      toast.success('Profile saved');
    } catch (err) { toast.error(err); }
  }

  async function uploadAvatar(file: File | undefined) {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { toast.error('Use a PNG, JPG or WebP image'); return; }
    if (file.size > 2 * 1024 * 1024) { toast.error('Image must be under 2 MB'); return; }
    setUploading(true);
    try {
      const path = `${profile.id}/avatar-${Date.now()}.${file.type.split('/')[1]}`;
      const { error } = await supabase.storage.from('avatars').upload(path, file, { contentType: file.type });
      if (error) throw error;
      const old = profile.avatar_path;
      await update.mutateAsync({ avatar_path: path });
      if (old) await supabase.storage.from('avatars').remove([old]);
      toast.success('Photo updated');
    } catch (err) { toast.error(err); } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <Card title="Profile & body metrics" subtitle="Used to estimate resting energy and step calories">
      <div className="mb-4 flex items-center gap-4">
        <Avatar profile={profile} />
        <div>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" id="avatar" onChange={(e) => uploadAvatar(e.target.files?.[0])} />
          <Button variant="secondary" size="sm" loading={uploading} onClick={() => fileRef.current?.click()}><Camera className="h-4 w-4" />Change photo</Button>
          <p className="mt-1 text-xs text-gray-500">PNG/JPG/WebP, up to 2 MB. Stored privately.</p>
        </div>
      </div>
      <form onSubmit={submit} className="grid grid-cols-2 gap-3" noValidate>
        <TextInput className="col-span-2" label="Full name" value={f.full_name} onChange={set('full_name')} error={errors.full_name} maxLength={100} />
        <SelectInput label="Sex" value={f.sex} onChange={set('sex')}>
          <option value="">Prefer not to say</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option>
        </SelectInput>
        <TextInput label="Birth year" type="number" inputMode="numeric" value={f.birth_year} onChange={set('birth_year')} error={errors.birth_year} />
        <TextInput label="Height (cm)" type="number" inputMode="decimal" value={f.height_cm} onChange={set('height_cm')} error={errors.height_cm} />
        <TextInput label="Weight (kg)" type="number" inputMode="decimal" value={f.weight_kg} onChange={set('weight_kg')} error={errors.weight_kg} />
        <TextInput className="col-span-2" label="Resting energy override (kcal, optional)" type="number" inputMode="numeric" value={f.bmr_override} onChange={set('bmr_override')} error={errors.bmr_override}
          hint="Leave blank to calculate from your metrics (Mifflin–St Jeor)." />
        <p className="col-span-2 rounded-xl bg-gray-50 px-3 py-2 text-sm text-gray-700">
          Resting energy: <b>{fmtInt(preview.bmr)} kcal/day</b> <span className="text-gray-500">({preview.source === 'override' ? 'manual' : preview.source === 'calculated' ? 'calculated' : 'default – fill in all metrics'})</span>
        </p>
        <div className="col-span-2 flex justify-end"><Button type="submit" loading={update.isPending}>Save profile</Button></div>
      </form>
    </Card>
  );
}

function ExportCard({ profile }: { profile: Profile }) {
  const toast = useToast();
  const [start, setStart] = useState(shiftDate(todayISO(), -29));
  const [end, setEnd] = useState(todayISO());
  const [busy, setBusy] = useState(false);
  const valid = start <= end && (new Date(end).getTime() - new Date(start).getTime()) / 86400000 <= 400;
  return (
    <Card title="Export data" subtitle="Download your logged data as an Excel workbook">
      <div className="grid grid-cols-2 gap-3">
        <TextInput label="From" type="date" value={start} max={end} onChange={(e) => setStart(e.target.value)} />
        <TextInput label="To" type="date" value={end} max={todayISO()} onChange={(e) => setEnd(e.target.value)} />
      </div>
      {!valid && <p className="mt-2 text-xs text-red-600">Choose a valid range of up to 400 days.</p>}
      <p className="mt-2 text-xs text-gray-500">Includes daily summary, food diary, workouts, steps, sleep check-ins and water intake.</p>
      <Button className="mt-3" variant="secondary" disabled={!valid} loading={busy} onClick={async () => {
        setBusy(true);
        try { await exportRange(start, end, profile); toast.success('Export downloaded'); } catch (e) { toast.error(e); } finally { setBusy(false); }
      }}><Download className="h-4 w-4" />Download .xlsx</Button>
    </Card>
  );
}

function AdminUsers({ selfId }: { selfId: string }) {
  const users = useUsers(true);
  const setRole = useSetRole();
  const setBlocked = useSetUserBlocked();
  const toast = useToast();
  return (
    <Card title={<span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-brand-600" />Admin · Users</span>} subtitle="Manage user roles and block or restore account access">
      {users.isPending ? <Spinner /> : (
        <ul className="divide-y divide-gray-100 text-sm">
          {users.data?.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{u.full_name || 'Unnamed user'} {u.id === selfId && <Badge>You</Badge>} {u.is_blocked && <Badge tone="red">Blocked</Badge>}</p>
                <p className="text-xs text-gray-500" title={u.id}>ID {u.id.slice(0, 8)} · {u.role}</p>
              </div>
              <select className="input w-28 py-1.5 text-xs" aria-label={`Role for ${u.full_name || 'user'}`} value={u.role} disabled={setRole.isPending || u.id === selfId}
                onChange={async (e) => {
                  try { await setRole.mutateAsync({ id: u.id, role: e.target.value as Profile['role'] }); toast.success('Role updated'); } catch (err) { toast.error(err); }
                }}>
                <option value="user">User</option><option value="admin">Admin</option>
              </select>
              <Button size="sm" variant={u.is_blocked ? 'secondary' : 'danger'} disabled={u.id === selfId || (u.role === 'admin' && !u.is_blocked) || setBlocked.isPending}
                onClick={async () => {
                  try {
                    await setBlocked.mutateAsync({ id: u.id, blocked: !u.is_blocked });
                    toast.success(u.is_blocked ? 'Account access restored' : 'Account blocked');
                  } catch (err) { toast.error(err); }
                }}>
                {u.is_blocked ? <><CheckCircle2 className="h-4 w-4" />Unblock</> : <><Ban className="h-4 w-4" />Block</>}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
