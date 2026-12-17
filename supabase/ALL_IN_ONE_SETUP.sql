-- DATAI2I Core Database Schema
-- Production PostgreSQL schema for Supabase

create extension if not exists "pgcrypto";

-- 1. Roles and permissions
create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key in ('sme', 'art_director', 'team_member', 'client')),
  name text not null,
  description text not null default '',
  permissions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 2. Departments
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key in ('content_creator', 'web_developer', 'marketing')),
  name text not null,
  description text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. Profiles (linked to auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  avatar_url text,
  role_key text not null references public.roles(key),
  department_key text references public.departments(key),
  is_approved boolean not null default false,
  is_active boolean not null default true,
  invited_by uuid references public.profiles(id) on delete set null,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles(role_key);
create index if not exists idx_profiles_dept on public.profiles(department_key);
create index if not exists idx_profiles_email on public.profiles(lower(email));

-- 4. Clients
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  business_name text not null,
  contact_person text not null,
  email text not null,
  phone text not null default '',
  address text not null default '',
  website text,
  logo_url text,
  brand_assets jsonb not null default '[]'::jsonb,
  reference_files jsonb not null default '[]'::jsonb,
  requirements text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_clients_active on public.clients(is_active);

-- 5. Approved users and invitations
create table if not exists public.approved_users_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  full_name text not null,
  role_key text not null references public.roles(key),
  department_key text references public.departments(key),
  client_id uuid references public.clients(id) on delete set null,
  invited_by uuid references public.profiles(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  invite_token text not null unique default encode(gen_random_bytes(24), 'hex'),
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now()
);

-- 6. Client member assignments (links team members AND client contacts to authorized clients)
create table if not exists public.client_members (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  access_role text not null default 'member' check (access_role in ('client_owner', 'member', 'lead')),
  created_at timestamptz not null default now(),
  unique (client_id, user_id)
);

create index if not exists idx_client_members_user on public.client_members(user_id);
create index if not exists idx_client_members_client on public.client_members(client_id);

-- 7. Services
create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  department_key text not null references public.departments(key) on delete cascade,
  name text not null,
  description text not null default '',
  is_enabled boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (department_key, name)
);

create index if not exists idx_services_dept on public.services(department_key, is_enabled);

-- 8. Projects
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  title text not null,
  description text not null default '',
  requirements text not null default '',
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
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
  deadline timestamptz,
  owner_id uuid references public.profiles(id) on delete set null,
  claimed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  blocking_reason text,
  last_activity_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_projects_client on public.projects(client_id);
create index if not exists idx_projects_status on public.projects(status);
create index if not exists idx_projects_owner on public.projects(owner_id);

-- 9. Project services
create table if not exists public.project_services (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete cascade,
  unique (project_id, service_id)
);

-- 10. Project members (owner + authorized collaborators)
create table if not exists public.project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  member_role text not null default 'collaborator' check (member_role in ('owner', 'collaborator')),
  added_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (project_id, user_id)
);

create index if not exists idx_project_members_user on public.project_members(user_id);

-- 11. Tasks
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  description text not null default '',
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  assigned_to uuid references public.profiles(id) on delete set null,
  due_date timestamptz,
  sort_order integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tasks_project on public.tasks(project_id);

-- 12. Assets
create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  title text not null,
  category text not null check (
    category in ('image', 'video', 'document', 'design', 'code_repo', 'preview_url', 'deployment', 'report')
  ),
  file_url text,
  storage_path text,
  external_url text,
  tool_name text,
  mime_type text,
  file_size bigint,
  uploaded_by uuid references public.profiles(id) on delete set null,
  is_client_visible boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_assets_project on public.assets(project_id);

-- 13. Prompts (internal only - never exposed to client role)
create table if not exists public.prompts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  prompt_text text not null,
  ai_tool text not null,
  model text not null default '',
  settings jsonb not null default '{}'::jsonb,
  output_summary text not null default '',
  output_url text,
  version integer not null default 1,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_prompts_project on public.prompts(project_id);

