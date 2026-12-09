import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'npm:web-push';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const authHeader = req.headers.get('Authorization') || '';
    const url = Deno.env.get('SUPABASE_URL')!;
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const authClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
    const { data: { user: actor }, error: authError } = await authClient.auth.getUser();
    if (authError || !actor) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...cors, 'Content-Type': 'application/json' } });
    const { complaint_id, event } = await req.json();
    if (!complaint_id || !['status_updated', 'assigned'].includes(event)) throw new Error('Invalid notification request.');
    const admin = createClient(url, serviceKey);
    const [{ data: complaint, error: complaintError }, { data: actorProfile }] = await Promise.all([
      admin.from('resolvedesk_complaints').select('id,title,status,user_id,assigned_to').eq('id', complaint_id).single(),
      admin.from('profiles').select('role').eq('id', actor.id).single()
    ]);
    if (complaintError || !complaint) throw new Error('Complaint not found.');
    const allowed = actorProfile?.role === 'admin' || actorProfile?.role === 'manager' || (actorProfile?.role === 'staff' && complaint.assigned_to === actor.id);
    if (!allowed) return new Response(JSON.stringify({ error: 'Not allowed to notify for this complaint.' }), { status: 403, headers: { ...cors, 'Content-Type': 'application/json' } });
    const recipientIds = [...new Set([complaint.user_id, ...(event === 'assigned' && complaint.assigned_to ? [complaint.assigned_to] : [])])];
    const [{ data: profiles }, { data: subscriptions }] = await Promise.all([
      admin.from('profiles').select('id,email,full_name').in('id', recipientIds),
      admin.from('resolvedesk_push_subscriptions').select('user_id,subscription').in('user_id', recipientIds)
    ]);
    const title = event === 'assigned' ? 'A complaint was assigned' : 'Complaint status updated';
    const body = event === 'assigned' ? `You have an update about: ${complaint.title}` : `${complaint.title} is now ${complaint.status}.`;
    const resendKey = Deno.env.get('RESEND_API_KEY');
    const from = Deno.env.get('EMAIL_FROM');
    if (resendKey && from) {
      for (const profile of profiles || []) {
        if (!profile.email) continue;
        await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from, to: [profile.email], subject: `ResolveDesk: ${title}`, html: `<p>Hello ${escapeHtml(profile.full_name || 'there')},</p><p>${escapeHtml(body)}</p><p>Sign in to ResolveDesk to view the details.</p>` }) });
      }
    }
    const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY');
    const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY');
    const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:admin@example.com';
    if (vapidPublic && vapidPrivate && subscriptions?.length) {
      webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);
      await Promise.allSettled(subscriptions.map((row) => webpush.sendNotification(row.subscription, JSON.stringify({ title, body, url: 'dashboard.html' }))));
    }
    return new Response(JSON.stringify({ ok: true, emailConfigured: !!(resendKey && from), pushConfigured: !!(vapidPublic && vapidPrivate) }), { headers: { ...cors, 'Content-Type': 'application/json' } });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message || 'Notification failed.' }), { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } });
  }
});
function escapeHtml(value: string) { return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)); }
