-- ResolveDesk read-only diagnostics. Run in Supabase SQL Editor AFTER setup.
-- These queries inspect configuration; they do not modify records.

-- 1) Confirm required tables exist and RLS is enabled.
select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public'
  and c.relname in ('profiles','resolvedesk_complaints','complaint_history','complaint_replies','complaint_reminders','complaint_feedback','resolvedesk_notifications','resolvedesk_push_subscriptions')
order by c.relname;

-- 2) List policies for the ResolveDesk tables.
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname='public'
  and tablename in ('profiles','resolvedesk_complaints','complaint_history','complaint_replies','complaint_reminders','complaint_feedback','resolvedesk_notifications','resolvedesk_push_subscriptions')
order by tablename, policyname;

-- 3) Confirm Auth -> profiles trigger exists and is enabled.
select t.tgname, t.tgenabled, p.proname as function_name
from pg_trigger t
join pg_class c on c.oid=t.tgrelid
join pg_namespace n on n.oid=c.relnamespace
join pg_proc p on p.oid=t.tgfoid
where n.nspname='auth' and c.relname='users' and not t.tgisinternal
  and t.tgname='on_auth_user_created_resolvedesk';

-- 4) Count Auth users without a matching profile (should be zero).
select count(*) as auth_users_missing_profile
from auth.users u left join public.profiles p on p.id=u.id
where p.id is null;

-- 5) Check invalid/blank roles (should return zero rows).
select role, count(*) as account_count
from public.profiles
group by role
having role is null or role not in ('admin','manager','staff','user');

-- 6) Count accounts by role (no email addresses are exposed).
select role, count(*) as account_count
from public.profiles
group by role order by role;
