import { Download, EyeOff, Eye, FileSpreadsheet, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { useDeleteFood, useFoodCategories, useFoods, useProfile, useSetFoodActive } from '../api/queries';
import FoodFormModal from '../components/FoodFormModal';
import { Badge, Button, ConfirmDialog, EmptyState, IconButton, PageHeader, QueryState, SeedBadge, Segmented } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { todayISO } from '../lib/dates';
import { TEMPLATE_COLUMNS } from '../lib/excel';
import { fmt1, fmtInt } from '../lib/format';
import { formatServing } from '../lib/units';
import type { Food } from '../types';

type Scope = 'all' | 'shared' | 'mine';

export default function FoodLibrary() {
  const { user } = useAuth();
  const profile = useProfile();
  const isAdmin = profile.data?.role === 'admin';
  const foods = useFoods();
  const cats = useFoodCategories();
  const setActive = useSetFoodActive();
  const del = useDeleteFood();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<number | 'all'>('all');
  const [scope, setScope] = useState<Scope>('all');
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<Food | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<Food | null>(null);

  const catName = useMemo(() => new Map((cats.data ?? []).map((c) => [c.id, c.name])), [cats.data]);
  const canEdit = (f: Food) => f.owner_id === user?.id || (f.owner_id === null && isAdmin);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (foods.data ?? []).filter((f) =>
      (showInactive || f.is_active) &&
      (category === 'all' || f.category_id === category) &&
      (scope === 'all' || (scope === 'shared' ? f.owner_id === null : f.owner_id === user?.id)) &&
      (!q || f.name.toLowerCase().includes(q)));
  }, [foods.data, search, category, scope, showInactive, user?.id]);

  function exportLibrary() {
    const rows = filtered.map((f) => [f.name, catName.get(f.category_id) ?? '', f.serving_size, f.serving_unit, f.calories, f.protein_g, f.carbs_g, f.fat_g, f.fibre_g]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[...TEMPLATE_COLUMNS], ...rows]), 'Foods');
    XLSX.writeFile(wb, `myfit-food-library-${todayISO()}.xlsx`);
  }

  return (
    <>
      <PageHeader title="Food Library" subtitle="Search foods, manage your custom foods and categories"
        actions={<>
          <Button variant="secondary" onClick={exportLibrary} disabled={!filtered.length}><Download className="h-4 w-4" />Export</Button>
          <Link to="/import" className="hidden min-h-10 items-center gap-2 rounded-full bg-surface-2 px-5 py-2.5 text-sm font-semibold hover:bg-gray-200 lg:inline-flex"><FileSpreadsheet className="h-4 w-4" />Excel import</Link>
          <Button onClick={() => { setEditing(null); setFormOpen(true); }}><Plus className="h-4 w-4" />Custom food</Button>
        </>} />

      <div className="mb-4 flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
          <input type="search" className="input bg-surface pl-9" placeholder="Search foods" aria-label="Search foods" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="input bg-surface lg:w-52" aria-label="Filter by category" value={category} onChange={(e) => setCategory(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
          <option value="all">All categories</option>
          {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <Segmented label="Library" value={scope} onChange={setScope} options={[{ value: 'all', label: 'All' }, { value: 'shared', label: 'Shared' }, { value: 'mine', label: 'My foods' }]} />
        <label className="flex items-center gap-2 text-sm text-gray-600"><input type="checkbox" className="h-4 w-4 accent-brand-500" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />Show inactive</label>
      </div>

      <QueryState query={foods}>
        {() => filtered.length === 0 ? (
          <EmptyState title="No foods match" description="Adjust filters, create a custom food or import from Excel."
            action={<Button onClick={() => { setEditing(null); setFormOpen(true); }}><Plus className="h-4 w-4" />Custom food</Button>} />
        ) : (
          <div className="card overflow-hidden">
            <p className="border-b border-gray-100 px-4 py-2 text-xs text-gray-500">{filtered.length} food{filtered.length === 1 ? '' : 's'} · nutrition per serving</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-2/60 text-left text-xs uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Food</th>
                    <th className="hidden px-3 py-2.5 font-medium md:table-cell">Category</th>
                    <th className="px-3 py-2.5 font-medium">Serving</th>
                    <th className="px-3 py-2.5 text-right font-medium">kcal</th>
                    <th className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">Protein</th>
                    <th className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">Carbs</th>
                    <th className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">Fat</th>
                    <th className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">Fibre</th>
                    <th className="px-3 py-2.5"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filtered.map((f) => (
                    <tr key={f.id} className={f.is_active ? '' : 'opacity-60'}>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5 font-medium">
                          {f.name}
                          {f.is_seed && <SeedBadge />}
                          {f.owner_id ? <Badge tone="blue">My food</Badge> : <Badge>Shared</Badge>}
                          {!f.is_active && <Badge tone="red">Inactive</Badge>}
                        </div>
                        <p className="text-xs text-gray-500 md:hidden">{catName.get(f.category_id)}</p>
                      </td>
                      <td className="hidden px-3 py-2.5 text-gray-600 md:table-cell">{catName.get(f.category_id)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-gray-600">{formatServing(f.serving_size, f.serving_unit)}</td>
                      <td className="px-3 py-2.5 text-right font-medium tabular-nums">{fmtInt(f.calories)}</td>
                      <td className="hidden px-3 py-2.5 text-right tabular-nums sm:table-cell">{fmt1(f.protein_g)}</td>
                      <td className="hidden px-3 py-2.5 text-right tabular-nums sm:table-cell">{fmt1(f.carbs_g)}</td>
                      <td className="hidden px-3 py-2.5 text-right tabular-nums sm:table-cell">{fmt1(f.fat_g)}</td>
                      <td className="hidden px-3 py-2.5 text-right tabular-nums sm:table-cell">{fmt1(f.fibre_g)}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-right">
                        {canEdit(f) && (
                          <>
                            <IconButton label={`Edit ${f.name}`} onClick={() => { setEditing(f); setFormOpen(true); }}><Pencil className="h-4 w-4" /></IconButton>
                            <IconButton label={f.is_active ? `Deactivate ${f.name}` : `Activate ${f.name}`} disabled={setActive.isPending}
                              onClick={async () => {
                                try { await setActive.mutateAsync({ id: f.id, is_active: !f.is_active }); toast.success(f.is_active ? 'Food hidden from search' : 'Food reactivated'); } catch (e) { toast.error(e); }
                              }}>{f.is_active ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</IconButton>
                            <IconButton label={`Delete ${f.name}`} onClick={() => setDeleting(f)}><Trash2 className="h-4 w-4" /></IconButton>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </QueryState>

      <FoodFormModal open={formOpen} onClose={() => setFormOpen(false)} food={editing} isAdmin={isAdmin} />
      <ConfirmDialog open={!!deleting} title="Delete food" loading={del.isPending} onClose={() => setDeleting(null)}
        message={<>Delete <b>{deleting?.name}</b> from the library? Past diary entries keep their saved nutrition values. To just hide it from search, deactivate it instead.</>}
        onConfirm={async () => {
          try { await del.mutateAsync(deleting!.id); toast.success('Food deleted'); setDeleting(null); } catch (e) { toast.error(e); }
        }} />
    </>
  );
}
