-- ============================================================================
-- Second Brain — Complete Supabase PostgreSQL Schema & Row Level Security
-- Paste this entire file into Supabase Dashboard -> SQL Editor and click Run.
-- ============================================================================

create extension if not exists pgcrypto;

-- Private helper schema (not exposed via Data API)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Automatically keep updated_at in sync on row updates
create or replace function private.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ============================================================================
-- 1. PROFILES
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  avatar_url text,
  theme_preference text not null default 'dark'
    check (theme_preference in ('dark', 'light')),
  daily_focus jsonb not null default '{}'::jsonb,
  is_sample_seeded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_user_id_idx on public.profiles (user_id);

-- ============================================================================
-- 2. AREAS
-- ============================================================================
create table if not exists public.areas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  color text not null default '#f97316',
  icon text not null default 'layers',
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists areas_user_id_idx on public.areas (user_id);

-- ============================================================================
-- 3. PROJECTS
-- ============================================================================
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  area_id uuid references public.areas(id) on delete set null,
  title text not null,
  description text not null default '',
  status text not null default 'inbox'
    check (status in ('inbox', 'planned', 'in_progress', 'done')),
  start_date date,
  end_date date,
  is_archived boolean not null default false,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists projects_user_id_idx on public.projects (user_id);
create index if not exists projects_area_id_idx on public.projects (area_id);

-- ============================================================================
-- 4. GOALS
-- ============================================================================
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  area_id uuid references public.areas(id) on delete set null,
  title text not null,
  description text not null default '',
  due_date date,
  status text not null default 'active'
    check (status in ('active', 'completed', 'archived')),
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists goals_user_id_idx on public.goals (user_id);
create index if not exists goals_area_id_idx on public.goals (area_id);
create index if not exists goals_user_status_idx on public.goals (user_id, status);

-- ============================================================================
-- 5. SUB-GOALS (belongs to exactly one Goal)
-- ============================================================================
create table if not exists public.sub_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  goal_id uuid not null references public.goals(id) on delete cascade,
  title text not null,
  description text not null default '',
  due_date date,
  status text not null default 'active'
    check (status in ('active', 'completed')),
  sort_order integer not null default 0,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists sub_goals_user_id_idx on public.sub_goals (user_id);
create index if not exists sub_goals_goal_id_idx on public.sub_goals (goal_id);

-- ============================================================================
-- 6. TASKS (linked to Sub-goal, Project, Area, or standalone)
-- ============================================================================
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sub_goal_id uuid references public.sub_goals(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  area_id uuid references public.areas(id) on delete set null,
  title text not null,
  description text not null default '',
  status text not null default 'inbox'
    check (status in ('inbox', 'planned', 'in_progress', 'done')),
  priority text not null default 'medium'
    check (priority in ('low', 'medium', 'high')),
  due_date date,
  due_time time,
  completed_at timestamptz,
  sort_order integer not null default 0,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tasks_user_id_idx on public.tasks (user_id);
create index if not exists tasks_sub_goal_id_idx on public.tasks (sub_goal_id);
create index if not exists tasks_project_id_idx on public.tasks (project_id);
create index if not exists tasks_area_id_idx on public.tasks (area_id);
create index if not exists tasks_user_due_idx on public.tasks (user_id, due_date, status);

-- ============================================================================
-- 7. TASK CHECKLIST ITEMS (subtasks inside a task)
-- ============================================================================
create table if not exists public.task_checklist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  title text not null,
  is_completed boolean not null default false,
  sort_order integer not null default 0,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists task_checklist_items_user_id_idx on public.task_checklist_items (user_id);
create index if not exists task_checklist_items_task_id_idx on public.task_checklist_items (task_id);

-- ============================================================================
-- 8. HABITS
-- ============================================================================
create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  area_id uuid references public.areas(id) on delete set null,
  title text not null,
  description text not null default '',
  reminder_time time,
  is_archived boolean not null default false,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists habits_user_id_idx on public.habits (user_id);
create index if not exists habits_area_id_idx on public.habits (area_id);

-- ============================================================================
-- 9. HABIT LOGS
-- ============================================================================
create table if not exists public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  habit_id uuid not null references public.habits(id) on delete cascade,
  log_date date not null,
  completed boolean not null default true,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (habit_id, log_date)
);

create index if not exists habit_logs_user_id_idx on public.habit_logs (user_id);
create index if not exists habit_logs_habit_id_idx on public.habit_logs (habit_id);
create index if not exists habit_logs_user_date_idx on public.habit_logs (user_id, log_date);

