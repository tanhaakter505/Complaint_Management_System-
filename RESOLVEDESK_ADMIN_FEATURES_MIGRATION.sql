-- ResolveDesk Admin feature completion migration
-- Run once in Supabase SQL Editor after backing up the project.
-- This migration is additive/idempotent and does not delete existing complaint or profile data.

-- 1) Ensure supporting tables exist.
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  module text,
  description text,
  target_id uuid,
  created_at timestamptz not null default now()
);
alter table public.activity_logs add column if not exists actor_role text;
alter table public.activity_logs add column if not exists target_role text;

create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  role_name text not null unique,
  description text,
  created_at timestamptz not null default now()
);
create table if not exists public.permissions (
  id uuid primary key default gen_random_uuid(),
  permission_key text not null unique,
  permission_name text not null,
  description text
);
create table if not exists public.role_permissions (
  id uuid primary key default gen_random_uuid(),
  role_name text not null references public.roles(role_name) on update cascade on delete cascade,
  permission_id uuid not null references public.permissions(id) on delete cascade,
  unique(role_name, permission_id)
);
create table if not exists public.system_settings (
  id uuid primary key default gen_random_uuid(),
  setting_key text not null unique,
  setting_value jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.resolvedesk_complaints add column if not exists assigned_at timestamptz;
alter table public.resolvedesk_complaints add column if not exists assigned_by uuid references auth.users(id) on delete set null;

-- 2) Seed built-in roles and permissions. Existing role mappings are preserved.
insert into public.roles(role_name, description) values
 ('admin','Administrator'),('manager','Manager'),('staff','Support Staff'),('user','Regular user')
on conflict(role_name) do nothing;
insert into public.permissions(permission_key,permission_name,description) values
 ('manage_users','Manage users','View and manage user accounts'),
 ('manage_managers','Manage managers','Manage manager accounts'),
 ('manage_staff','Manage staff','Manage staff accounts'),
 ('manage_complaints','Manage complaints','Review and update complaint records'),
 ('assign_complaints','Assign complaints','Assign complaints to staff members'),
 ('manage_roles','Manage roles','Create role definitions'),
 ('manage_permissions','Manage permissions','Configure role permission mappings'),
 ('manage_settings','Manage settings','Read and update workspace settings'),
 ('manage_notifications','Manage notifications','Send and view workspace notifications'),
 ('view_reports','View reports','View complaint and staff performance reports'),
 ('view_own_complaints','View own complaints','View own submitted complaints')
on conflict(permission_key) do nothing;

insert into public.role_permissions(role_name,permission_id)
select 'admin',p.id from public.permissions p
on conflict(role_name,permission_id) do nothing;
insert into public.role_permissions(role_name,permission_id)
select 'manager',p.id from public.permissions p
where p.permission_key in ('manage_staff','manage_complaints','assign_complaints','manage_notifications','view_reports')
on conflict(role_name,permission_id) do nothing;
-- Staff do not receive global complaint-management permission; they can update only complaints assigned to them.
delete from public.role_permissions rp using public.permissions p
where rp.permission_id=p.id and rp.role_name='staff' and p.permission_key in ('manage_complaints','assign_complaints');
insert into public.role_permissions(role_name,permission_id)
select 'user',p.id from public.permissions p where p.permission_key='view_own_complaints'
on conflict(role_name,permission_id) do nothing;

-- 3) Permission check used by RLS. Admin always has full permission; other roles use mappings.
create or replace function public.resolvedesk_has_permission(p_permission text)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select case
    when auth.uid() is null then false
    when exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin') then true
    else exists(
      select 1
      from public.profiles p
      join public.role_permissions rp on rp.role_name=p.role
      join public.permissions perm on perm.id=rp.permission_id
      where p.id=auth.uid() and perm.permission_key=p_permission
    )
  end;
$$;
revoke all on function public.resolvedesk_has_permission(text) from public;
grant execute on function public.resolvedesk_has_permission(text) to authenticated;

