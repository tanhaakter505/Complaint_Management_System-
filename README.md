# ResolveDesk

ResolveDesk is a browser-based complaint management workspace connected to Supabase Authentication and PostgreSQL.

## Setup
1. Create/open the Supabase project.
2. In Authentication settings, configure the allowed site URL and email confirmation behavior.
3. Open SQL Editor and run `SUPABASE_SETUP.sql`.
4. Check `assets/supabase-config.js` and confirm the project URL and publishable key are correct. Never put a service-role/secret key in browser code.
5. Publish the repository using GitHub Pages.
6. Register accounts through `register.html`. New accounts receive the `user` role automatically. Assign elevated roles (`admin`, `manager`, `staff`) only through a trusted administrator process in Supabase.

## Live features in this build
- Supabase email/password registration and login.
- Database-backed profiles and role checks.
- Complaint submission and complaint listing from `resolvedesk_complaints`.
- Role-filtered complaint visibility and administrator profile listing.

No seeded demo users, sample complaint rows, or browser-local complaint storage are used.

## Important
This is a client-side GitHub Pages application. Row Level Security is enabled by the SQL setup for the tables used here. Do not expose a Supabase service-role key. Staff assignment, manager department scoping, notifications, reporting, and profile photo storage are not implemented in this build yet; the corresponding UI should not be treated as active functionality.
