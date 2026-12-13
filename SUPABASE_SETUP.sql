-- Run this once in Supabase SQL Editor.
-- New signups receive a profile automatically with the safe default role "user".
-- Existing Admin/Manager/Staff roles are preserved.

-- The web application requires a profiles table linked to Supabase Auth.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  role text not null default 'user'
);
alter table public.profiles add column if not exists full_name text;
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists role text not null default 'user';

-- Normalize common role labels used by older versions of the project.
update public.profiles set role = case lower(trim(role))
  when 'administrator' then 'admin'
  when 'department manager' then 'manager'
  when 'support staff' then 'staff'
  when 'user' then 'user'
  when 'admin' then 'admin'
  when 'manager' then 'manager'
  when 'staff' then 'staff'
  else lower(trim(role)) end
where role is not null;

grant select on public.profiles to authenticated;

create or replace function public.handle_new_resolvedesk_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(new.email, '@', 1)),
    new.email,
    'user'
  )
  on conflict (id) do update
    set full_name = excluded.full_name,
        email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_resolvedesk on auth.users;
create trigger on_auth_user_created_resolvedesk
after insert on auth.users
for each row execute procedure public.handle_new_resolvedesk_user();

-- Backfill profiles for Auth accounts created before the trigger was installed.
-- Existing role assignments are preserved.
insert into public.profiles (id, full_name, email, role)
select u.id, coalesce(nullif(u.raw_user_meta_data->>'full_name',''), split_part(u.email,'@',1)), u.email, 'user'
from auth.users u
where u.email is not null
on conflict (id) do nothing;

-- Let a signed-in person read only their own profile for role-based login.
alter table public.profiles enable row level security;
drop policy if exists "Users can read own ResolveDesk profile" on public.profiles;
create policy "Users can read own ResolveDesk profile"
on public.profiles
for select
to authenticated
using (auth.uid() = id);