create or replace function public.resolvedesk_admin_check()
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.profiles where id=auth.uid() and role='admin'); $$;
revoke all on function public.resolvedesk_admin_check() from public;
grant execute on function public.resolvedesk_admin_check() to authenticated;

-- 4) RLS for role, permission, settings, and activity data.
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.system_settings enable row level security;
alter table public.activity_logs enable row level security;

drop policy if exists "Authenticated users read roles" on public.roles;
create policy "Authenticated users read roles" on public.roles for select to authenticated using (true);
drop policy if exists "Admins manage roles" on public.roles;
create policy "Admins manage roles" on public.roles for all to authenticated using (public.resolvedesk_admin_check()) with check (public.resolvedesk_admin_check());

drop policy if exists "Authenticated users read permissions" on public.permissions;
create policy "Authenticated users read permissions" on public.permissions for select to authenticated using (true);
drop policy if exists "Admins manage permissions" on public.permissions;
create policy "Admins manage permissions" on public.permissions for all to authenticated using (public.resolvedesk_admin_check()) with check (public.resolvedesk_admin_check());

drop policy if exists "Authenticated users read role permissions" on public.role_permissions;
create policy "Authenticated users read role permissions" on public.role_permissions for select to authenticated using (true);
drop policy if exists "Admins manage role permissions" on public.role_permissions;
create policy "Admins manage role permissions" on public.role_permissions for all to authenticated using (public.resolvedesk_admin_check()) with check (public.resolvedesk_admin_check());

drop policy if exists "Authenticated users read settings" on public.system_settings;
drop policy if exists "Admins manage system settings" on public.system_settings;
create policy "Admins manage system settings" on public.system_settings for all to authenticated using (public.resolvedesk_has_permission('manage_settings')) with check (public.resolvedesk_has_permission('manage_settings'));

drop policy if exists "Admins read activity logs" on public.activity_logs;
drop policy if exists "Permitted managers read activity logs" on public.activity_logs;
create policy "Permitted managers read activity logs" on public.activity_logs for select to authenticated using (public.resolvedesk_has_permission('view_reports'));
drop policy if exists "Users create own activity logs" on public.activity_logs;
create policy "Users create own activity logs" on public.activity_logs for insert to authenticated with check (actor_id=auth.uid());
revoke all on public.activity_logs from anon;
grant select,insert on public.activity_logs to authenticated;
grant select on public.roles,public.permissions,public.role_permissions to authenticated;
grant insert,update,delete on public.roles,public.permissions,public.role_permissions to authenticated;
grant select,insert,update,delete on public.system_settings to authenticated;

-- 5) Admin can view every notification; users retain access to their own notifications only.
alter table public.resolvedesk_notifications enable row level security;
drop policy if exists "Admins read all notifications" on public.resolvedesk_notifications;
drop policy if exists "Permitted managers read all notifications" on public.resolvedesk_notifications;
create policy "Permitted managers read all notifications" on public.resolvedesk_notifications
for select to authenticated using (public.resolvedesk_has_permission('manage_notifications'));
drop policy if exists "Admins send notifications" on public.resolvedesk_notifications;
create policy "Admins send notifications" on public.resolvedesk_notifications
for insert to authenticated with check (public.resolvedesk_has_permission('manage_notifications'));
grant select,insert on public.resolvedesk_notifications to authenticated;

-- Allow roles with the relevant permission to read the accounts needed by their workspace screens.
drop policy if exists "Permitted admins/managers read profiles" on public.profiles;
create policy "Permitted admins/managers read profiles" on public.profiles
for select to authenticated using (
  id=auth.uid() or public.resolvedesk_has_permission('manage_users') or public.resolvedesk_has_permission('manage_staff')
);
drop policy if exists "Managers update staff display names" on public.profiles;
create policy "Managers update staff display names" on public.profiles
for update to authenticated using (
  role='staff' and public.resolvedesk_has_permission('manage_staff')
) with check (
  role='staff' and public.resolvedesk_has_permission('manage_staff')
);

