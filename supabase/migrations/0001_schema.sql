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

