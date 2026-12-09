// Persona → PlusOne. On a finished inquiry: check the signature, check 18+ from the ID's
// birthdate, copy first name + last initial from the ID, and mark the profile verified.
// The birthdate itself is never stored.
//
// Secrets: PERSONA_WEBHOOK_SECRET. Deploy with --no-verify-jwt (Persona doesn't send a Supabase JWT).
// Check event names and field paths against Persona's current webhook docs before launch.
import { createClient } from 'npm:@supabase/supabase-js@2';

const MIN_AGE = 18;

Deno.serve(async (req) => {
  const raw = await req.text();
  if (!(await validSignature(req.headers.get('Persona-Signature'), raw))) {
    return new Response('bad signature', { status: 401 });
  }

  const event = JSON.parse(raw).data.attributes;
  const inquiry = event.payload.data;
  const userId: string | undefined = inquiry.attributes['reference-id'];
  if (!userId) return new Response('ignored');

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  if (event.name === 'inquiry.approved') {
    const fields = inquiry.attributes.fields ?? {};
    const birthdate: string | undefined = fields.birthdate?.value;
    const first: string = (fields['name-first']?.value ?? '').trim();
    const last: string = (fields['name-last']?.value ?? '').trim();
    const adult = !!birthdate && ageOn(birthdate, new Date()) >= MIN_AGE;

    await admin.from('verifications').update({
      status: adult ? 'verified' : 'rejected',
      failure_reason: adult ? null : 'under_18_or_no_birthdate',
      updated_at: new Date().toISOString(),
    }).eq('provider_ref', inquiry.id);

    await admin.from('profiles').update(adult
      ? { verification_status: 'verified', verified_at: new Date().toISOString(), first_name: titleCase(first), last_initial: last.charAt(0).toUpperCase() || null }
      : { verification_status: 'rejected' }).eq('id', userId);
  } else if (event.name === 'inquiry.declined' || event.name === 'inquiry.failed') {
    await admin.from('verifications').update({ status: 'rejected', failure_reason: event.name, updated_at: new Date().toISOString() })
      .eq('provider_ref', inquiry.id);
    await admin.from('profiles').update({ verification_status: 'rejected' }).eq('id', userId);
  }
  return new Response('ok');
});

// Persona-Signature: "t=<unix>,v1=<hex hmac-sha256 of `${t}.${body}`>" (may hold several v1 values during secret rotation)
async function validSignature(header: string | null, body: string) {
  if (!header) return false;
  const parts = header.split(',').map((p) => p.trim().split('='));
  const t = parts.find(([k]) => k === 't')?.[1];
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(Deno.env.get('PERSONA_WEBHOOK_SECRET')!),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${body}`)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
  return sigs.some((s) => timingSafeEqual(s, hex));
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function ageOn(birthdate: string, today: Date) {
  const [y, m, d] = birthdate.split('-').map(Number);
  let age = today.getUTCFullYear() - y;
  if (today.getUTCMonth() + 1 < m || (today.getUTCMonth() + 1 === m && today.getUTCDate() < d)) age--;
  return age;
}

function titleCase(s: string) {
  return s.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase()).slice(0, 40);
}
