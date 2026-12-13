ResolveDesk User Dashboard update

This update adds the requested User workspace navigation and pages while retaining the existing Administrator redesign files.

Files to replace/add in the project root:
- dashboard.html (replace)
- assets/app.js (replace)
- assets/admin-sections.css (add/replace)
- assets/user-dashboard.css (add)

User menu added:
Workspace: Overview, My Complaints, New Complaint, Track Complaint, My Statistics, Notifications
My Complaint Services: Conversation, Complaint History, My Feedback
Account: My Profile, Change Password

The new pages use the existing Supabase tables referenced by the project: resolvedesk_complaints, resolvedesk_notifications, complaint_replies, complaint_history, complaint_feedback, profiles, and Supabase Auth.

Validation: JavaScript syntax checked with Node. Live Supabase/RLS operations were not tested in this environment. If a supporting table or policy is missing in the live project, that page may show a database error until the existing SUPABASE_SETUP.sql requirements are applied.
