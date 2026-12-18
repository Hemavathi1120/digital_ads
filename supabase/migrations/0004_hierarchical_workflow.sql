-- DATAI2I Hierarchical Ownership, Multi-Department Access & Parallel Work Items Migration

-- 1. User Departments (team members can belong to 1+ approved departments)
create table if not exists public.user_departments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  department_key text not null references public.departments(key) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, department_key)
);

create index if not exists idx_user_departments_user on public.user_departments(user_id);
create index if not exists idx_user_departments_dept on public.user_departments(department_key);

-- Backfill existing single department_key into user_departments
insert into public.user_departments (user_id, department_key)
select id, department_key from public.profiles
where department_key is not null
on conflict (user_id, department_key) do nothing;

-- 2. Extend clients for SME Draft/Publish & Exclusive Art Director Responsibility
alter table public.clients
  add column if not exists additional_instructions text not null default '',
  add column if not exists deadline timestamptz,
  add column if not exists priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  add column if not exists publication_status text not null default 'published' check (publication_status in ('draft', 'published')),
  add column if not exists published_at timestamptz,
  add column if not exists responsible_art_director_id uuid references public.profiles(id) on delete set null,
  add column if not exists art_director_claimed_at timestamptz;

create index if not exists idx_clients_pub_status on public.clients(publication_status);
create index if not exists idx_clients_ad on public.clients(responsible_art_director_id);

-- 3. Extend projects
alter table public.projects
  add column if not exists additional_instructions text not null default '',
  add column if not exists publication_status text not null default 'published' check (publication_status in ('draft', 'published')),
  add column if not exists published_at timestamptz,
  add column if not exists work_published_at timestamptz,
  add column if not exists responsible_art_director_id uuid references public.profiles(id) on delete set null,
  add column if not exists art_director_claimed_at timestamptz;

-- 4. Project Departments (selected & configured by responsible Art Director)
create table if not exists public.project_departments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  department_key text not null references public.departments(key) on delete cascade,
  instructions text not null default '',
  expected_deliverables text not null default '',
  deadline timestamptz,
  service_ids jsonb not null default '[]'::jsonb,
  is_published boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, department_key)
);

create index if not exists idx_project_departments_project on public.project_departments(project_id);
create index if not exists idx_project_departments_dept on public.project_departments(department_key, is_published);

-- 5. Departmental Work Items (exclusive ownership per work item)
create table if not exists public.work_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  department_key text not null references public.departments(key) on delete cascade,
  title text not null,
  instructions text not null default '',
  expected_deliverables text not null default '',
  service_ids jsonb not null default '[]'::jsonb,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  deadline timestamptz,
  status text not null default 'available' check (
    status in (
      'available',
      'claimed',
      'in_progress',
      'submitted',
      'art_director_review',
      'revision_required',
      'internally_approved',
      'sent_to_client',
      'client_approved',
      'completed'
    )
  ),
  progress integer not null default 0 check (progress >= 0 and progress <= 100),
  owner_id uuid references public.profiles(id) on delete set null,
  claimed_at timestamptz,
  blocking_reason text,
  is_published boolean not null default false,
  published_at timestamptz,
  last_activity_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_work_items_project on public.work_items(project_id);
create index if not exists idx_work_items_dept on public.work_items(department_key, is_published);
create index if not exists idx_work_items_owner on public.work_items(owner_id);

