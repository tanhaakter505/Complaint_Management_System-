-- Run this once in Supabase SQL Editor.
-- New signups receive a profile automatically with the safe default role "user".
-- Existing Admin/Manager/Staff roles are preserved.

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
  status text not null default 'Pending' check (status in ('Pending','In Progress','Resolved','Rejected')),
  assigned_to uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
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
