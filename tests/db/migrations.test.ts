/**
 * Database tests: run every migration on an in-process Postgres (PGlite) with
 * minimal stand-ins for Supabase's `auth` and `storage` schemas, then exercise
 * the triggers, RLS policies and the daily_summary function as real users.
 */
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const MIGRATIONS = join(__dirname, '..', '..', 'supabase', 'migrations');

const SUPABASE_STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to authenticated, anon;
  grant execute on function auth.uid() to authenticated, anon;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
`;

const ADMIN = '11111111-1111-1111-1111-111111111111';
const ALICE = '22222222-2222-2222-2222-222222222222';
const BOB = '33333333-3333-3333-3333-333333333333';

let db: PGlite;

async function as<T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = []) {
  await db.exec(user ? `set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`
                     : `reset role; select set_config('request.jwt.claim.sub', '', false);`);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

async function expectError(p: Promise<unknown>, match: RegExp) {
  await expect(p).rejects.toThrow(match);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUBS);
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'));
  }
  // Sign-ups (the auth trigger creates profiles + goals)
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'admin@x.in', '{"full_name":"Admin"}')`, [ADMIN]);
  await db.query(`insert into auth.users (id, email) values ($1, 'alice@x.in')`, [ALICE]);
  await db.query(`insert into auth.users (id, email) values ($1, 'bob@x.in')`, [BOB]);
});

describe('profiles & roles', () => {
  it('first user becomes admin, later users are regular users with default goals', async () => {
    const rows = await db.query<{ id: string; role: string; full_name: string | null }>(`select id, role, full_name from public.profiles order by id`);
    expect(rows.rows.map((r) => r.role)).toEqual(['admin', 'user', 'user']);
    expect(rows.rows[0].full_name).toBe('Admin');
    const goals = await db.query(`select * from public.goals`);
    expect(goals.rows).toHaveLength(3);
  });

  it('users only see their own profile; admin sees all', async () => {
    expect(await as(ALICE, `select id from public.profiles`)).toEqual([{ id: ALICE }]);
    expect(await as(ADMIN, `select id from public.profiles`)).toHaveLength(3);
  });

  it('a user cannot promote themselves', async () => {
    await expectError(as(ALICE, `update public.profiles set role = 'admin' where id = $1`, [ALICE]), /Only admins/);
  });

  it('the last admin cannot be demoted', async () => {
    await expectError(as(ADMIN, `update public.profiles set role = 'user' where id = $1`, [ADMIN]), /At least one admin/);
  });
});

describe('foods', () => {
  it('seed foods are shared and flagged', async () => {
    const rows = await as<{ n: number }>(ALICE, `select count(*)::int n from public.foods where is_seed and owner_id is null`);
    expect(rows[0].n).toBeGreaterThan(20);
  });

  it('users can create private custom foods but not shared ones', async () => {
    await as(ALICE, `insert into public.foods (owner_id, name, category_id, serving_size, serving_unit, calories, protein_g, carbs_g, fat_g, fibre_g)
                     values ($1, 'Alice Laddoo', 12, 1, 'piece', 180, 3, 20, 9, 1)`, [ALICE]);
    expect(await as(BOB, `select id from public.foods where name = 'Alice Laddoo'`)).toHaveLength(0);
    await expectError(
      as(ALICE, `insert into public.foods (owner_id, name, category_id, serving_size, serving_unit, calories) values (null, 'Hack', 1, 1, 'g', 1)`),
      /row-level security/,
    );
  });

  it('rejects duplicate names within the same scope (case-insensitive) and bad units', async () => {
    await expectError(
      as(ALICE, `insert into public.foods (owner_id, name, category_id, serving_size, serving_unit, calories) values ($1, '  alice laddoo ', 12, 1, 'piece', 1)`, [ALICE]),
      /duplicate key/,
    );
    await expectError(
      as(ALICE, `insert into public.foods (owner_id, name, category_id, serving_size, serving_unit, calories) values ($1, 'X', 1, 1, 'kg', 1)`, [ALICE]),
      /serving_unit/,
    );
  });

  it('admin manages the shared library', async () => {
    await as(ADMIN, `insert into public.foods (owner_id, name, category_id, serving_size, serving_unit, calories) values (null, 'Admin Food', 1, 100, 'g', 300)`);
    expect(await as(BOB, `select id from public.foods where name = 'Admin Food'`)).toHaveLength(1);
    await expectError(as(BOB, `update public.foods set calories = 1 where name = 'Admin Food' returning id`).then((r) => {
      if (r.length === 0) throw new Error('no rows updated (RLS)');
    }), /RLS/);
  });
});