-- Live complaint records (separate table so existing project tables are not overwritten).
create table if not exists public.resolvedesk_complaints (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  category text not null default 'Other',
  priority text not null default 'Medium' check (priority in ('Low','Medium','High')),
  description text not null,
  status text not null default 'Pending' check (status in ('Pending','In Progress','Resolved','Rejected','Cancelled')),
  assigned_to uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Keep the status values aligned with the dashboard (including user cancellation).
alter table public.resolvedesk_complaints drop constraint if exists resolvedesk_complaints_status_check;
alter table public.resolvedesk_complaints add constraint resolvedesk_complaints_status_check
  check (status in ('Pending','In Progress','Resolved','Rejected','Cancelled'));

-- Supporting tables used by complaint details, conversations, reminders and feedback.
create table if not exists public.complaint_history (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.resolvedesk_complaints(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  old_status text, new_status text, action text not null default 'Update',
  comment text, description text, created_at timestamptz not null default now()
);
create table if not exists public.complaint_replies (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.resolvedesk_complaints(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  message text not null check (length(trim(message)) > 0),
  created_at timestamptz not null default now()
);
create table if not exists public.complaint_reminders (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.resolvedesk_complaints(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  message text not null, created_at timestamptz not null default now()
);
create table if not exists public.complaint_feedback (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.resolvedesk_complaints(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  feedback text default '', created_at timestamptz not null default now(),
  unique (complaint_id,user_id)
);

alter table public.resolvedesk_complaints enable row level security;
drop policy if exists "Complaint owners and teams can read records" on public.resolvedesk_complaints;
create policy "Complaint owners and teams can read records"
on public.resolvedesk_complaints for select to authenticated
using (
  user_id = auth.uid()
  or assigned_to = auth.uid()
  or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin','manager'))
);
drop policy if exists "Users can submit own complaints" on public.resolvedesk_complaints;
create policy "Users can submit own complaints"
on public.resolvedesk_complaints for insert to authenticated
with check (user_id = auth.uid());
drop policy if exists "Authorized team can update complaints" on public.resolvedesk_complaints;
create policy "Authorized team can update complaints"
on public.resolvedesk_complaints for update to authenticated
using (
  assigned_to = auth.uid()
  or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin','manager'))
)
with check (
  assigned_to = auth.uid()
  or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin','manager'))
);

-- Complaint owners can edit/cancel their own requests. A trigger below limits the fields.
drop policy if exists "Owners can update own complaints" on public.resolvedesk_complaints;
create policy "Owners can update own complaints" on public.resolvedesk_complaints
for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Restrict owner edits to pending requests and prevent changing ownership/assignment.
create or replace function public.resolvedesk_guard_owner_complaint_update()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() = old.user_id and not exists (
    select 1 from public.profiles p where p.id=auth.uid() and p.role in ('admin','manager')
  ) then
    if new.user_id is distinct from old.user_id or new.assigned_to is distinct from old.assigned_to
       or new.category is distinct from old.category or new.priority is distinct from old.priority then
      raise exception 'You may only edit your own complaint details.';
    end if;
    if old.status <> 'Pending' and (new.title is distinct from old.title or new.description is distinct from old.description) then
      raise exception 'Only pending complaints can be edited.';
    end if;
    if old.status = 'Pending' and new.status not in ('Pending','Cancelled') then
      raise exception 'You cannot set this complaint status.';
    end if;
    if old.status in ('Resolved','Rejected') and new.status not in (old.status,'Pending') then
      raise exception 'You can only reopen a resolved or rejected complaint.';
    end if;
    if old.status not in ('Pending','Resolved','Rejected') and new.status is distinct from old.status then
      raise exception 'You cannot change this complaint status.';
    end if;
  end if;
  return new;
end; $$;
drop trigger if exists resolvedesk_guard_owner_complaint_update_trigger on public.resolvedesk_complaints;
create trigger resolvedesk_guard_owner_complaint_update_trigger before update on public.resolvedesk_complaints
for each row execute procedure public.resolvedesk_guard_owner_complaint_update();

-- Access to history and conversation is inherited from the related complaint.
alter table public.complaint_history enable row level security;
drop policy if exists "Complaint participants read history" on public.complaint_history;
create policy "Complaint participants read history" on public.complaint_history for select to authenticated
using (exists (select 1 from public.resolvedesk_complaints c where c.id=complaint_id and
  (c.user_id=auth.uid() or c.assigned_to=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('admin','manager')))));
alter table public.complaint_replies enable row level security;
drop policy if exists "Complaint participants read replies" on public.complaint_replies;
create policy "Complaint participants read replies" on public.complaint_replies for select to authenticated
using (exists (select 1 from public.resolvedesk_complaints c where c.id=complaint_id and
  (c.user_id=auth.uid() or c.assigned_to=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('admin','manager')))));
drop policy if exists "Complaint participants send replies" on public.complaint_replies;
create policy "Complaint participants send replies" on public.complaint_replies for insert to authenticated
with check (sender_id=auth.uid() and exists (select 1 from public.resolvedesk_complaints c where c.id=complaint_id and
  (c.user_id=auth.uid() or c.assigned_to=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('admin','manager')))));
alter table public.complaint_reminders enable row level security;
drop policy if exists "Owners create complaint reminders" on public.complaint_reminders;
create policy "Owners create complaint reminders" on public.complaint_reminders for insert to authenticated
with check (user_id=auth.uid() and exists(select 1 from public.resolvedesk_complaints c where c.id=complaint_id and c.user_id=auth.uid()));
alter table public.complaint_feedback enable row level security;
drop policy if exists "Owners read complaint feedback" on public.complaint_feedback;
create policy "Owners read complaint feedback" on public.complaint_feedback for select to authenticated
using (user_id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('admin','manager')));
drop policy if exists "Owners submit complaint feedback" on public.complaint_feedback;
create policy "Owners submit complaint feedback" on public.complaint_feedback for insert to authenticated
with check (user_id=auth.uid() and exists(select 1 from public.resolvedesk_complaints c where c.id=complaint_id and c.user_id=auth.uid()));
drop policy if exists "Owners update complaint feedback" on public.complaint_feedback;
create policy "Owners update complaint feedback" on public.complaint_feedback for update to authenticated
using (user_id=auth.uid()) with check (user_id=auth.uid() and exists(select 1 from public.resolvedesk_complaints c where c.id=complaint_id and c.user_id=auth.uid()));

-- Automatically record complaint submission, status changes and assignments.
create or replace function public.resolvedesk_write_complaint_history()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_op='INSERT' then
    insert into public.complaint_history(complaint_id,actor_id,new_status,action,description)
    values(new.id,auth.uid(),new.status,'Submitted','Complaint submitted');
  elsif new.status is distinct from old.status or new.assigned_to is distinct from old.assigned_to then
    insert into public.complaint_history(complaint_id,actor_id,old_status,new_status,action,description)
    values(new.id,auth.uid(),old.status,new.status,case when new.assigned_to is distinct from old.assigned_to then 'Assignment updated' else 'Status updated' end,
      case when new.assigned_to is distinct from old.assigned_to then 'Complaint assignment changed' else 'Complaint status changed' end);
  end if;
  return new;
end; $$;
drop trigger if exists resolvedesk_complaint_history_trigger on public.resolvedesk_complaints;
create trigger resolvedesk_complaint_history_trigger after insert or update on public.resolvedesk_complaints
for each row execute procedure public.resolvedesk_write_complaint_history();

grant select on public.complaint_history, public.complaint_replies, public.complaint_feedback to authenticated;
grant insert on public.complaint_replies, public.complaint_reminders, public.complaint_feedback to authenticated;
grant update on public.complaint_feedback to authenticated;

-- Admins can view all account profiles in the admin user directory.
create or replace function public.resolvedesk_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;
drop policy if exists "Admins can read all profiles" on public.profiles;
create policy "Admins can read all profiles"
on public.profiles for select to authenticated
using (public.resolvedesk_is_admin());


-- Profile editing: users may update their own display name only.
-- Email/password changes must go through Supabase Auth.
alter table public.profiles enable row level security;
drop policy if exists "Users can update own ResolveDesk profile" on public.profiles;
create policy "Users can update own ResolveDesk profile"
on public.profiles for update to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

-- Prevent a user from changing their own role through the profile editor.
create or replace function public.resolvedesk_protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and auth.uid() = old.id and new.role is distinct from old.role then
    raise exception 'Account roles can only be changed by a trusted administrator.';
  end if;
  return new;
end;
$$;
drop trigger if exists resolvedesk_protect_profile_role_trigger on public.profiles;
create trigger resolvedesk_protect_profile_role_trigger
before update on public.profiles
for each row execute procedure public.resolvedesk_protect_profile_role();

-- Keep the profile email synchronized after Supabase Auth email updates.
create or replace function public.resolvedesk_sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles set email = new.email where id = new.id;
  end if;
  return new;
end;
$$;
drop trigger if exists resolvedesk_sync_profile_email_trigger on auth.users;
create trigger resolvedesk_sync_profile_email_trigger
after update of email on auth.users
for each row execute procedure public.resolvedesk_sync_profile_email();

-- Managers need to select staff profiles for assignment dropdowns.
create or replace function public.resolvedesk_is_manager()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'manager');
$$;
drop policy if exists "Managers can read staff profiles" on public.profiles;
create policy "Managers can read staff profiles"
on public.profiles for select to authenticated
using (public.resolvedesk_is_manager() and role = 'staff');

