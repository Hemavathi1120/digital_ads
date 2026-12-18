-- DATAI2I Client Memory Vault, Returning Client Repeat Campaigns & Ticket-Level Claiming

-- 1. Link repeat campaign tickets back to parent campaign under existing client profile
alter table public.projects
  add column if not exists parent_project_id uuid references public.projects(id) on delete set null,
  add column if not exists campaign_number integer not null default 1,
  add column if not exists is_repeat_campaign boolean not null default false,
  add column if not exists reused_context jsonb not null default '{}'::jsonb;

create index if not exists idx_projects_parent on public.projects(parent_project_id);
create index if not exists idx_projects_client_campaign on public.projects(client_id, campaign_number);

-- 2. Strict per-project department access so repeat campaigns isolate unselected departments
create or replace function public.has_project_access(p_project_id uuid)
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
      where p.id = p_project_id and p.publication_status = 'published'
    )
    when public.current_user_role() = 'team_member' then exists (
      select 1 from public.work_items wi
      where wi.project_id = p_project_id
        and wi.is_published = true
        and public.user_has_department(wi.department_key)
    )
    when public.current_user_role() = 'client' then exists (
      select 1
      from public.projects p
      join public.client_members cm on cm.client_id = p.client_id
      where p.id = p_project_id
        and p.publication_status = 'published'
        and cm.user_id = auth.uid()
    )
    else false
  end;
$$;

-- 3. Atomic Ticket-Level Art Director Claim RPC (supports initial & repeat campaign tickets)
create or replace function public.claim_project_ticket(p_project_id uuid, p_user_id uuid)
returns public.projects
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.profiles;
  v_project public.projects;
  v_client public.clients;
begin
  select * into v_actor
  from public.profiles
  where id = p_user_id
    and is_approved = true
    and is_active = true
    and role_key = 'art_director';

  if not found then
    raise exception 'Only an approved active Art Director can claim ticket responsibility';
  end if;

  update public.projects
  set responsible_art_director_id = p_user_id,
      art_director_claimed_at = now(),
      status = case when status = 'available' then 'claimed' else status end,
      progress = greatest(progress, 15),
      last_activity_at = now(),
      updated_at = now()
  where id = p_project_id
    and publication_status = 'published'
    and responsible_art_director_id is null
  returning * into v_project;

  if not found then
    raise exception 'Ticket is already claimed by another Art Director or not published';
  end if;

  -- Keep client.responsible_art_director_id in sync if unset (initial campaign)
  update public.clients
  set responsible_art_director_id = coalesce(responsible_art_director_id, p_user_id),
      art_director_claimed_at = coalesce(art_director_claimed_at, now()),
      updated_at = now()
  where id = v_project.client_id
  returning * into v_client;

  insert into public.activity_logs (project_id, client_id, actor_id, actor_name, action, details)
  values (
    v_project.id,
    v_project.client_id,
    v_actor.id,
    v_actor.full_name,
    'claimed_client_responsibility',
    format('%s claimed exclusive Art Director responsibility for "%s"', v_actor.full_name, v_project.title)
  );

  return v_project;
end;
$$;

notify pgrst, 'reload schema';