describe('food diary', () => {
  let roti: string;
  beforeAll(async () => {
    roti = (await db.query<{ id: string }>(`select id from public.foods where name like 'Chapati%'`)).rows[0].id;
  });

  it('computes totals from serving-size-based values and snapshots the food', async () => {
    const [row] = await as<Record<string, string>>(ALICE,
      `insert into public.food_entries (entry_date, meal, food_id, servings) values ('2026-12-01', 'lunch', $1, 2.5) returning *`, [roti]);
    expect(row.food_name).toContain('Chapati');
    expect(Number(row.calories)).toBeCloseTo(104 * 2.5);
    expect(Number(row.protein_g)).toBeCloseTo(3.1 * 2.5);
    expect(Number(row.fibre_g)).toBeCloseTo(2.7 * 2.5);
  });

  it('ignores client-supplied nutrition values (snapshot is authoritative)', async () => {
    const [row] = await as<Record<string, string>>(ALICE,
      `insert into public.food_entries (entry_date, meal, food_id, servings, kcal_per_serving, food_name, serving_size, serving_unit, protein_per_serving, carbs_per_serving, fat_per_serving, fibre_per_serving)
       values ('2026-12-01', 'dinner', $1, 1, 1, 'fake', 1, 'g', 0, 0, 0, 0) returning *`, [roti]);
    expect(Number(row.calories)).toBe(104);
    const [upd] = await as<Record<string, string>>(ALICE, `update public.food_entries set kcal_per_serving = 1, servings = 2 where id = $1 returning *`, [row.id]);
    expect(Number(upd.calories)).toBe(208);
  });

  it('history survives deletion of the custom food', async () => {
    const [food] = await as<{ id: string }>(BOB,
      `insert into public.foods (owner_id, name, category_id, serving_size, serving_unit, calories, protein_g) values ($1, 'Bob Shake', 11, 1, 'glass', 300, 20) returning id`, [BOB]);
    await as(BOB, `insert into public.food_entries (entry_date, meal, food_id, servings) values ('2026-12-01', 'snacks', $1, 1)`, [food.id]);
    await as(BOB, `delete from public.foods where id = $1`, [food.id]);
    const rows = await as<Record<string, string>>(BOB, `select * from public.food_entries where food_name = 'Bob Shake'`);
    expect(rows).toHaveLength(1);
    expect(rows[0].food_id).toBeNull();
    expect(Number(rows[0].calories)).toBe(300);
  });

  it('users cannot read or log against other users\' data or private foods', async () => {
    expect(await as(BOB, `select * from public.food_entries where user_id = $1`, [ALICE])).toHaveLength(0);
    const alicesFood = (await db.query<{ id: string }>(`select id from public.foods where name = 'Alice Laddoo'`)).rows[0].id;
    await expectError(as(BOB, `insert into public.food_entries (entry_date, meal, food_id, servings) values ('2026-12-01','lunch',$1,1)`, [alicesFood]), /Food not found/);
    await expectError(as(BOB, `insert into public.food_entries (user_id, entry_date, meal, food_id, servings) values ($1, '2026-12-01','lunch',$2,1)`, [ALICE, alicesFood]), /row-level security|Food not found/);
  });
});

describe('workout master & logs', () => {
  let cardio: number, upper: number, running: string, pushups: string;
  beforeAll(async () => {
    const cats = (await db.query<{ id: number; name: string }>(`select id, name from public.exercise_categories`)).rows;
    expect(cats.map((c) => c.name).sort()).toEqual(['Cardio', 'Leg Day', 'Lower Body', 'Upper Body']);
    cardio = cats.find((c) => c.name === 'Cardio')!.id;
    upper = cats.find((c) => c.name === 'Upper Body')!.id;
    running = (await db.query<{ id: string }>(`select id from public.exercises where name = 'Running'`)).rows[0].id;
    pushups = (await db.query<{ id: string }>(`select id from public.exercises where name = 'Push-ups'`)).rows[0].id;
  });

  it('only admins can manage exercises', async () => {
    await expectError(as(ALICE, `insert into public.exercises (category_id, name) values ($1, 'Burpees')`, [cardio]), /row-level security/);
    await as(ADMIN, `insert into public.exercises (category_id, name, kcal_per_min) values ($1, 'Burpees', 10)`, [cardio]);
  });

  it('rejects an exercise that does not belong to the selected category', async () => {
    await expectError(
      as(ALICE, `insert into public.workout_logs (log_date, category_id, exercise_id, duration_min, calories_burned) values ('2026-12-01', $1, $2, 30, 200)`, [upper, running]),
      /does not belong/,
    );
  });

  it('keeps history intact when an exercise is deactivated, and blocks new logs for it', async () => {
    const [log] = await as<Record<string, string>>(ALICE,
      `insert into public.workout_logs (log_date, category_id, exercise_id, duration_min, calories_burned, steps_during) values ('2026-12-01', $1, $2, 30, 330, 4000) returning *`, [cardio, running]);
    expect(log.exercise_name).toBe('Running');
    expect(log.category_name).toBe('Cardio');
    await as(ADMIN, `update public.exercises set is_active = false where id = $1`, [running]);
    // existing log is still editable (duration/notes)
    const [upd] = await as<Record<string, string>>(ALICE, `update public.workout_logs set notes = 'felt good', duration_min = 35 where id = $1 returning *`, [log.id]);
    expect(upd.exercise_name).toBe('Running');
    await expectError(
      as(ALICE, `insert into public.workout_logs (log_date, category_id, exercise_id, duration_min, calories_burned) values ('2026-12-02', $1, $2, 30, 300)`, [cardio, running]),
      /inactive/,
    );
    await as(ADMIN, `update public.exercises set is_active = true where id = $1`, [running]);
  });

  it('keeps history when an exercise is removed', async () => {
    await as(ALICE, `insert into public.workout_logs (log_date, category_id, exercise_id, duration_min, calories_burned) values ('2026-12-01', $1, $2, 20, 140)`, [upper, pushups]);
    await as(ADMIN, `delete from public.exercises where id = $1`, [pushups]);
    const rows = await as<Record<string, string>>(ALICE, `select * from public.workout_logs where exercise_name = 'Push-ups'`);
    expect(rows).toHaveLength(1);
    expect(rows[0].exercise_id).toBeNull();
    expect(rows[0].category_name).toBe('Upper Body');
  });
});

