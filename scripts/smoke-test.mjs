#!/usr/bin/env node
/**
 * End-to-end smoke test against a REAL Supabase project.
 *
 *   SMOKE_EMAIL=you+test@example.com SMOKE_PASSWORD=secret123 npm run smoke
 *
 * Reads VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY from .env.local (or env).
 * Signs in (or signs up) the test user, exercises every workflow through the same
 * API the app uses, verifies results, and deletes everything it created.
 * Use a dedicated test account – never your real one.
 */
import { createClient } from '@supabase/supabase-js';
import { existsSync, readFileSync } from 'node:fs';

for (const f of ['.env.local', '.env']) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key, SMOKE_EMAIL: email, SMOKE_PASSWORD: password } = process.env;
if (!url || !key || !email || !password) {
  console.error('Set VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, SMOKE_EMAIL and SMOKE_PASSWORD.');
  process.exit(2);
}

const sb = createClient(url, key, { auth: { persistSession: false } });
const date = '2000-01-15'; // far-past date so the test never mixes with real logs
let passed = 0, failed = 0;
const created = { foods: [], exercises: [] };

async function step(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`  ✗ ${name}\n      ${e.message ?? e}`); }
}
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };
const must = (res) => { if (res.error) throw new Error(res.error.message); return res.data; };

console.log(`\nMyFit Tracker smoke test → ${url}\n`);

// --- Auth --------------------------------------------------------------
let user;
await step('sign in (or sign up) test user', async () => {
  let r = await sb.auth.signInWithPassword({ email, password });
  if (r.error) {
    r = await sb.auth.signUp({ email, password, options: { data: { full_name: 'Smoke Test' } } });
    if (r.error) throw r.error;
    if (!r.data.session) throw new Error('Sign-up needs email confirmation – confirm the email, then re-run.');
  }
  user = r.data.user;
});
if (!user) process.exit(1);

let profile;
await step('profile + default goals created by trigger', async () => {
  profile = must(await sb.from('profiles').select('*').eq('id', user.id).single());
  const goals = must(await sb.from('goals').select('*').eq('user_id', user.id).single());
  ok(goals.calories > 0, 'goals missing');
});
const isAdmin = profile?.role === 'admin';
console.log(`    (test user role: ${profile?.role})`);

await step('cannot self-promote to admin (if not admin)', async () => {
  if (isAdmin) return;
  const r = await sb.from('profiles').update({ role: 'admin' }).eq('id', user.id);
  ok(r.error, 'role change should be rejected');
});

// --- Goals ---------------------------------------------------------------
await step('update goals', async () => {
  const g = must(await sb.from('goals').update({ steps: 9000 }).eq('user_id', user.id).select().single());
  ok(g.steps === 9000, 'steps goal not saved');
});

// --- Food library + diary -------------------------------------------------
let cats, food;
await step('read categories and seeded shared foods', async () => {
  cats = must(await sb.from('food_categories').select('*'));
  const seeds = must(await sb.from('foods').select('id').eq('is_seed', true).limit(1));
  ok(cats.length >= 10 && seeds.length === 1, 'seed data missing – run migrations');
});
await step('create custom food (private)', async () => {
  food = must(await sb.from('foods').insert({
    owner_id: user.id, name: `Smoke Test Dal ${Date.now()}`, category_id: cats[0].id, serving_size: 100, serving_unit: 'g',
    calories: 120, protein_g: 8, carbs_g: 18, fat_g: 2, fibre_g: 4,
  }).select().single());
  created.foods.push(food.id);
});
await step('duplicate custom food name is rejected', async () => {
  const r = await sb.from('foods').insert({ owner_id: user.id, name: food.name.toUpperCase(), category_id: cats[0].id, serving_size: 1, serving_unit: 'g', calories: 1 });
  ok(r.error?.code === '23505', 'expected unique violation');
});
let entry;
await step('diary entry: 150 g → 1.5 servings, totals computed in DB', async () => {
  entry = must(await sb.from('food_entries').insert({ entry_date: date, meal: 'lunch', food_id: food.id, servings: 1.5 }).select().single());
  ok(Number(entry.calories) === 180 && Number(entry.protein_g) === 12 && Number(entry.fibre_g) === 6, `bad totals ${entry.calories}`);
});
await step('edit entry servings', async () => {
  const e = must(await sb.from('food_entries').update({ servings: 2 }).eq('id', entry.id).select().single());
  ok(Number(e.calories) === 240, 'recalc failed');
});
await step('editing the food does not change history', async () => {
  must(await sb.from('foods').update({ calories: 999 }).eq('id', food.id));
  const e = must(await sb.from('food_entries').select('*').eq('id', entry.id).single());
  ok(Number(e.calories) === 240, 'history changed');
});

