// Edge function "gift-checkin": backend alternatif untuk widget hadiah check-in harian.
// Aturan identik dengan php-api/gift_checkin.php (lihat juga migration gift_checkin_rewards).
// Semua kredit saldo / PLUS TRIAL / receipt terjadi atomik di RPC PostgreSQL.
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'Content-Type',
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: CORS });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, message: 'Gunakan POST.' }, 405);
  try {
    const raw = await req.text();
    if (raw.length > 2000) return json({ ok: false, message: 'Data tidak valid.' }, 400);
    const input = JSON.parse(raw) as { action?: unknown; token?: unknown };
    const action = input.action;
    const token = typeof input.token === 'string' ? input.token.trim() : '';
    if (action !== 'get' && action !== 'claim') return json({ ok: false, message: 'Aksi tidak valid.' }, 400);
    if (!token || token.length > 256) return json({ ok: false, message: 'Silakan login ulang untuk check-in.' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceKey) return json({ ok: false, message: 'Layanan check-in belum dikonfigurasi.' }, 500);

    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/gift_checkin_action`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        apikey: serviceKey,
        authorization: `Bearer ${serviceKey}`,
      },
      body: JSON.stringify({ p_token: token, p_action: action }),
    });
    const data = await res.json().catch(() => null);
    return json(data ?? { ok: false, message: 'Check-in belum dapat diproses. Coba lagi nanti.' }, res.ok ? 200 : 400);
  } catch (err) {
    console.error('gift-checkin:', err);
    return json({ ok: false, message: 'Check-in belum dapat diproses. Coba lagi nanti.' }, 500);
  }
});
