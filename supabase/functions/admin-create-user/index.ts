import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  try {
    const url = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !anonKey || !serviceKey) return json({ error: 'Edge Function secrets are not configured.' }, 500);

    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '');
    if (!token) return json({ error: 'Authentication required.' }, 401);

    const authClient = createClient(url, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } } });
    const { data: authData, error: authError } = await authClient.auth.getUser(token);
    if (authError || !authData.user) return json({ error: 'Your session is invalid or expired.' }, 401);

    const adminClient = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: actor, error: actorError } = await adminClient
      .from('profiles').select('role').eq('id', authData.user.id).single();
    if (actorError || actor?.role !== 'admin') return json({ error: 'Only an administrator can create Manager or Staff accounts.' }, 403);

    const body = await req.json();
    const full_name = String(body.full_name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const role = String(body.role || '').trim().toLowerCase();
    if (full_name.length < 2 || full_name.length > 100) return json({ error: 'Full name must be between 2 and 100 characters.' }, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Enter a valid email address.' }, 400);
    if (password.length < 8) return json({ error: 'Temporary password must be at least 8 characters.' }, 400);
    if (!['manager', 'staff'].includes(role)) return json({ error: 'Only Manager and Staff accounts can be created here.' }, 400);

    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { full_name },
    });
    if (createError) return json({ error: createError.message }, 400);
    if (!created.user) return json({ error: 'Supabase did not return the new account.' }, 500);

    // The auth.users trigger creates a default User profile. Promote it using the server-only service key.
    const { error: profileError } = await adminClient.from('profiles').upsert({
      id: created.user.id, full_name, email, role,
    }, { onConflict: 'id' });
    if (profileError) {
      await adminClient.auth.admin.deleteUser(created.user.id);
      return json({ error: `Account creation was rolled back because the profile could not be saved: ${profileError.message}` }, 500);
    }

    await adminClient.from('activity_logs').insert({
      actor_id: authData.user.id, actor_role: 'admin', target_role: role,
      action: 'team_account_created', module: role,
      description: `${role} account created for ${email}.`, target_id: created.user.id,
    });

    return json({ user: { id: created.user.id, email: created.user.email, role } }, 201);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Unexpected server error.' }, 500);
  }
});