describe('steps, sleep and daily summary', () => {
  it('upserts one step row per day', async () => {
    await as(ALICE, `insert into public.step_entries (entry_date, steps) values ('2026-12-01', 9000)
                     on conflict (user_id, entry_date) do update set steps = excluded.steps`);
    await as(ALICE, `insert into public.step_entries (entry_date, steps) values ('2026-12-01', 10500)
                     on conflict (user_id, entry_date) do update set steps = excluded.steps`);
    const rows = await as<{ steps: number }>(ALICE, `select steps from public.step_entries`);
    expect(rows).toEqual([{ steps: 10500 }]);
  });

  it('validates sleep check-ins', async () => {
    await as(ALICE, `insert into public.sleep_checkins (entry_date, sleep_hours, sleep_quality, energy_level) values ('2026-12-01', 7.5, 4, 3)`);
    await expectError(as(ALICE, `insert into public.sleep_checkins (entry_date, sleep_hours, sleep_quality, energy_level) values ('2026-12-02', 25, 4, 3)`), /check constraint/);
  });

  it('aggregates only the caller\'s actual logs, one row per day', async () => {
    const rows = await as<Record<string, string | number | null>>(ALICE, `select * from public.daily_summary('2026-11-30', '2026-12-02')`);
    expect(rows).toHaveLength(3);
    const d1 = rows[1];
    expect(Number(d1.calories)).toBeCloseTo(104 * 2.5 + 208);
    expect(Number(d1.exercise_kcal)).toBe(330 + 140);
    expect(d1.exercise_min).toBe(35 + 20);
    expect(d1.steps).toBe(10500);
    expect(d1.steps_during_exercise).toBe(4000);
    expect(Number(d1.sleep_hours)).toBe(7.5);
    expect(Number(rows[0].calories)).toBe(0);
    const bob = await as<Record<string, string>>(BOB, `select * from public.daily_summary('2026-12-01', '2026-12-01')`);
    expect(Number(bob[0].calories)).toBe(300);
    expect(Number(bob[0].exercise_kcal)).toBe(0);
  });

  it('logs multiple water entries per day, summed in daily_summary', async () => {
    await as(ALICE, `insert into public.water_entries (entry_date, amount_ml) values ('2026-12-01', 250), ('2026-12-01', 500), ('2026-12-02', 300)`);
    const rows = await as<Record<string, number>>(ALICE, `select day, water_ml from public.daily_summary('2026-11-30', '2026-12-02')`);
    expect(rows.map((r) => r.water_ml)).toEqual([0, 750, 300]);
    const [g] = await as<{ water_ml: number }>(ALICE, `select water_ml from public.goals`);
    expect(g.water_ml).toBe(2500);
  });

  it('validates water amounts and isolates users', async () => {
    await expectError(as(ALICE, `insert into public.water_entries (entry_date, amount_ml) values ('2026-12-01', 0)`), /check constraint/);
    await expectError(as(ALICE, `insert into public.water_entries (entry_date, amount_ml) values ('2026-12-01', 6000)`), /check constraint/);
    expect(await as(BOB, `select * from public.water_entries`)).toHaveLength(0);
    await expectError(as(BOB, `insert into public.water_entries (user_id, entry_date, amount_ml) values ($1, '2026-12-01', 250)`, [ALICE]), /row-level security/);
    const bob = await as<{ water_ml: number }>(BOB, `select water_ml from public.daily_summary('2026-12-01', '2026-12-01')`);
    expect(bob[0].water_ml).toBe(0);
    await expectError(as(ALICE, `update public.goals set water_ml = 20000`), /check constraint/);
  });

  it('anonymous role has no table access', async () => {
    await db.exec(`set role anon`);
    await expect(db.query(`select * from public.foods`)).rejects.toThrow(/permission denied/);
    await db.exec(`reset role`);
  });
});

describe('storage policies', () => {
  it('users can only write under their own folder', async () => {
    await db.exec(`grant select, insert on storage.objects to authenticated; grant usage on schema storage to authenticated;`);
    await as(ALICE, `insert into storage.objects (bucket_id, name) values ('avatars', '${ALICE}/me.png')`);
    await expectError(as(ALICE, `insert into storage.objects (bucket_id, name) values ('avatars', '${BOB}/x.png')`), /row-level security/);
  });
});
