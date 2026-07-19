-- Habit tracker schema. Source of truth — run manually in the Supabase SQL
-- editor (no migration runner wired up), same convention as the sibling
-- task-app project. Keep this file in sync with any schema change made
-- directly in Supabase.

create extension if not exists pgcrypto;

-- One row per habit. Archiving is soft (archived_at set) so history and
-- historical schedule_versions/logs are preserved.
create table habits (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  color smallint not null check (color between 1 and 14),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

-- The unifying schedule model: every schedule is periods + a required count
-- per period. A habit's schedule at date D is the row with the latest
-- effective_from <= D. Editing a schedule inserts a new version effective
-- today rather than mutating the old one — history must never be rewritten.
create table schedule_versions (
  id uuid primary key default gen_random_uuid(),
  habit_id uuid not null references habits(id) on delete cascade,
  effective_from date not null,
  type text not null check (type in ('daily', 'weekly_any', 'weekly_days', 'every_n')),
  params jsonb not null default '{}'::jsonb,
  times_per_period integer not null default 1 check (times_per_period >= 1),
  created_at timestamptz not null default now(),
  unique (habit_id, effective_from)
);

create index schedule_versions_habit_lookup_idx
  on schedule_versions (habit_id, effective_from desc);

-- One row per (habit, date) that has ever been touched. count is the number
-- logged that day (period completion = capped sum across the period's
-- dates). is_skip marks the date's period as rest and freezes streaks; a
-- skip and a real count are mutually exclusive, enforced in application
-- code, not here.
create table logs (
  id uuid primary key default gen_random_uuid(),
  habit_id uuid not null references habits(id) on delete cascade,
  date date not null,
  count integer not null default 0 check (count >= 0),
  is_skip boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (habit_id, date)
);

create index logs_habit_date_idx on logs (habit_id, date);

-- Single-row settings table. id is a boolean pinned to true so a check
-- constraint (not a separate uniqueness trick) keeps it to exactly one row.
create table settings (
  id boolean primary key default true check (id),
  count_text_mode text not null default 'current' check (count_text_mode in ('hidden', 'current', 'all'))
);

insert into settings (id) values (true);

-- Single-user app: every read/write goes through Next.js server routes
-- using the service role key (which bypasses RLS), never a client-side
-- Supabase key. RLS is enabled with no policies purely as a backstop in
-- case an anon/authenticated key is ever exposed client-side by mistake.
alter table habits enable row level security;
alter table schedule_versions enable row level security;
alter table logs enable row level security;
alter table settings enable row level security;
