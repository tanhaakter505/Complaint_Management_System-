ResolveDesk Administrator Dashboard Layout Update

Only these existing project files were changed:
1. dashboard.html
2. assets/app.js
3. assets/role-dashboard.css

Installation:
- Back up your current project folder.
- Copy these three files into the matching locations, replacing the old files.
- Do not run any SQL for this layout update.
- Sign in using an Administrator account and hard-refresh the browser (Ctrl+Shift+R).

Administrator sidebar now includes:
- Overview, User Management, Complaint Management
- Manager Management: All Managers, Add Manager, Manager Activity
- Staff Management: All Staff, Add Staff, Assign Staff, Staff Activity
- Role & Permission: All Roles, Create Role, Manage Permissions, Assign Roles
- Settings: General Settings, Profile Settings, Security Settings
- Notifications: All Notifications, Send Notification, Notification History
- Reports

Notes:
- Manager/Staff additions promote an existing User profile; they do not create Supabase Auth accounts.
- Role changes and notification sending depend on the relevant Supabase RLS policies and table permissions. If Supabase denies an action, the dashboard displays the database error; do not disable RLS to bypass it.
- The project currently supports the four built-in roles (admin, manager, staff, user). Custom role creation and fine-grained custom permissions require a separate database design and are not represented as implemented here.
- Settings pages link to the existing profile editor; general application settings are still controlled by project configuration.
- No database SQL was changed or needs to be run for this sidebar/layout update.
