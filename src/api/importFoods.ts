import type { ValidatedRow } from '../lib/excel';
import { supabase } from '../lib/supabase';

export interface ImportResult {
  inserted: number;
  updated: number;
  skipped: number;
  invalid: number;
  failed: { rowNumber: number; name: string; message: string }[];
  batchId: string | null;
}

/**
 * Persist the user's confirmed import plan.
 * Only rows whose action is "create" or "update" are written; "update" is only
 * possible when the user explicitly chose it for a duplicate.
 */
export async function runImport(opts: {
  rows: ValidatedRow[];
  file: File;
  userId: string;
  target: 'personal' | 'shared';
}): Promise<ImportResult> {
  const { rows, file, userId, target } = opts;
  const ownerId = target === 'shared' ? null : userId;
  const result: ImportResult = { inserted: 0, updated: 0, skipped: 0, invalid: 0, failed: [], batchId: null };

  const toCreate = rows.filter((r) => r.action === 'create' && r.status !== 'invalid' && r.status !== 'duplicate_in_file');
  const toUpdate = rows.filter((r) => r.action === 'update' && r.status === 'duplicate' && r.match?.scope === 'same');
  result.invalid = rows.filter((r) => r.status === 'invalid').length;
  result.skipped = rows.length - result.invalid - toCreate.length - toUpdate.length;

  const payload = (r: ValidatedRow) => ({
    name: r.data.name,
    category_id: r.data.category_id!,
    serving_size: r.data.serving_size,
    serving_unit: r.data.serving_unit!,
    calories: r.data.calories,
    protein_g: r.data.protein_g,
    carbs_g: r.data.carbs_g,
    fat_g: r.data.fat_g,
    fibre_g: r.data.fibre_g,
  });

  // Inserts in chunks; if a chunk fails (e.g. a duplicate created meanwhile), retry row-by-row
  for (let i = 0; i < toCreate.length; i += 200) {
    const chunk = toCreate.slice(i, i + 200);
    const { error } = await supabase.from('foods').insert(chunk.map((r) => ({ ...payload(r), owner_id: ownerId })));
    if (!error) { result.inserted += chunk.length; continue; }
    for (const r of chunk) {
      const { error: e } = await supabase.from('foods').insert({ ...payload(r), owner_id: ownerId });
      if (e) result.failed.push({ rowNumber: r.rowNumber, name: r.data.name, message: e.code === '23505' ? 'Already exists (not overwritten)' : e.message });
      else result.inserted++;
    }
  }

  for (const r of toUpdate) {
    const { data, error } = await supabase.from('foods').update(payload(r)).eq('id', r.match!.id).select('id');
    if (error || !data?.length) result.failed.push({ rowNumber: r.rowNumber, name: r.data.name, message: error?.message ?? 'Not permitted to update this food' });
    else result.updated++;
  }

  // Keep a copy of the uploaded file and an audit record (best effort for the file)
  let storagePath: string | null = `${userId}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, '_')}`;
  const up = await supabase.storage.from('imports').upload(storagePath, file, { upsert: false, contentType: file.type || 'application/octet-stream' });
  if (up.error) storagePath = null;

  const { data: batch } = await supabase.from('import_batches').insert({
    file_name: file.name, storage_path: storagePath, target, total_rows: rows.length,
    inserted: result.inserted, updated: result.updated, skipped: result.skipped + result.failed.length, invalid: result.invalid,
  }).select('id').single();
  result.batchId = batch?.id ?? null;
  return result;
}
