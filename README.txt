ResolveDesk Administrator Section Redesign

Changed files:
- dashboard.html (loads the new administrator section stylesheet)
- assets/app.js (adds an admin-view scope attribute for section-specific styling)
- assets/admin-sections.css (new visual design layer for Manager, Staff, Role & Permission, Settings, Notifications, Reports, Activity and Assignment pages)

Install:
1. Back up your current repository.
2. Replace dashboard.html and assets/app.js with these versions.
3. Upload assets/admin-sections.css into the assets folder.
4. Commit to GitHub and hard-refresh the dashboard (Ctrl+Shift+R).

This is a visual-only update. It does not change Supabase schema, RLS, authentication, or data operations.
Existing page functionality and handlers are retained. Live Supabase testing is still required.
