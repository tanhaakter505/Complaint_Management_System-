ResolveDesk Manager & Staff Dashboard - Recheck Update

Updated files:
- dashboard.html: fixed a literal newline artifact in the stylesheet links and loads manager-staff-dashboard.css.
- assets/app.js: added a Manager-specific Assign to Staff page. The Manager menu previously linked to the Admin-only assignment handler, so the page did not render correctly for Manager accounts.
- assets/manager-staff-dashboard.css: Manager/Staff navigation and page styling.

Manager and Staff menu routes are present. The Manager assignment form uses the existing profiles table (role='staff') and resolvedesk_complaints.assigned_to field. The existing SUPABASE_SETUP.sql contains a Manager policy to read staff profiles and Manager permissions to update complaints.

Limitations:
- Department Management and Categories are read-only summaries based on complaint categories. The project SQL does not define dedicated departments/categories tables or CRUD workflows.
- Live Supabase/RLS execution and browser rendering cannot be confirmed from a local ZIP inspection. Test with real Manager and Staff accounts after deploying.
- No SQL migration is required for this code change, provided the existing SUPABASE_SETUP.sql schema and policies are already installed.

Deploy the full ZIP by replacing the repository project files. Back up the current repository first.
