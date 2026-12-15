import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceKey) return json({ error: 'User access service is not configured' }, 500);

  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return json({ error: 'Sign in is required' }, 401);
  const token = authorization.slice('Bearer '.length);

  const callerClient = createClient(url, anonKey, { auth: { persistSession: false }, global: { headers: { Authorization: authorization } } });
  const adminClient = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: callerData, error: callerError } = await callerClient.auth.getUser(token);
  if (callerError || !callerData.user) return json({ error: 'Your session is invalid or expired' }, 401);

  const { data: callerProfile, error: callerProfileError } = await adminClient
    .from('profiles').select('role').eq('id', callerData.user.id).single();
  if (callerProfileError || callerProfile?.role !== 'admin') return json({ error: 'Only admins can manage user access' }, 403);

  let body: { user_id?: unknown; blocked?: unknown };
  try { body = await request.json(); } catch { return json({ error: 'Request body must be valid JSON' }, 400); }
  const userId = typeof body.user_id === 'string' ? body.user_id : '';
  const blocked = body.blocked;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId) || typeof blocked !== 'boolean') {
    return json({ error: 'A valid user_id and blocked boolean are required' }, 400);
  }
  if (userId === callerData.user.id) return json({ error: 'You cannot block or unblock your own account' }, 400);

  const { data: target, error: targetError } = await adminClient.from('profiles').select('id, role').eq('id', userId).maybeSingle();
  if (targetError) return json({ error: targetError.message }, 500);
  if (!target) return json({ error: 'User not found' }, 404);
  if (blocked && target.role === 'admin') return json({ error: 'Admin accounts cannot be blocked here' }, 400);

  const { error: authError } = await adminClient.auth.admin.updateUserById(userId, { ban_duration: blocked ? '876000h' : 'none' });
  if (authError) return json({ error: authError.message }, 502);

  const { error: profileError } = await adminClient.from('profiles').update({ is_blocked: blocked }).eq('id', userId);
  if (profileError) {
    // Keep auth ban and app access flag aligned when the profile update fails.
    await adminClient.auth.admin.updateUserById(userId, { ban_duration: blocked ? 'none' : '876000h' });
    return json({ error: profileError.message }, 500);
  }

  return json({ ok: true, blocked });
});
