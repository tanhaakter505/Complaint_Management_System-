# ResolveDesk Administrator Features – Deployment

This patch completes the Administrator-side workflows in the supplied project. It preserves the existing visual design and uses the existing Supabase project.

## Files in this patch

- `dashboard.html` – cache-busting version update.
- `assets/app.js` – real Manager/Staff account creation via Edge Function, team activity filtering, staff assignment permission check, expanded reports/CSV export.
- `assets/role-dashboard.css` – report chart styling.
- `RESOLVEDESK_ADMIN_FEATURES_MIGRATION.sql` – additive database migration and RLS/trigger updates.
- `supabase/functions/admin-create-user/index.ts` – secure server-side Auth account creation.

## Deployment order

1. Back up the current Supabase database and project folder.
2. In Supabase Dashboard → SQL Editor, run `RESOLVEDESK_ADMIN_FEATURES_MIGRATION.sql` once.
3. Deploy the Edge Function from the project root using Supabase CLI:

   ```bash
   supabase functions deploy admin-create-user
   ```

4. Confirm the Edge Function has these server-side secrets configured: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. Supabase commonly injects project URL and API keys into Edge Functions; if the service role secret is absent, set it in Project Settings → Edge Functions → Secrets (or with `supabase secrets set`). Never put the service-role key in `supabase-config.js`, HTML, or browser JavaScript.
5. Copy the changed files into the matching paths in the website project and deploy the site.
6. Hard-refresh the site with `Ctrl + Shift + R`.

## What is now implemented

- Admin can create a new Manager or Staff Auth account securely through the Edge Function, edit names, and return accounts to the User role.
- Assignment writes `assigned_to`, `assigned_at`, and `assigned_by`; SQL validates that the target is a Staff profile and that the actor has assignment permission.
- Built-in role permission mappings are checked by `resolvedesk_has_permission()` and used in complaint, assignment, settings, and notification policies.
- Complaint inserts, assignments, and complaint updates create activity records with the acting user's role. Manager/Staff activity pages filter by the actor's role.
- Admin notification listing is allowed by RLS; Manager-wide notification access follows its permission mapping.
- Reports include complaint status totals, monthly complaint volume, staff workload/resolution counts, and CSV export.
- Existing profile settings modal is reused for profile and password changes.

## Important notes

- The custom role catalogue and permission mappings are stored, and the permission helper enforces mapped permissions on the protected database operations covered by this migration. The app's login role selector/dashboard router still supports the four built-in roles (`admin`, `manager`, `staff`, `user`) only. Do not assign a custom role to a profile until custom-role routing and navigation are added.
- Existing complaint/profile/notification records are not deleted by this migration. The migration changes policies and adds columns/triggers; review it before running in production.
- Live authentication, RLS, Edge Function deployment, and data writes must be tested in the user's Supabase project. Static checks cannot certify live database behavior.