-- 6. Work Collaborators
create table if not exists public.work_collaborators (
  id uuid primary key default gen_random_uuid(),
  work_item_id uuid not null references public.work_items(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  added_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (work_item_id, user_id)
);

-- 7. Link operational tables to work_item_id & department_key
alter table public.tasks add column if not exists work_item_id uuid references public.work_items(id) on delete cascade;
alter table public.assets add column if not exists work_item_id uuid references public.work_items(id) on delete set null;
alter table public.assets add column if not exists department_key text references public.departments(key);
alter table public.prompts add column if not exists work_item_id uuid references public.work_items(id) on delete set null;
alter table public.prompts add column if not exists department_key text references public.departments(key);
alter table public.deliverables add column if not exists work_item_id uuid references public.work_items(id) on delete set null;
alter table public.deliverables add column if not exists department_key text references public.departments(key);
alter table public.deliverable_versions add column if not exists work_item_id uuid references public.work_items(id) on delete set null;
alter table public.comments add column if not exists work_item_id uuid references public.work_items(id) on delete set null;
alter table public.reviews add column if not exists work_item_id uuid references public.work_items(id) on delete set null;
alter table public.approvals add column if not exists work_item_id uuid references public.work_items(id) on delete set null;
alter table public.reports add column if not exists work_item_id uuid references public.work_items(id) on delete set null;
alter table public.reports add column if not exists department_key text references public.departments(key);
alter table public.notifications add column if not exists work_item_id uuid references public.work_items(id) on delete set null;
alter table public.activity_logs add column if not exists work_item_id uuid references public.work_items(id) on delete set null;
alter table public.activity_logs add column if not exists department_key text references public.departments(key);

-- 8. Helper functions for department & work-item RLS
create or replace function public.user_has_department(p_dept text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_departments
    where user_id = auth.uid() and department_key = p_dept
  ) or exists (
    select 1 from public.profiles
    where id = auth.uid() and department_key = p_dept
  );
$$;

create or replace function public.has_client_access(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.current_user_role() = 'sme' then true
    when public.current_user_role() = 'art_director' then exists (
      select 1 from public.clients c
      where c.id = p_client_id and c.publication_status = 'published'
    )
    when public.current_user_role() = 'team_member' then exists (
      select 1 from public.work_items wi
      where wi.client_id = p_client_id
        and wi.is_published = true
        and public.user_has_department(wi.department_key)
    )
    when public.current_user_role() = 'client' then exists (
      select 1 from public.client_members cm
      where cm.client_id = p_client_id and cm.user_id = auth.uid()
    )
    else false
  end;
$$;

create or replace function public.can_edit_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.current_user_role() = 'sme' then true
    when public.current_user_role() = 'art_director' then exists (
      select 1 from public.projects p
      where p.id = p_project_id
        and (p.responsible_art_director_id = auth.uid() or p.responsible_art_director_id is null)
    )
    when public.current_user_role() = 'team_member' then (
      exists (
        select 1 from public.projects p
        where p.id = p_project_id and p.owner_id = auth.uid()
      )
      or exists (
        select 1 from public.project_members pm
        where pm.project_id = p_project_id and pm.user_id = auth.uid()
      )
      or exists (
        select 1 from public.work_items wi
        where wi.project_id = p_project_id and wi.owner_id = auth.uid()
      )
      or exists (
        select 1 from public.work_collaborators wc
        where wc.project_id = p_project_id and wc.user_id = auth.uid()
      )
    )
    else false
  end;
$$;

-- 9. Atomic Art Director Responsibility Claim RPC
create or replace function public.claim_client_responsibility(p_client_id uuid, p_user_id uuid)
returns public.clients
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
  v_client public.clients;
  v_project public.projects;
begin
  select * into v_actor
  from public.profiles
  where id = p_user_id
    and is_approved = true
    and is_active = true
    and role_key = 'art_director';

  if not found then
    raise exception 'Only an approved active Art Director can claim client responsibility';
  end if;

  update public.clients
  set responsible_art_director_id = p_user_id,
      art_director_claimed_at = now(),
      updated_at = now()
  where id = p_client_id
    and publication_status = 'published'
    and responsible_art_director_id is null
  returning * into v_client;

  if not found then
    raise exception 'Client brief is already claimed by another Art Director or not published';
  end if;

  update public.projects
  set responsible_art_director_id = p_user_id,
      art_director_claimed_at = now(),
      status = case when status = 'available' then 'claimed' else status end,
      progress = greatest(progress, 15),
      last_activity_at = now(),
      updated_at = now()
  where client_id = p_client_id
  returning * into v_project;

  insert into public.activity_logs (project_id, client_id, actor_id, actor_name, action, details)
  values (
    v_project.id,
    v_client.id,
    v_actor.id,
    v_actor.full_name,
    'claimed_client_responsibility',
    format('%s claimed exclusive Art Director responsibility for "%s"', v_actor.full_name, v_client.business_name)
  );

  return v_client;
end;
$$;

-- 10. Atomic Departmental Work Item Claim RPC
create or replace function public.claim_work_item(p_work_item_id uuid, p_user_id uuid)
returns public.work_items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
  v_item public.work_items;
  v_eligible boolean;
begin
  select * into v_actor
  from public.profiles
  where id = p_user_id
    and is_approved = true
    and is_active = true
    and role_key = 'team_member';

  if not found then
    raise exception 'Only an approved active Team Member can claim departmental work';
  end if;

  select * into v_item from public.work_items where id = p_work_item_id;
  if not found then
    raise exception 'Work item not found';
  end if;

  select (
    exists (select 1 from public.user_departments where user_id = p_user_id and department_key = v_item.department_key)
    or v_actor.department_key = v_item.department_key
  ) into v_eligible;

  if not v_eligible then
    raise exception 'You do not belong to the % department required for this work item', v_item.department_key;
  end if;

  update public.work_items
  set owner_id = p_user_id,
      status = 'claimed',
      claimed_at = now(),
      progress = greatest(progress, 15),
      last_activity_at = now(),
      updated_at = now()
  where id = p_work_item_id
    and is_published = true
    and status = 'available'
    and owner_id is null
  returning * into v_item;

  if not found then
    raise exception 'Work item is already claimed or unavailable';
  end if;

  insert into public.activity_logs (project_id, client_id, work_item_id, department_key, actor_id, actor_name, action, details)
  values (
    v_item.project_id,
    v_item.client_id,
    v_item.id,
    v_item.department_key,
    v_actor.id,
    v_actor.full_name,
    'claimed_work_item',
    format('%s claimed "%s" (%s)', v_actor.full_name, v_item.title, v_item.department_key)
  );

  return v_item;
end;
$$;

-- 11. RLS on new tables
alter table public.user_departments enable row level security;
alter table public.project_departments enable row level security;
alter table public.work_items enable row level security;
alter table public.work_collaborators enable row level security;

drop policy if exists "user_departments_select" on public.user_departments;
create policy "user_departments_select" on public.user_departments for select using (
  user_id = auth.uid() or public.current_user_role() in ('sme', 'art_director')
);
drop policy if exists "user_departments_sme" on public.user_departments;
create policy "user_departments_sme" on public.user_departments for all using (
  public.current_user_role() = 'sme'
);

drop policy if exists "project_departments_select" on public.project_departments;
create policy "project_departments_select" on public.project_departments for select using (
  public.current_user_role() in ('sme', 'art_director')
  or (
    public.current_user_role() = 'team_member'
    and is_published = true
    and public.user_has_department(department_key)
  )
);
drop policy if exists "project_departments_manage" on public.project_departments;
create policy "project_departments_manage" on public.project_departments for all using (
  public.current_user_role() = 'sme'
  or exists (
    select 1 from public.projects p
    where p.id = project_id and p.responsible_art_director_id = auth.uid()
  )
);

drop policy if exists "work_items_select" on public.work_items;
create policy "work_items_select" on public.work_items for select using (
  public.current_user_role() in ('sme', 'art_director')
  or (
    public.current_user_role() = 'team_member'
    and is_published = true
    and public.user_has_department(department_key)
  )
  or (
    public.current_user_role() = 'client'
    and public.has_client_access(client_id)
  )
);

drop policy if exists "work_items_manage" on public.work_items;
create policy "work_items_manage" on public.work_items for all using (
  public.current_user_role() = 'sme'
  or exists (
    select 1 from public.projects p
    where p.id = project_id and p.responsible_art_director_id = auth.uid()
  )
  or owner_id = auth.uid()
  or exists (
    select 1 from public.work_collaborators wc
    where wc.work_item_id = id and wc.user_id = auth.uid()
  )
);

drop policy if exists "work_collaborators_select" on public.work_collaborators;
create policy "work_collaborators_select" on public.work_collaborators for select using (
  public.current_user_role() in ('sme', 'art_director', 'team_member')
);
drop policy if exists "work_collaborators_manage" on public.work_collaborators;
create policy "work_collaborators_manage" on public.work_collaborators for all using (
  public.current_user_role() = 'sme'
  or exists (
    select 1 from public.projects p
    where p.id = project_id and p.responsible_art_director_id = auth.uid()
  )
);

-- Update Realtime publication safely
do $$
begin
  alter publication supabase_realtime add table public.clients;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.project_departments;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.work_items;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.work_collaborators;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.user_departments;
exception when duplicate_object then null;
end $$;

-- Reload PostgREST schema cache so new columns/tables are immediately available via API
notify pgrst, 'reload schema';