// --- Workouts ---------------------------------------------------------------
let exCats, exercises;
await step('workout categories & dependent exercise list', async () => {
  exCats = must(await sb.from('exercise_categories').select('*').order('sort'));
  ok(['Upper Body', 'Lower Body', 'Leg Day', 'Cardio'].every((n) => exCats.some((c) => c.name === n)), 'categories missing');
  exercises = must(await sb.from('exercises').select('*').eq('is_active', true));
});
const cardio = exCats?.find((c) => c.name === 'Cardio');
const upper = exCats?.find((c) => c.name === 'Upper Body');
const run = exercises?.find((e) => e.category_id === cardio?.id);
let log;
await step('log workout with steps during', async () => {
  log = must(await sb.from('workout_logs').insert({ log_date: date, category_id: cardio.id, exercise_id: run.id, duration_min: 30, calories_burned: 300, steps_during: 3000, notes: 'smoke' }).select().single());
  ok(log.exercise_name === run.name && log.category_name === 'Cardio', 'snapshot missing');
});
await step('exercise/category mismatch is rejected', async () => {
  const r = await sb.from('workout_logs').insert({ log_date: date, category_id: upper.id, exercise_id: run.id, duration_min: 10, calories_burned: 50 });
  ok(r.error && /does not belong/.test(r.error.message), 'mismatch accepted');
});
if (isAdmin) {
  await step('admin: add, deactivate, and remove exercise – history preserved', async () => {
    const ex = must(await sb.from('exercises').insert({ category_id: upper.id, name: `Smoke Press ${Date.now()}`, kcal_per_min: 5 }).select().single());
    created.exercises.push(ex.id);
    const l = must(await sb.from('workout_logs').insert({ log_date: date, category_id: upper.id, exercise_id: ex.id, duration_min: 10, calories_burned: 50 }).select().single());
    must(await sb.from('exercises').update({ is_active: false }).eq('id', ex.id));
    const blocked = await sb.from('workout_logs').insert({ log_date: date, category_id: upper.id, exercise_id: ex.id, duration_min: 10, calories_burned: 50 });
    ok(blocked.error, 'inactive exercise accepted for new log');
    must(await sb.from('workout_logs').update({ notes: 'still editable' }).eq('id', l.id));
    must(await sb.from('exercises').delete().eq('id', ex.id));
    created.exercises.pop();
    const kept = must(await sb.from('workout_logs').select('*').eq('id', l.id).single());
    ok(kept.exercise_id === null && kept.exercise_name.startsWith('Smoke Press'), 'history lost');
  });
} else {
  await step('non-admin cannot add exercises', async () => {
    const r = await sb.from('exercises').insert({ category_id: upper.id, name: 'Nope' });
    ok(r.error, 'non-admin insert accepted');
  });
}

// --- Steps & sleep -----------------------------------------------------------
await step('steps upsert (one row per day)', async () => {
  must(await sb.from('step_entries').upsert({ user_id: user.id, entry_date: date, steps: 8000 }, { onConflict: 'user_id,entry_date' }));
  must(await sb.from('step_entries').upsert({ user_id: user.id, entry_date: date, steps: 10000 }, { onConflict: 'user_id,entry_date' }));
  const rows = must(await sb.from('step_entries').select('*').eq('entry_date', date));
  ok(rows.length === 1 && rows[0].steps === 10000, 'upsert failed');
});
await step('sleep & energy check-in', async () => {
  must(await sb.from('sleep_checkins').upsert({ user_id: user.id, entry_date: date, sleep_hours: 7.5, sleep_quality: 4, energy_level: 3 }, { onConflict: 'user_id,entry_date' }));
  const bad = await sb.from('sleep_checkins').upsert({ user_id: user.id, entry_date: '2000-01-16', sleep_hours: 30, sleep_quality: 4, energy_level: 3 });
  ok(bad.error, 'invalid sleep accepted');
});

// --- Reports -----------------------------------------------------------------
await step('daily_summary aggregates actual logs', async () => {
  const [d] = must(await sb.rpc('daily_summary', { p_start: date, p_end: date }));
  ok(Number(d.calories) === 240 && d.steps === 10000 && d.steps_during_exercise >= 3000 && Number(d.sleep_hours) === 7.5, JSON.stringify(d));
});

// --- Storage -------------------------------------------------------------------
await step('storage: upload to own folder, blocked elsewhere', async () => {
  const blob = new Blob(['x'], { type: 'application/octet-stream' });
  must(await sb.storage.from('imports').upload(`${user.id}/smoke-${Date.now()}.xlsx`, blob));
  const other = await sb.storage.from('imports').upload(`00000000-0000-0000-0000-000000000000/x.xlsx`, blob);
  ok(other.error, 'wrote to another user folder');
  const files = must(await sb.storage.from('imports').list(user.id));
  await sb.storage.from('imports').remove(files.filter((f) => f.name.startsWith('smoke-')).map((f) => `${user.id}/${f.name}`));
});

// --- Cleanup -------------------------------------------------------------------
await step('cleanup test data', async () => {
  must(await sb.from('food_entries').delete().gte('entry_date', '2000-01-01').lte('entry_date', '2000-12-31'));
  must(await sb.from('workout_logs').delete().gte('log_date', '2000-01-01').lte('log_date', '2000-12-31'));
  must(await sb.from('step_entries').delete().gte('entry_date', '2000-01-01').lte('entry_date', '2000-12-31'));
  must(await sb.from('sleep_checkins').delete().gte('entry_date', '2000-01-01').lte('entry_date', '2000-12-31'));
  for (const id of created.foods) must(await sb.from('foods').delete().eq('id', id));
  for (const id of created.exercises) must(await sb.from('exercises').delete().eq('id', id));
  must(await sb.from('goals').update({ steps: 8000 }).eq('user_id', user.id));
});

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