-- Limit direct profile edits to the display-name column.
revoke update on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;

grant select, insert, update on public.resolvedesk_complaints to authenticated;

-- Ask PostgREST to refresh its schema cache after applying this script.
notify pgrst, 'reload schema';

-- Performance indexes used by dashboard filters and role-based queues.
create index if not exists resolvedesk_complaints_created_at_idx on public.resolvedesk_complaints (created_at desc);
create index if not exists resolvedesk_complaints_user_id_idx on public.resolvedesk_complaints (user_id);
create index if not exists resolvedesk_complaints_assigned_to_idx on public.resolvedesk_complaints (assigned_to);
create index if not exists resolvedesk_complaints_status_idx on public.resolvedesk_complaints (status);

-- Keep updated_at current whenever a complaint is changed.
create or replace function public.resolvedesk_touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists resolvedesk_complaints_touch_updated_at on public.resolvedesk_complaints;
create trigger resolvedesk_complaints_touch_updated_at
before update on public.resolvedesk_complaints
for each row execute procedure public.resolvedesk_touch_updated_at();

notify pgrst, 'reload schema';

-- Profile pictures (public read; authenticated users may upload only into their own folder).
alter table public.profiles add column if not exists avatar_url text;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('resolvedesk-avatars','resolvedesk-avatars',true,3145728,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true,file_size_limit=3145728,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists "ResolveDesk avatars are publicly viewable" on storage.objects;
create policy "ResolveDesk avatars are publicly viewable" on storage.objects for select using (bucket_id='resolvedesk-avatars');
drop policy if exists "Users upload their own ResolveDesk avatar" on storage.objects;
create policy "Users upload their own ResolveDesk avatar" on storage.objects for insert to authenticated with check (bucket_id='resolvedesk-avatars' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "Users update their own ResolveDesk avatar" on storage.objects;
create policy "Users update their own ResolveDesk avatar" on storage.objects for update to authenticated using (bucket_id='resolvedesk-avatars' and (storage.foldername(name))[1]=auth.uid()::text) with check (bucket_id='resolvedesk-avatars' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "Users delete their own ResolveDesk avatar" on storage.objects;
create policy "Users delete their own ResolveDesk avatar" on storage.objects for delete to authenticated using (bucket_id='resolvedesk-avatars' and (storage.foldername(name))[1]=auth.uid()::text);

-- In-app notification center.
create table if not exists public.resolvedesk_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  message text not null,
  complaint_id uuid references public.resolvedesk_complaints(id) on delete cascade,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists resolvedesk_notifications_user_created_idx on public.resolvedesk_notifications(user_id,created_at desc);
alter table public.resolvedesk_notifications enable row level security;
drop policy if exists "Users read own ResolveDesk notifications" on public.resolvedesk_notifications;
create policy "Users read own ResolveDesk notifications" on public.resolvedesk_notifications for select to authenticated using (user_id=auth.uid());
drop policy if exists "Users update own ResolveDesk notifications" on public.resolvedesk_notifications;
create policy "Users update own ResolveDesk notifications" on public.resolvedesk_notifications for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());

-- Notify the responsible team when a user requests a reminder.
create or replace function public.resolvedesk_notify_reminder()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.resolvedesk_notifications(user_id,title,message,complaint_id)
  select p.id,'Complaint reminder',new.message,new.complaint_id from public.profiles p where p.role in ('admin','manager');
  return new;
end; $$;
drop trigger if exists resolvedesk_reminder_notification_trigger on public.complaint_reminders;
create trigger resolvedesk_reminder_notification_trigger after insert on public.complaint_reminders
for each row execute procedure public.resolvedesk_notify_reminder();

-- Browser push subscriptions are stored per account and endpoint.
create table if not exists public.resolvedesk_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  subscription jsonb not null,
  created_at timestamptz not null default now(),
  unique(user_id,endpoint)
);
alter table public.resolvedesk_push_subscriptions enable row level security;
drop policy if exists "Users manage own push subscriptions" on public.resolvedesk_push_subscriptions;
create policy "Users manage own push subscriptions" on public.resolvedesk_push_subscriptions for all to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());