-- ============================================================================
-- 10. NOTES (Text + Drawable Whiteboard Canvas)
-- ============================================================================
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  area_id uuid references public.areas(id) on delete set null,
  goal_id uuid references public.goals(id) on delete set null,
  sub_goal_id uuid references public.sub_goals(id) on delete set null,
  task_id uuid references public.tasks(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  title text not null,
  content text not null default '',
  drawing_data jsonb,
  drawing_thumbnail text,
  note_type text not null default 'text'
    check (note_type in ('text', 'drawing', 'mixed')),
  tags text[] not null default '{}',
  is_favorite boolean not null default false,
  is_archived boolean not null default false,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists notes_user_id_idx on public.notes (user_id);
create index if not exists notes_area_id_idx on public.notes (area_id);
create index if not exists notes_goal_id_idx on public.notes (goal_id);
create index if not exists notes_sub_goal_id_idx on public.notes (sub_goal_id);
create index if not exists notes_task_id_idx on public.notes (task_id);
create index if not exists notes_project_id_idx on public.notes (project_id);

-- ============================================================================
-- 11. JOB APPLICATIONS
-- ============================================================================
create table if not exists public.job_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  company text not null,
  role text not null,
  location text not null default '',
  applied_date date not null default current_date,
  status text not null default 'applied'
    check (status in ('applied', 'interview', 'offer', 'rejected')),
  job_url text not null default '',
  notes text not null default '',
  follow_up_date date,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists job_applications_user_id_idx on public.job_applications (user_id);
create index if not exists job_applications_user_status_idx on public.job_applications (user_id, status);

-- ============================================================================
-- 12. REMINDERS
-- ============================================================================
create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  note text not null default '',
  remind_at timestamptz not null,
  repeat_rule text not null default 'none'
    check (repeat_rule in ('none', 'daily', 'weekly', 'monthly')),
  status text not null default 'pending'
    check (status in ('pending', 'done', 'snoozed')),
  snoozed_until timestamptz,
  entity_type text not null default 'standalone'
    check (entity_type in ('task', 'sub_goal', 'goal', 'habit', 'job_application', 'standalone')),
  entity_id uuid,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists reminders_user_id_idx on public.reminders (user_id);
create index if not exists reminders_user_status_idx on public.reminders (user_id, status, remind_at);

-- ============================================================================
-- 13. WEEKLY REVIEWS
-- ============================================================================
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  week_start date not null,
  checklist jsonb not null default '{}'::jsonb,
  top_outcomes text[] not null default '{}',
  notes text not null default '',
  applications_count integer not null default 0,
  replies_count integer not null default 0,
  interviews_count integer not null default 0,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists reviews_user_id_idx on public.reviews (user_id);
create index if not exists reviews_user_week_idx on public.reviews (user_id, week_start desc);

-- ============================================================================
-- PROGRESS VIEWS (security_invoker = true respects caller's RLS policies)
-- ============================================================================
create or replace view public.sub_goal_progress
with (security_invoker = true) as
select
  sg.id as sub_goal_id,
  sg.goal_id,
  sg.user_id,
  count(t.id)::integer as total_tasks,
  count(t.id) filter (where t.status = 'done')::integer as completed_tasks,
  case
    when count(t.id) = 0 then 0
    else round((count(t.id) filter (where t.status = 'done')::numeric / count(t.id)::numeric) * 100)::integer
  end as progress_pct
from public.sub_goals sg
left join public.tasks t on t.sub_goal_id = sg.id
group by sg.id, sg.goal_id, sg.user_id;

create or replace view public.goal_progress
with (security_invoker = true) as
select
  g.id as goal_id,
  g.user_id,
  count(distinct sg.id)::integer as sub_goal_count,
  count(t.id)::integer as total_tasks,
  count(t.id) filter (where t.status = 'done')::integer as completed_tasks,
  case
    when count(t.id) = 0 then 0
    else round((count(t.id) filter (where t.status = 'done')::numeric / count(t.id)::numeric) * 100)::integer
  end as progress_pct
from public.goals g
left join public.sub_goals sg on sg.goal_id = g.id
left join public.tasks t on t.sub_goal_id = sg.id
group by g.id, g.user_id;

-- ============================================================================
-- UPDATED_AT TRIGGERS FOR ALL TABLES
-- ============================================================================
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles',
    'areas',
    'projects',
    'goals',
    'sub_goals',
    'tasks',
    'task_checklist_items',
    'habits',
    'habit_logs',
    'notes',
    'job_applications',
    'reminders',
    'reviews'
  ] loop
    execute format('drop trigger if exists set_updated_at on public.%I;', tbl);
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function private.set_updated_at();',
      tbl
    );
  end loop;
end $$;

-- ============================================================================
-- AUTO-CREATE PROFILE ON NEW AUTH USER SIGNUP
-- ============================================================================
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (user_id) do update
    set email = excluded.email;
  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ============================================================================
-- GRANTS & ROW LEVEL SECURITY (RLS) ON EVERY TABLE
-- ============================================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on public.sub_goal_progress, public.goal_progress to authenticated;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles',
    'areas',
    'projects',
    'goals',
    'sub_goals',
    'tasks',
    'task_checklist_items',
    'habits',
    'habit_logs',
    'notes',
    'job_applications',
    'reminders',
    'reviews'
  ] loop
    execute format('alter table public.%I enable row level security;', tbl);
    execute format('alter table public.%I force row level security;', tbl);

    execute format('drop policy if exists "%1$s_select_own" on public.%1$I;', tbl);
    execute format('drop policy if exists "%1$s_insert_own" on public.%1$I;', tbl);
    execute format('drop policy if exists "%1$s_update_own" on public.%1$I;', tbl);
    execute format('drop policy if exists "%1$s_delete_own" on public.%1$I;', tbl);

    execute format(
      'create policy "%1$s_select_own" on public.%1$I for select to authenticated using ((select auth.uid()) = user_id);',
      tbl
    );
    execute format(
      'create policy "%1$s_insert_own" on public.%1$I for insert to authenticated with check ((select auth.uid()) = user_id);',
      tbl
    );
    execute format(
      'create policy "%1$s_update_own" on public.%1$I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);',
      tbl
    );
    execute format(
      'create policy "%1$s_delete_own" on public.%1$I for delete to authenticated using ((select auth.uid()) = user_id);',
      tbl
    );
  end loop;
end $$;
