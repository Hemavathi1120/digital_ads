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
drop policy if exists "roles_select" on public.roles;
create policy "roles_select" on public.roles for select using (public.is_active_approved_user());
drop policy if exists "departments_select" on public.departments;
create policy "departments_select" on public.departments for select using (public.is_active_approved_user());
drop policy if exists "departments_sme_manage" on public.departments;
create policy "departments_sme_manage" on public.departments for all using (public.current_user_role() = 'sme');

-- Services: readable by active approved users, writable only by SME
drop policy if exists "services_select" on public.services;
create policy "services_select" on public.services for select using (public.is_active_approved_user());
drop policy if exists "services_sme_manage" on public.services;
create policy "services_sme_manage" on public.services for all using (public.current_user_role() = 'sme');

-- Profiles: users can view their own profile; internal roles can view team directory; SME manages all
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles for select using (
  id = auth.uid()
  or public.current_user_role() in ('sme', 'art_director', 'team_member')
);
drop policy if exists "profiles_sme_manage" on public.profiles;
create policy "profiles_sme_manage" on public.profiles for all using (public.current_user_role() = 'sme');
drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles for update using (id = auth.uid())
  with check (id = auth.uid());

-- Invitations: SME only
drop policy if exists "invitations_sme_only" on public.approved_users_invitations;
create policy "invitations_sme_only" on public.approved_users_invitations
  for all using (public.current_user_role() = 'sme');

-- Clients: authorized users can select; Art Director & SME can insert/update
drop policy if exists "clients_select" on public.clients;
create policy "clients_select" on public.clients for select using (public.has_client_access(id));
drop policy if exists "clients_manage" on public.clients;
create policy "clients_manage" on public.clients for all using (
  public.current_user_role() in ('sme', 'art_director')
);

-- Client members
drop policy if exists "client_members_select" on public.client_members;
create policy "client_members_select" on public.client_members for select using (
  public.current_user_role() in ('sme', 'art_director') or user_id = auth.uid()
);
drop policy if exists "client_members_manage" on public.client_members;
create policy "client_members_manage" on public.client_members for all using (
  public.current_user_role() in ('sme', 'art_director')
);

-- Projects
drop policy if exists "projects_select" on public.projects;
create policy "projects_select" on public.projects for select using (public.has_client_access(client_id));
drop policy if exists "projects_create_manage" on public.projects;
create policy "projects_create_manage" on public.projects for insert with check (
  public.current_user_role() in ('sme', 'art_director')
);
drop policy if exists "projects_update" on public.projects;
create policy "projects_update" on public.projects for update using (
  public.can_edit_project(id) or public.current_user_role() in ('sme', 'art_director')
);

-- Project services & members
drop policy if exists "project_services_select" on public.project_services;
create policy "project_services_select" on public.project_services for select using (public.has_project_access(project_id));
drop policy if exists "project_services_manage" on public.project_services;
create policy "project_services_manage" on public.project_services for all using (
  public.current_user_role() in ('sme', 'art_director')
);
drop policy if exists "project_members_select" on public.project_members;
create policy "project_members_select" on public.project_members for select using (public.has_project_access(project_id));
drop policy if exists "project_members_manage" on public.project_members;
create policy "project_members_manage" on public.project_members for all using (
  public.current_user_role() in ('sme', 'art_director')
);

-- Tasks: internal only (clients do not see granular internal tasks)
drop policy if exists "tasks_select" on public.tasks;
create policy "tasks_select" on public.tasks for select using (
  public.current_user_role() in ('sme', 'art_director', 'team_member') and public.has_project_access(project_id)
);
drop policy if exists "tasks_mutate" on public.tasks;
create policy "tasks_mutate" on public.tasks for all using (public.can_edit_project(project_id));

-- Assets: clients only see is_client_visible = true
drop policy if exists "assets_select" on public.assets;
create policy "assets_select" on public.assets for select using (
  public.has_project_access(project_id)
  and (
    public.current_user_role() in ('sme', 'art_director', 'team_member')
    or is_client_visible = true
  )
);
drop policy if exists "assets_mutate" on public.assets;
create policy "assets_mutate" on public.assets for all using (public.can_edit_project(project_id));

-- Prompts: strictly internal (never exposed to clients)
drop policy if exists "prompts_internal_select" on public.prompts;
create policy "prompts_internal_select" on public.prompts for select using (
  public.current_user_role() in ('sme', 'art_director', 'team_member') and public.has_project_access(project_id)
);
drop policy if exists "prompts_mutate" on public.prompts;
create policy "prompts_mutate" on public.prompts for all using (public.can_edit_project(project_id));