-- Create notifications automatically for complaint creation, assignment and status changes.
create or replace function public.resolvedesk_create_complaint_notifications()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if tg_op='INSERT' then
    insert into public.resolvedesk_notifications(user_id,title,message,complaint_id)
    values(new.user_id,'Complaint received','Your complaint "'||new.title||'" was submitted successfully.',new.id);
    insert into public.resolvedesk_notifications(user_id,title,message,complaint_id)
    select id,'New complaint received','A new complaint "'||new.title||'" needs review.',new.id
    from public.profiles where role in ('admin','manager');
  elsif tg_op='UPDATE' then
    if new.status is distinct from old.status then
      insert into public.resolvedesk_notifications(user_id,title,message,complaint_id)
      values(new.user_id,'Complaint status updated','"'||new.title||'" is now: '||new.status||'.',new.id);
    end if;
    if new.assigned_to is distinct from old.assigned_to and new.assigned_to is not null then
      insert into public.resolvedesk_notifications(user_id,title,message,complaint_id)
      values(new.assigned_to,'Complaint assigned to you','You have been assigned "'||new.title||'".',new.id);
    end if;
  end if;
  return new;
end; $$;
drop trigger if exists resolvedesk_complaint_notifications_trigger on public.resolvedesk_complaints;
create trigger resolvedesk_complaint_notifications_trigger after insert or update on public.resolvedesk_complaints
for each row execute procedure public.resolvedesk_create_complaint_notifications();

-- Enable realtime delivery for the in-app notification center.
do $$ begin
  alter publication supabase_realtime add table public.resolvedesk_notifications;
exception when duplicate_object then null; when undefined_object then null; end $$;
notify pgrst,'reload schema';
revoke update on public.profiles from authenticated;
grant update (full_name,avatar_url) on public.profiles to authenticated;
grant select, update on public.resolvedesk_notifications to authenticated;
revoke update on public.resolvedesk_notifications from authenticated;
grant update (is_read) on public.resolvedesk_notifications to authenticated;
grant select, insert, update, delete on public.resolvedesk_push_subscriptions to authenticated;

-- Admin user management: allow admins to edit other users' names and roles.
-- The profile protection trigger above still prevents changing your own role.
drop policy if exists "Admins can manage other ResolveDesk profiles" on public.profiles;
create policy "Admins can manage other ResolveDesk profiles"
on public.profiles for update to authenticated
using (public.resolvedesk_is_admin() and id <> auth.uid())
with check (public.resolvedesk_is_admin() and id <> auth.uid());

revoke update on public.profiles from authenticated;
grant update (full_name, avatar_url, role) on public.profiles to authenticated;
notify pgrst, 'reload schema';
