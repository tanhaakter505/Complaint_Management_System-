ResolveDesk User Sidebar Layout Update

This update matches the compact purple User sidebar reference.
Changed files in this update:
- dashboard.html (removed duplicate static WORKSPACE label; cache-busted stylesheet/script references)
- assets/user-dashboard.css (compact sidebar sizing, profile, nav spacing, section labels, active state, scroll and fixed sign-out area)

No SQL changes are included or required for this visual sidebar update.
The existing app.js and Supabase integration are preserved from the latest user-dashboard update package.

For a changed-files deployment, replace dashboard.html and assets/user-dashboard.css. Keep the matching assets/app.js and assets/admin-sections.css from the previous User Dashboard update package already installed in the repository.
