# ResolveDesk feature mapping

| Feature | Implementation | Notes |
|---|---|---|
| Authentication | Supabase Auth | Email/password; role read from `profiles` |
| Registration | `assets/register.js` + Supabase Auth | Public signups receive `user` role via SQL trigger |
| Role dashboards | `app.js` | Admin, manager, staff and user navigation with role-scoped complaint queries |
| Complaint submission | `app.js` | Signed-in user inserts into `resolvedesk_complaints` |
| Complaint tracking | `app.js` | Users see their own complaints and open details |
| Complaint search/filter | `app.js` | Client-side search and status filter over records the user is permitted to read |
| Status updates | `app.js` + RLS | Admin/manager and assigned staff can update complaint status |
| Staff assignment | `app.js` + RLS | Manager assigns complaints to staff profiles |
| User management | `app.js` + `SUPABASE_SETUP.sql` | Admin can view all profiles and update other users’ names/roles; cannot change own role |
| Profile settings | `app.js` + Supabase Auth/Storage | Update name, email, password and profile picture |
| In-app notifications | Database trigger + `app.js` | New complaints, assignments and status changes; realtime updates and mark-all-read |
| Email/browser push | Supabase Edge Function | Optional; requires deployment and Resend/VAPID secrets |
| Responsive visual system | `assets/*.css` | Shared purple/white public pages and dashboard styling |

## Not included / external setup required

- User account deletion and privileged account creation from the dashboard.
- Email and browser push until the Edge Function and provider secrets are configured.
- Contact form delivery: the current contact page displays a client-side success state and does not send/store a message.
- Live Supabase/browser end-to-end verification is not part of this ZIP’s static checks.
