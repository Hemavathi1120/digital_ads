-- DATAI2I Two-Portal Simplification Migration (Art Director + Team Member)
-- Safely migrates SME accounts -> Art Director and retires Client Portal accounts without losing historical data.

-- 1. Migrate existing SME users & invitations to Art Director
update public.profiles
set role_key = 'art_director',
    updated_at = now()
where role_key = 'sme';

update public.approved_users_invitations
set role_key = 'art_director'
where role_key = 'sme';

-- Deactivate retired Client Portal login accounts while keeping client business/campaign data intact
update public.profiles
set is_active = false,
    is_approved = false,
    updated_at = now()
where role_key = 'client';

-- 2. Simplified Authorization Helpers
-- Art Director has full administrative, review & draft access.
-- Team Member can read ALL published projects & client briefs regardless of department.
create or replace function public.has_client_access(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.current_user_role() in ('art_director', 'sme') then true
    when public.current_user_role() = 'team_member' then exists (
      select 1 from public.clients c
      where c.id = p_client_id and c.publication_status = 'published'
    )
    else false
  end;
$$;

create or replace function public.has_project_access(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.current_user_role() in ('art_director', 'sme') then true
    when public.current_user_role() = 'team_member' then exists (
      select 1 from public.projects p
      where p.id = p_project_id and p.publication_status = 'published'
    )
    else false
  end;
$$;

-- Only Art Directors or the exclusive Project Owner (or collaborator) can mutate production content
create or replace function public.can_edit_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.current_user_role() in ('art_director', 'sme') then true
    when public.current_user_role() = 'team_member' then exists (
      select 1 from public.projects p
      where p.id = p_project_id
        and p.publication_status = 'published'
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

-- 3. Atomic Project Claim RPC (for published projects in Two-Portal workflow)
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
      progress = greatest(progress, 20),
      last_activity_at = now(),
      updated_at = now()
  where id = p_project_id
    and publication_status = 'published'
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
    format('%s took responsibility for "%s"', v_actor.full_name, v_project.title)
  );

  return v_project;
end;
$$;

-- 4. Transfer Administrative RLS Policies to Art Director
drop policy if exists "departments_sme_manage" on public.departments;
create policy "departments_sme_manage" on public.departments for all using (
  public.current_user_role() in ('art_director', 'sme')
);

drop policy if exists "services_sme_manage" on public.services;
create policy "services_sme_manage" on public.services for all using (
  public.current_user_role() in ('art_director', 'sme')
);

drop policy if exists "profiles_sme_manage" on public.profiles;
create policy "profiles_sme_manage" on public.profiles for all using (
  public.current_user_role() in ('art_director', 'sme')
);

drop policy if exists "invitations_sme_only" on public.approved_users_invitations;
create policy "invitations_sme_only" on public.approved_users_invitations for all using (
  public.current_user_role() in ('art_director', 'sme')
);

drop policy if exists "user_departments_sme" on public.user_departments;
create policy "user_departments_sme" on public.user_departments for all using (
  public.current_user_role() in ('art_director', 'sme')
);

drop policy if exists "projects_select" on public.projects;
create policy "projects_select" on public.projects for select using (
  public.has_project_access(id)
);

notify pgrst, 'reload schema';