-- 14. Deliverables
create table if not exists public.deliverables (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  description text not null default '',
  current_version_id uuid,
  status text not null default 'draft' check (
    status in ('draft', 'submitted', 'revision_required', 'internally_approved', 'sent_to_client', 'client_approved')
  ),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_deliverables_project on public.deliverables(project_id);

-- 15. Deliverable versions (immutable version archive)
create table if not exists public.deliverable_versions (
  id uuid primary key default gen_random_uuid(),
  deliverable_id uuid not null references public.deliverables(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  version_number integer not null,
  file_url text,
  external_url text,
  notes text not null default '',
  submitted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (deliverable_id, version_number)
);

alter table public.deliverables
  drop constraint if exists fk_deliverables_current_version;
alter table public.deliverables
  add constraint fk_deliverables_current_version
  foreign key (current_version_id) references public.deliverable_versions(id) on delete set null;

-- 16. Comments
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  deliverable_id uuid references public.deliverables(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  is_internal boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_comments_project on public.comments(project_id);

-- 17. Reviews
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  deliverable_id uuid references public.deliverables(id) on delete set null,
  version_id uuid references public.deliverable_versions(id) on delete set null,
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  reviewer_role text not null references public.roles(key),
  decision text not null check (decision in ('approved', 'revision_required')),
  feedback text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_reviews_project on public.reviews(project_id);

-- 18. Approvals
create table if not exists public.approvals (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  deliverable_id uuid references public.deliverables(id) on delete set null,
  version_id uuid references public.deliverable_versions(id) on delete set null,
  stage text not null check (stage in ('art_director', 'sme_forward', 'client')),
  actor_id uuid not null references public.profiles(id) on delete cascade,
  decision text not null check (decision in ('approved', 'forwarded', 'revision_required')),
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_approvals_project on public.approvals(project_id);

-- 19. Reports
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  title text not null,
  platform text not null,
  metrics jsonb not null default '{}'::jsonb,
  report_url text,
  summary text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  is_client_visible boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_reports_project on public.reports(project_id);

-- 20. Notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  title text not null,
  message text not null,
  type text not null default 'info' check (type in ('info', 'success', 'warning', 'approval', 'revision')),
  is_read boolean not null default false,
  link text,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user on public.notifications(user_id, is_read, created_at desc);

-- 21. Activity logs
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,
  client_id uuid references public.clients(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null,
  action text not null,
  details text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_activity_project on public.activity_logs(project_id, created_at desc);
create index if not exists idx_activity_created on public.activity_logs(created_at desc);



-- DATAI2I Atomic Functions, Row Level Security, Storage & Realtime

-- Helper: check if current user is approved and active
create or replace function public.is_active_approved_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and is_approved = true
      and is_active = true
  );
$$;

-- Helper: get current user's role_key
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role_key from public.profiles
  where id = auth.uid()
    and is_approved = true
    and is_active = true;
$$;

-- Helper: check client access
create or replace function public.has_client_access(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.current_user_role() in ('sme', 'art_director') then true
    when public.current_user_role() in ('team_member', 'client') then exists (
      select 1 from public.client_members
      where client_id = p_client_id
        and user_id = auth.uid()
    )
    else false
  end;
$$;

-- Helper: check project access
create or replace function public.has_project_access(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project_id
      and public.has_client_access(p.client_id)
  );
$$;

-- Helper: check if user can mutate project deliverables/tasks/assets
create or replace function public.can_edit_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.current_user_role() in ('sme', 'art_director') then true
    when public.current_user_role() = 'team_member' then exists (
      select 1 from public.projects p
      where p.id = p_project_id
        and (
          p.owner_id = auth.uid()
          or exists (
            select 1 from public.project_members pm
            where pm.project_id = p_project_id and pm.user_id = auth.uid()
          )
        )
    )
    else false
  end;
$$;

-- Atomic Project Claiming RPC
-- Guarantees no two users can claim the same project simultaneously
create or replace function public.claim_project(p_project_id uuid, p_user_id uuid)
returns public.projects
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
  v_project public.projects;
begin
  select * into v_actor
  from public.profiles
  where id = p_user_id
    and is_approved = true
    and is_active = true
    and role_key in ('team_member', 'art_director', 'sme');

  if not found then
    raise exception 'Unauthorized or inactive user cannot claim project';
  end if;

  update public.projects
  set owner_id = p_user_id,
      status = 'claimed',
      claimed_at = now(),
      progress = greatest(progress, 15),
      last_activity_at = now(),
      updated_at = now()
  where id = p_project_id
    and status = 'available'
    and owner_id is null
  returning * into v_project;

  if not found then
    raise exception 'Project is already claimed or unavailable';
  end if;

  insert into public.project_members (project_id, user_id, member_role, added_by)
  values (p_project_id, p_user_id, 'owner', p_user_id)
  on conflict (project_id, user_id) do update set member_role = 'owner';

  insert into public.activity_logs (project_id, client_id, actor_id, actor_name, action, details)
  values (
    v_project.id,
    v_project.client_id,
    v_actor.id,
    v_actor.full_name,
    'claimed_project',
    format('%s claimed project "%s"', v_actor.full_name, v_project.title)
  );

  return v_project;
end;
$$;

-- Enable RLS across all tables
alter table public.roles enable row level security;
alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.approved_users_invitations enable row level security;
alter table public.services enable row level security;
alter table public.clients enable row level security;
alter table public.client_members enable row level security;
alter table public.projects enable row level security;
alter table public.project_services enable row level security;
alter table public.project_members enable row level security;
alter table public.tasks enable row level security;
alter table public.assets enable row level security;
alter table public.prompts enable row level security;
alter table public.deliverables enable row level security;
alter table public.deliverable_versions enable row level security;
alter table public.comments enable row level security;
alter table public.reviews enable row level security;
alter table public.approvals enable row level security;
alter table public.reports enable row level security;
alter table public.notifications enable row level security;
alter table public.activity_logs enable row level security;

-- Roles & Departments: readable by active approved users, writable only by SME
create policy "roles_select" on public.roles for select using (public.is_active_approved_user());
create policy "departments_select" on public.departments for select using (public.is_active_approved_user());
create policy "departments_sme_manage" on public.departments for all using (public.current_user_role() = 'sme');

-- Services: readable by active approved users, writable only by SME
create policy "services_select" on public.services for select using (public.is_active_approved_user());
create policy "services_sme_manage" on public.services for all using (public.current_user_role() = 'sme');

-- Profiles: users can view their own profile; internal roles can view team directory; SME manages all
create policy "profiles_select" on public.profiles for select using (
  id = auth.uid()
  or public.current_user_role() in ('sme', 'art_director', 'team_member')
);
create policy "profiles_sme_manage" on public.profiles for all using (public.current_user_role() = 'sme');
create policy "profiles_update_self" on public.profiles for update using (id = auth.uid())
  with check (id = auth.uid());

-- Invitations: SME only
create policy "invitations_sme_only" on public.approved_users_invitations
  for all using (public.current_user_role() = 'sme');

-- Clients: authorized users can select; Art Director & SME can insert/update
create policy "clients_select" on public.clients for select using (public.has_client_access(id));
create policy "clients_manage" on public.clients for all using (
  public.current_user_role() in ('sme', 'art_director')
);

-- Client members
create policy "client_members_select" on public.client_members for select using (
  public.current_user_role() in ('sme', 'art_director') or user_id = auth.uid()
);
create policy "client_members_manage" on public.client_members for all using (
  public.current_user_role() in ('sme', 'art_director')
);

-- Projects
create policy "projects_select" on public.projects for select using (public.has_client_access(client_id));
create policy "projects_create_manage" on public.projects for insert with check (
  public.current_user_role() in ('sme', 'art_director')
);
create policy "projects_update" on public.projects for update using (
  public.can_edit_project(id) or public.current_user_role() in ('sme', 'art_director')
);

-- Project services & members
create policy "project_services_select" on public.project_services for select using (public.has_project_access(project_id));
create policy "project_services_manage" on public.project_services for all using (
  public.current_user_role() in ('sme', 'art_director')
);
create policy "project_members_select" on public.project_members for select using (public.has_project_access(project_id));
create policy "project_members_manage" on public.project_members for all using (
  public.current_user_role() in ('sme', 'art_director')
);

-- Tasks: internal only (clients do not see granular internal tasks)
create policy "tasks_select" on public.tasks for select using (
  public.current_user_role() in ('sme', 'art_director', 'team_member') and public.has_project_access(project_id)
);
create policy "tasks_mutate" on public.tasks for all using (public.can_edit_project(project_id));

-- Assets: clients only see is_client_visible = true
create policy "assets_select" on public.assets for select using (
  public.has_project_access(project_id)
  and (
    public.current_user_role() in ('sme', 'art_director', 'team_member')
    or is_client_visible = true
  )
);
create policy "assets_mutate" on public.assets for all using (public.can_edit_project(project_id));

-- Prompts: strictly internal (never exposed to clients)
create policy "prompts_internal_select" on public.prompts for select using (
  public.current_user_role() in ('sme', 'art_director', 'team_member') and public.has_project_access(project_id)
);
create policy "prompts_mutate" on public.prompts for all using (public.can_edit_project(project_id));

-- Deliverables & versions: clients only see sent_to_client or client_approved deliverables
create policy "deliverables_select" on public.deliverables for select using (
  public.has_project_access(project_id)
  and (
    public.current_user_role() in ('sme', 'art_director', 'team_member')
    or status in ('sent_to_client', 'client_approved')
  )
);
create policy "deliverables_mutate" on public.deliverables for all using (
  public.can_edit_project(project_id) or public.current_user_role() in ('sme', 'art_director')
);

create policy "deliverable_versions_select" on public.deliverable_versions for select using (
  public.has_project_access(project_id)
  and (
    public.current_user_role() in ('sme', 'art_director', 'team_member')
    or exists (
      select 1 from public.deliverables d
      where d.id = deliverable_id and d.status in ('sent_to_client', 'client_approved')
    )
  )
);
create policy "deliverable_versions_insert" on public.deliverable_versions for insert with check (
  public.can_edit_project(project_id)
);

-- Comments: clients only see non-internal comments
create policy "comments_select" on public.comments for select using (
  public.has_project_access(project_id)
  and (
    public.current_user_role() in ('sme', 'art_director', 'team_member')
    or is_internal = false
  )
);
create policy "comments_insert" on public.comments for insert with check (
  public.has_project_access(project_id)
  and author_id = auth.uid()
  and (
    public.current_user_role() in ('sme', 'art_director', 'team_member')
    or is_internal = false
  )
);

-- Reviews: internal creative QC only
create policy "reviews_select" on public.reviews for select using (
  public.current_user_role() in ('sme', 'art_director', 'team_member') and public.has_project_access(project_id)
);
create policy "reviews_insert" on public.reviews for insert with check (
  public.current_user_role() in ('sme', 'art_director')
);

-- Approvals: client sees client/sme_forward stages; internal sees all
create policy "approvals_select" on public.approvals for select using (
  public.has_project_access(project_id)
  and (
    public.current_user_role() in ('sme', 'art_director', 'team_member')
    or stage in ('sme_forward', 'client')
  )
);
create policy "approvals_insert" on public.approvals for insert with check (
  public.has_project_access(project_id) and actor_id = auth.uid()
);

-- Reports: client sees is_client_visible = true
create policy "reports_select" on public.reports for select using (
  public.has_project_access(project_id)
  and (
    public.current_user_role() in ('sme', 'art_director', 'team_member')
    or is_client_visible = true
  )
);
create policy "reports_mutate" on public.reports for all using (public.can_edit_project(project_id));

-- Notifications: strictly owner
create policy "notifications_self" on public.notifications for all using (user_id = auth.uid());

-- Activity logs: authorized project/client visibility (internal details stay internal)
create policy "activity_logs_select" on public.activity_logs for select using (
  public.current_user_role() in ('sme', 'art_director')
  or (project_id is not null and public.has_project_access(project_id))
  or (client_id is not null and public.has_client_access(client_id))
);
create policy "activity_logs_insert" on public.activity_logs for insert with check (public.is_active_approved_user());

-- Storage Buckets & Policies
insert into storage.buckets (id, name, public)
values
  ('brand-assets', 'brand-assets', false),
  ('project-assets', 'project-assets', false),
  ('deliverables', 'deliverables', false)
on conflict (id) do nothing;

create policy "storage_authenticated_read" on storage.objects for select
using (bucket_id in ('brand-assets', 'project-assets', 'deliverables') and public.is_active_approved_user());

create policy "storage_internal_upload" on storage.objects for insert
with check (
  bucket_id in ('brand-assets', 'project-assets', 'deliverables')
  and public.current_user_role() in ('sme', 'art_director', 'team_member')
);

-- Enable Realtime on operational tables
alter publication supabase_realtime add table
  public.projects,
  public.notifications,
  public.activity_logs,
  public.comments,
  public.deliverables,
  public.approvals,
  public.tasks;



-- DATAI2I Seed Data: Roles, Departments, and Full Service Catalogue

insert into public.roles (key, name, description, permissions) values
  ('sme', 'SME Administrator', 'Central administration, user provisioning, forwarding & agency analytics', '{"manage_users": true, "manage_services": true, "forward_client": true}'::jsonb),
  ('art_director', 'Art Director', 'Client onboarding, project creation, ownership assignment & creative QC', '{"manage_clients": true, "create_projects": true, "review_deliverables": true}'::jsonb),
  ('team_member', 'Team Member', 'Project marketplace claiming, production, assets, prompts & submissions', '{"claim_projects": true, "submit_deliverables": true}'::jsonb),
  ('client', 'Client', 'Invitation-only portal for overview, approved previews, feedback & final approval', '{"approve_deliverables": true}'::jsonb)
on conflict (key) do nothing;

insert into public.departments (key, name, description) values
  ('content_creator', 'Content Creator', 'Visual design, brand identity, photography, motion, video & copywriting'),
  ('web_developer', 'Web Developer', 'Websites, web apps, dashboards, CRM, automation & deployment'),
  ('marketing', 'Marketing', 'Performance ads, social growth, SEO, lead generation & analytics')
on conflict (key) do nothing;

-- Content Creator services
insert into public.services (department_key, name, description, sort_order) values
  ('content_creator', 'Graphic design', 'Campaign visuals, print collateral, and brand graphics', 1),
  ('content_creator', 'Logo design', 'Primary logos, monograms, and responsive mark systems', 2),
  ('content_creator', 'AI image generation', 'Art-directed AI imagery and concept exploration', 3),
  ('content_creator', 'Product photography', 'Studio and lifestyle product shoots & retouching', 4),
  ('content_creator', 'Promotional videos', 'Brand launch films, reels, and commercial edits', 5),
  ('content_creator', 'AI influencer advertisements', 'AI spokesperson and synthetic UGC video ads', 6),
  ('content_creator', 'Logo animations', 'Animated stings, intros, and Lottie brand marks', 7),
  ('content_creator', 'Motion graphics', '2D/3D explainer sequences and social motion systems', 8),
  ('content_creator', 'Social media content', 'Carousels, short-form video kits, and feed templates', 9),
  ('content_creator', 'Copywriting', 'Conversion headlines, brand voice, and campaign copy', 10),
  ('content_creator', 'Brochures', 'Print and digital corporate/product brochures', 11),
  ('content_creator', 'Catalogues', 'Structured multi-page product and lookbook catalogues', 12),
  ('content_creator', 'Voiceovers', 'Commercial narration and multilingual voice production', 13),
  ('content_creator', 'Brand identity', 'Complete visual systems, typography, and brand books', 14),
-- Web Developer services
  ('web_developer', 'Website development', 'Marketing and corporate websites built for speed', 15),
  ('web_developer', 'Web applications', 'Full-stack interactive web applications', 16),
  ('web_developer', 'E-commerce', 'High-converting online storefronts and checkout flows', 17),
  ('web_developer', 'Landing pages', 'Campaign-specific conversion landing pages', 18),
  ('web_developer', 'UI/UX', 'Design systems, wireframes, and interactive prototypes', 19),
  ('web_developer', 'Custom software', 'Tailored internal tools and operational software', 20),
  ('web_developer', 'Dashboards', 'Real-time analytics and executive reporting portals', 21),
  ('web_developer', 'CRM', 'Customer pipelines, contact management, and automation', 22),
  ('web_developer', 'Business management systems', 'End-to-end ERP and agency operations suites', 23),
  ('web_developer', 'AI chatbots', 'Domain-trained support and lead-qualification assistants', 24),
  ('web_developer', 'Workflow automation', 'Cross-app webhook and operational process pipelines', 25),
  ('web_developer', 'API integration', 'Third-party REST/GraphQL and payment integrations', 26),
  ('web_developer', 'Hosting', 'Managed cloud hosting, DNS, and SSL provisioning', 27),
  ('web_developer', 'Deployment', 'CI/CD pipelines, preview environments, and production releases', 28),
  ('web_developer', 'Maintenance', 'Security updates, uptime monitoring, and retainers', 29),
-- Marketing services
  ('marketing', 'Digital marketing', 'Integrated multi-channel digital growth strategy', 30),
  ('marketing', 'Social media management', 'Editorial calendars, community care, and publishing', 31),
  ('marketing', 'Meta advertising', 'Instagram & Facebook paid acquisition funnels', 32),
  ('marketing', 'Google advertising', 'Search, Display, YouTube, and Performance Max campaigns', 33),
  ('marketing', 'WhatsApp marketing', 'Broadcast automation, retention flows, and catalog messaging', 34),
  ('marketing', 'Email marketing', 'Lifecycle sequences, newsletters, and segmentation', 35),
  ('marketing', 'Lead generation', 'B2B/B2C funnel capture and qualification programs', 36),
  ('marketing', 'SEO', 'Technical SEO, on-page optimization, and authority growth', 37),
  ('marketing', 'Google Business Profile management', 'Local map pack optimization and review velocity', 38),
  ('marketing', 'Campaign management', 'End-to-end seasonal and product launch execution', 39),
  ('marketing', 'Content strategy', 'Editorial pillars, messaging architecture, and distribution', 40),
  ('marketing', 'Competitor analysis', 'Market benchmarking, ad intelligence, and positioning', 41),
  ('marketing', 'Performance reporting', 'Attribution modeling and KPI executive reporting', 42)
on conflict (department_key, name) do nothing;