-- Deliverables & versions: clients only see sent_to_client or client_approved deliverables
drop policy if exists "deliverables_select" on public.deliverables;
create policy "deliverables_select" on public.deliverables for select using (
  public.has_project_access(project_id)
  and (
    public.current_user_role() in ('sme', 'art_director', 'team_member')
    or status in ('sent_to_client', 'client_approved')
  )
);
drop policy if exists "deliverables_mutate" on public.deliverables;
create policy "deliverables_mutate" on public.deliverables for all using (
  public.can_edit_project(project_id) or public.current_user_role() in ('sme', 'art_director')
);

drop policy if exists "deliverable_versions_select" on public.deliverable_versions;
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
drop policy if exists "deliverable_versions_insert" on public.deliverable_versions;
create policy "deliverable_versions_insert" on public.deliverable_versions for insert with check (
  public.can_edit_project(project_id)
);

-- Comments: clients only see non-internal comments
drop policy if exists "comments_select" on public.comments;
create policy "comments_select" on public.comments for select using (
  public.has_project_access(project_id)
  and (
    public.current_user_role() in ('sme', 'art_director', 'team_member')
    or is_internal = false
  )
);
drop policy if exists "comments_insert" on public.comments;
create policy "comments_insert" on public.comments for insert with check (
  public.has_project_access(project_id)
  and author_id = auth.uid()
  and (
    public.current_user_role() in ('sme', 'art_director', 'team_member')
    or is_internal = false
  )
);

-- Reviews: internal creative QC only
drop policy if exists "reviews_select" on public.reviews;
create policy "reviews_select" on public.reviews for select using (
  public.current_user_role() in ('sme', 'art_director', 'team_member') and public.has_project_access(project_id)
);
drop policy if exists "reviews_insert" on public.reviews;
create policy "reviews_insert" on public.reviews for insert with check (
  public.current_user_role() in ('sme', 'art_director')
);

-- Approvals: client sees client/sme_forward stages; internal sees all
drop policy if exists "approvals_select" on public.approvals;
create policy "approvals_select" on public.approvals for select using (
  public.has_project_access(project_id)
  and (
    public.current_user_role() in ('sme', 'art_director', 'team_member')
    or stage in ('sme_forward', 'client')
  )
);
drop policy if exists "approvals_insert" on public.approvals;
create policy "approvals_insert" on public.approvals for insert with check (
  public.has_project_access(project_id) and actor_id = auth.uid()
);

-- Reports: client sees is_client_visible = true
drop policy if exists "reports_select" on public.reports;
create policy "reports_select" on public.reports for select using (
  public.has_project_access(project_id)
  and (
    public.current_user_role() in ('sme', 'art_director', 'team_member')
    or is_client_visible = true
  )
);
drop policy if exists "reports_mutate" on public.reports;
create policy "reports_mutate" on public.reports for all using (public.can_edit_project(project_id));

-- Notifications: strictly owner
drop policy if exists "notifications_self" on public.notifications;
create policy "notifications_self" on public.notifications for all using (user_id = auth.uid());

-- Activity logs: authorized project/client visibility (internal details stay internal)
drop policy if exists "activity_logs_select" on public.activity_logs;
create policy "activity_logs_select" on public.activity_logs for select using (
  public.current_user_role() in ('sme', 'art_director')
  or (project_id is not null and public.has_project_access(project_id))
  or (client_id is not null and public.has_client_access(client_id))
);
drop policy if exists "activity_logs_insert" on public.activity_logs;
create policy "activity_logs_insert" on public.activity_logs for insert with check (public.is_active_approved_user());

-- Storage Buckets & Policies
insert into storage.buckets (id, name, public)
values
  ('brand-assets', 'brand-assets', false),
  ('project-assets', 'project-assets', false),
  ('deliverables', 'deliverables', false)
on conflict (id) do nothing;

drop policy if exists "storage_authenticated_read" on storage.objects;
create policy "storage_authenticated_read" on storage.objects for select
using (bucket_id in ('brand-assets', 'project-assets', 'deliverables') and public.is_active_approved_user());

drop policy if exists "storage_internal_upload" on storage.objects;
create policy "storage_internal_upload" on storage.objects for insert
with check (
  bucket_id in ('brand-assets', 'project-assets', 'deliverables')
  and public.current_user_role() in ('sme', 'art_director', 'team_member')
);

-- Enable Realtime on operational tables (idempotent)
do $$ begin alter publication supabase_realtime add table public.projects; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.notifications; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.activity_logs; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.comments; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.deliverables; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.approvals; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.tasks; exception when duplicate_object then null; end $$;

