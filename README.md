# ResolveDesk

Responsive complaint-management website using HTML, CSS, vanilla JavaScript, and Supabase Auth/Postgres.

## Setup

1. Create/open your Supabase project.
2. In **Project Settings → API**, copy the Project URL and publishable (or legacy anon) key.
3. Edit `supabase-config.js` and set `RESOLVEDESK_SUPABASE_URL` and `RESOLVEDESK_SUPABASE_ANON_KEY`.
4. Run `SUPABASE_SETUP.sql` in the Supabase SQL Editor.
5. The setup SQL creates missing profiles for existing Auth users and automatically creates profiles for future public signups. Confirm the existing roles in `public.profiles` are correct.
6. Deploy the folder contents to the root of your GitHub Pages repository, or serve locally using a static web server (for example, VS Code Live Server or `python -m http.server`). Do not open the HTML files directly with `file://`.
7. In Supabase Authentication settings, add your deployed GitHub Pages URL to the allowed Site URL / Redirect URLs.

## Roles

Allowed profile roles are `admin`, `manager`, `staff`, and `user`. New public registrations receive `user`. Set trusted staff roles directly in the Supabase SQL Editor as project owner; do not allow public users to choose privileged roles.

## Important security notes

- Only the Supabase publishable/anon key belongs in `supabase-config.js`. Never put a service-role key in frontend code.
- Row Level Security policies in `SUPABASE_SETUP.sql` scope complaint access by owner, assignment, or team role.
- Status updates are enforced by RLS. Managers/admins can update team records; staff can update records assigned to them.
- Admin User Management can list profiles and update another user’s display name and role. Row-level security limits this to admins; the signed-in admin cannot change their own role. Account creation/deletion is not included in the browser dashboard.

## Feature limitations

Profile photo upload and the in-app notification center are included below. Email and browser push delivery require the optional Edge Function and provider secrets. Email changes require the user to confirm the new address in their inbox.

## Profile pictures and notifications

### 1) Run the updated database setup
Run the complete `SUPABASE_SETUP.sql` in Supabase SQL Editor. It adds:
- Public-read profile image bucket `resolvedesk-avatars` with per-user upload/update/delete policies (3 MB, JPG/PNG/WebP).
- `avatar_url` on `profiles`.
- `resolvedesk_notifications` with row-level security and automatic notifications for new complaints, status changes and assignments.
- `resolvedesk_push_subscriptions` for browser push endpoints.
- `complaint_history`, `complaint_replies`, `complaint_reminders` and `complaint_feedback`, which are queried by the complaint detail interface.

### 2) Profile picture
Open Dashboard → click your profile in the sidebar → choose a JPG/PNG/WebP picture → Save changes. The file is stored in Supabase Storage. Do not make the bucket private unless you also change the app to create signed URLs.

### 3) In-app notifications
The bell in the dashboard opens the notification center. New complaint, assignment and status events are inserted by the database trigger. The bell updates in real time while the dashboard is open. Mark all as read is supported. These are in-app notifications; email and push delivery are separate optional integrations.

### 4) Email and browser push delivery (requires one-time server setup)
The app includes the Supabase Edge Function at `supabase/functions/send-complaint-notification/index.ts`. Deploy it from the project root with the Supabase CLI:

```bash
supabase functions deploy send-complaint-notification
```

Set these Edge Function secrets in Supabase (Project Settings → Edge Functions → Secrets, or `supabase secrets set`):
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-side only; never add it to browser files)
- `RESEND_API_KEY` and `EMAIL_FROM` to enable email delivery through Resend.
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` to enable Web Push delivery.

Generate a VAPID key pair with a trusted Web Push/VAPID generator or `npx web-push generate-vapid-keys`. Put ONLY the public key in `supabase-config.js` as `RESOLVEDESK_VAPID_PUBLIC_KEY`. Keep the private key in Edge Function secrets only. Browser push requires HTTPS (GitHub Pages qualifies) and explicit user permission. Users enable it in Dashboard → Profile → Enable browser push notifications.

The Edge Function is invoked after complaint status changes and staff assignments. In-app notifications work without deploying the Edge Function; email and push require the server secrets above. Email is sent to the complaint owner and push is sent to registered recipient devices. New complaint creation generates in-app notifications; email/push for new submissions can be added through a separate server-side event if desired.

### Security notes
Never expose the Supabase service-role key, Resend API key or VAPID private key in `supabase-config.js`, GitHub Pages files, or the browser. The publishable/anon key is the only Supabase key that belongs in the static frontend.


## Recheck notes

- The public login and dashboard load the application bundle from `assets/app.js`.
- The login form uses email/password Supabase Auth and checks the matching `profiles.role`.
- The optional “Forgot password?” link on the login page currently displays an administrator-contact message; password reset is not implemented in this build.
- The Contact page form currently shows a local confirmation only; it does not save messages to Supabase.
- Email and browser push notifications need the Edge Function and provider/VAPID secrets described above.
- The separate legacy C console program is retained for the assignment. Its fixed admin password and custom non-cryptographic hash are not suitable for production security.