-- 6) Complaint read/update access follows role permissions; owners retain their own complaint access.
drop policy if exists "Complaint owners and teams can read records" on public.resolvedesk_complaints;
create policy "Complaint owners and permitted teams can read records" on public.resolvedesk_complaints
for select to authenticated using (
  user_id=auth.uid() or assigned_to=auth.uid() or public.resolvedesk_has_permission('manage_complaints')
);
drop policy if exists "Authorized team can update complaints" on public.resolvedesk_complaints;
create policy "Authorized team can update complaints" on public.resolvedesk_complaints
for update to authenticated using (
  assigned_to=auth.uid() or public.resolvedesk_has_permission('manage_complaints')
) with check (
  assigned_to=auth.uid() or public.resolvedesk_has_permission('manage_complaints')
);
grant select,insert,update on public.resolvedesk_complaints to authenticated;

-- Protect assignment fields and limit staff to status-only updates on assigned complaints.
create or replace function public.resolvedesk_guard_team_complaint_update()
returns trigger language plpgsql security definer set search_path=public as $$
declare actor_role text;
begin
  select role into actor_role from public.profiles where id=auth.uid();
  if new.assigned_to is distinct from old.assigned_to then
    if not public.resolvedesk_has_permission('assign_complaints') then
      raise exception 'You do not have permission to assign complaints.';
    end if;
    if new.assigned_to is not null and not exists(select 1 from public.profiles where id=new.assigned_to and role='staff') then
      raise exception 'Complaints can only be assigned to an active Staff account.';
    end if;
    new.assigned_at := coalesce(new.assigned_at,now());
    new.assigned_by := auth.uid();
  end if;
  if actor_role='staff' then
    if old.assigned_to is distinct from auth.uid() then
      raise exception 'Staff can update only complaints assigned to their account.';
    end if;
    if new.user_id is distinct from old.user_id or new.assigned_to is distinct from old.assigned_to
       or new.title is distinct from old.title or new.description is distinct from old.description
       or new.category is distinct from old.category or new.priority is distinct from old.priority then
      raise exception 'Staff can update status only on assigned complaints.';
    end if;
  end if;
  return new;
end; $$;
drop trigger if exists resolvedesk_guard_team_complaint_update_trigger on public.resolvedesk_complaints;
create trigger resolvedesk_guard_team_complaint_update_trigger before update on public.resolvedesk_complaints
for each row execute function public.resolvedesk_guard_team_complaint_update();

-- 7) Log complaint submission, status changes and assignments with the actor's role.
create or replace function public.resolvedesk_log_complaint_activity()
returns trigger language plpgsql security definer set search_path=public as $$
declare actor_role text; target_role text; log_action text; log_description text;
begin
  select role into actor_role from public.profiles where id=auth.uid();
  if tg_op='INSERT' then
    log_action := 'complaint_submitted';
    log_description := 'A complaint was submitted.';
  elsif new.assigned_to is distinct from old.assigned_to then
    log_action := 'complaint_assigned';
    log_description := 'A complaint assignment was changed.';
    select role into target_role from public.profiles where id=new.assigned_to;
  elsif new.status is distinct from old.status then
    log_action := 'complaint_status_updated';
    log_description := 'Complaint status changed from '||old.status||' to '||new.status||'.';
  else
    log_action := 'complaint_updated';
    log_description := 'Complaint details were updated.';
  end if;
  insert into public.activity_logs(actor_id,actor_role,target_role,action,module,description,target_id)
  values(auth.uid(),actor_role,target_role,log_action,'complaints',log_description,new.id);
  return new;
end; $$;
drop trigger if exists resolvedesk_complaint_activity_log_trigger on public.resolvedesk_complaints;
create trigger resolvedesk_complaint_activity_log_trigger after insert or update on public.resolvedesk_complaints
for each row execute function public.resolvedesk_log_complaint_activity();

create index if not exists activity_logs_actor_role_created_idx on public.activity_logs(actor_role,created_at desc);
create index if not exists resolvedesk_complaints_assigned_at_idx on public.resolvedesk_complaints(assigned_at desc);

notify pgrst,'reload schema';
