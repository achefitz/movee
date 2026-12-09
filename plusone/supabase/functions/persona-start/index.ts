// Starts a Persona inquiry (government ID + selfie) for the signed-in user and returns
// a one-time link to Persona's hosted flow, which the app opens in an auth browser session.
//
// Secrets: PERSONA_API_KEY, PERSONA_TEMPLATE_ID, APP_REDIRECT_URI (e.g. plusone://verify-done)
// Check field names and endpoints against Persona's current API reference before launch.
import { createClient } from 'npm:@supabase/supabase-js@2';

const PERSONA = 'https://withpersona.com/api/v1';

Deno.serve(async (req) => {
  const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: 'unauthorized' }, 401);
  // Step 1 (phone) must be done first: Supabase phone OTP sets phone_confirmed_at.
  if (!user.phone_confirmed_at) return json({ error: 'phone_not_verified' }, 403);

  const headers = {
    Authorization: `Bearer ${Deno.env.get('PERSONA_API_KEY')}`,
    'Content-Type': 'application/json',
    'Persona-Version': '2023-01-05',
  };

  const created = await fetch(`${PERSONA}/inquiries`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      data: {
        attributes: {
          'inquiry-template-id': Deno.env.get('PERSONA_TEMPLATE_ID'),
          'reference-id': user.id, // the webhook maps the result back to this user
          'redirect-uri': Deno.env.get('APP_REDIRECT_URI'),
        },
      },
    }),
  });
  if (!created.ok) return json({ error: 'persona_create_failed' }, 502);
  const inquiryId: string = (await created.json()).data.id;

  const linkRes = await fetch(`${PERSONA}/inquiries/${inquiryId}/generate-one-time-link`, { method: 'POST', headers });
  if (!linkRes.ok) return json({ error: 'persona_link_failed' }, 502);
  const url: string = (await linkRes.json()).meta['one-time-link'];

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  await admin.from('verifications').upsert({
    user_id: user.id, provider: 'persona', provider_ref: inquiryId, status: 'pending', updated_at: new Date().toISOString(),
  });
  await admin.from('profiles').update({ verification_status: 'pending' }).eq('id', user.id).neq('verification_status', 'verified');

  return json({ url });
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
