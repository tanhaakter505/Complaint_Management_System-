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
