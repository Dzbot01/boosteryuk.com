/**
 * Proxy API untuk app.boosteryuk.com  →  PHP di AeonFree.
 *
 * Alur:
 *   Browser (app.boosteryuk.com)  --/api/*-->  Worker ini  --server-side-->  https://boosteryuk.com/api/*
 *
 * Kenapa perlu:
 *   - UI di Cloudflare dan PHP di AeonFree beda domain. Panggilan langsung dari browser kena
 *     tantangan anti-bot AeonFree (aes.js + cookie __test) pada preflight, yang tidak membawa
 *     header CORS → "blocked by CORS policy". Lewat Worker, browser hanya memanggil /api di
 *     host yang sama (same-origin), jadi tidak ada CORS dan tidak ada preflight.
 *
 * Soal tantangan anti-bot:
 *   - Di child panel, browser yang menyelesaikan tantangan (halaman utama dilayani dari AeonFree).
 *     Di app.boosteryuk.com halaman dilayani dari Cloudflare, jadi browser tidak pernah menerima
 *     cookie __test. Karena itu Worker ini menyelesaikan tantangannya sendiri (AES-128-CBC dengan
 *     nilai a, b, c dari halaman tantangan), lalu mengulang request dengan cookie __test.
 *   - Cookie disimpan PER PENGUNJUNG (hash IP pengunjung) di memori isolate + Cache API — bukan
 *     satu cookie bersama untuk semua pengunjung, supaya saat trafik ramai setiap pengunjung
 *     punya jejak cookie sendiri dan satu cookie yang bermasalah tidak menyeret semua orang.
 *
 * Pengaman batas rate (429) AeonFree:
 *   - Bila origin membalas 429, Worker SETOP menembak: `blockedUntil` diisi now+120 detik dan
 *     selama jendela itu `proxyApi` langsung membalas 503 JSON + header Retry-After: 120 TANPA
 *     menghubungi AeonFree — sehingga blokir/rate-limit tidak diperpanjang oleh retry kita.
 *
 * Cache respons GET yang jarang berubah:
 *   - Mis. /api/site_settings.php disimpan di Cache API selama 45 detik (rentang aman 30–60 dtk)
 *     supaya hit berulang tidak menembak AeonFree sama sekali.
 *
 * Samaran request (buildInit):
 *   - User-Agent, Accept, dan Accept-Language diisi bila kosong agar request Worker tidak
 *     terlihat seperti bot tanpa identitas.
 *   - Penerusan IP asli pengunjung (header X-Visitor-IP) DIMATIKAN default (FORWARD_VISITOR_IP
 *     = false): iFastNet/AeonFree kadang bereaksi terhadap header forwarded, jadi wajib dites
 *     dulu sebelum diaktifkan.
 *
 * Diagnostik: buka https://app.boosteryuk.com/api/__health
 */

import { handleFirebaseGateway, handleFirebaseBroadcast } from './firebase-gateway.js';
import { handleSmmAi } from './smm-ai.js';
import { EMETERAI_PATH, EMETERAI_WEBHOOK_PATH, EMETERAI_WEBHOOK_PHP, handleEmeteraiGateway, handleEmeteraiWebhook } from './emeterai-gateway.js';

const ORIGIN = "https://boosteryuk.com";
const COOKIE_NAME = "__test";

/**
 * Webhook TokoVoucher (perubahan status transaksi). Hosting PHP sering memblokir
 * request masuk dari luar, jadi webhook diterima di Worker ini lalu diteruskan ke PHP:
 *   Penyedia → POST https://app.boosteryuk.com/api/tokovoucher-webhook
 *            → Worker (teruskan, header X-TokoVoucher-Authorization ikut dikirim)
 *            → https://boosteryuk.com/api/tokovoucher.php?action=webhook (validasi md5 + simpan)
 * Penyedia WAJIB menerima HTTP 200 (docs), kecuali origin sedang kena 429 — saat itu
 * Worker membalas 503 + Retry-After supaya penyedia mengulang dan status tidak hilang.
 * URL inilah yang diisi di Member Area TokoVoucher (Webhook). IP penyedia: 188.166.243.56.
 */
const WEBHOOK_PATH = "/api/tokovoucher-webhook";
const WEBHOOK_PHP = "/api/tokovoucher.php?action=webhook";
const WEBHOOK_HEADER = "X-TokoVoucher-Authorization";

/**
 * Gateway PayPal (Orders v2). Pola sama seperti Tripay: kredensial dan semua
 * panggilan keluar dipegang Worker, PHP hanya memanggil Worker.
 *
 *   PHP  --POST /api/paypal/<op> (header X-Paypal-Gateway-Key)-->  Worker ini
 *        --server-side-->  https://api-m.sandbox.paypal.com | https://api-m.paypal.com
 *
 *   PayPal --POST /api/paypal-webhook-->  Worker ini  -->  /api/paypal_webhook.php
 *   (hosting PHP sering memblokir request masuk dari luar, sama seperti webhook
 *    TokoVoucher dan callback Tripay)
 *
 * Secret Worker (wrangler secret put ...):
 *   PAYPAL_CLIENT_ID, PAYPAL_SECRET, PAYPAL_MODE (sandbox|live), PAYPAL_GATEWAY_KEY
 * Keuntungan: OAuth2 dijalankan dari edge Cloudflare sehingga hosting yang
 * memblokir/menggagalkan koneksi keluar ke PayPal (401/timeout) tidak lagi
 * menentukan, dan secret tidak pernah disimpan di file PHP.
 */
const PAYPAL_GATEWAY_PATH = "/api/paypal";
const PAYPAL_WEBHOOK_PATH = "/api/paypal-webhook";
const PAYPAL_WEBHOOK_PHP = "/api/paypal_webhook.php";
const PAYPAL_KEY_HEADER = "X-Paypal-Gateway-Key";

/**
 * Webhook Heleket (deposit kripto). Polanya sama dengan webhook TokoVoucher dan
 * PayPal: hosting PHP sering menolak request masuk dari luar, jadi webhook
 * diterima di Worker lalu diteruskan apa adanya ke PHP.
 *
 *   Heleket --POST /api/heleket-webhook-->  Worker ini  --> /api/heleket_webhook.php
 *
 * Worker TIDAK memegang rahasia Heleket: signature
 * md5(base64_encode(body tanpa `sign`) . api_key) diverifikasi di PHP. Worker
 * juga tidak dipakai memanggil api.heleket.hk karena header `sign` butuh MD5,
 * sedangkan WebCrypto di Workers hanya menyediakan keluarga SHA — PHP yang
 * memanggil Heleket langsung (md5() bawaan).
 */
const HELEKET_WEBHOOK_PATH = "/api/heleket-webhook";
const HELEKET_WEBHOOK_PHP = "/api/heleket_webhook.php";

/**
 * Gateway e-Meterai Resmi.ID (docs.resmi.id/api/ext/v1). Kunci API test/live,
 * kunci gateway internal dan rahasia webhook disimpan sebagai Worker secret:
 *   RESMI_API_KEY_LIVE, RESMI_API_KEY_TEST, RESMI_GATEWAY_KEY,
 *   RESMI_TEST_GATEWAY_KEY (khusus admin panel), RESMI_WEBHOOK_SECRET.
 * Mode test HANYA bisa dipanggil dengan RESMI_TEST_GATEWAY_KEY yang dipegang
 * /api/emeterai.php (admin), sehingga tidak bisa dipakai endpoint user biasa.
 * Lihat worker/emeterai-gateway.js.
 */
const PAYPAL_WEBHOOK_HEADERS = [
  "paypal-transmission-id", "paypal-transmission-time", "paypal-cert-url",
  "paypal-auth-algo", "paypal-transmission-sig", "paypal-webhook-id",
];
const COOKIE_CACHE_PREFIX = "https://cache.boosteryuk.internal/aeonfree-test-cookie-";
const API_CACHE_NAME = "by-worker-api-v1";
const HEALTH_PROBE_PATH = "/api/me.php";

/** Jendela berhenti menembak origin setelah menerima 429 (ms). */
const BLOCK_WINDOW_MS = 120000;

/**
 * Waktu (epoch ms) sampai Worker boleh menghubungi origin lagi. Selama sekarang < nilai ini,
 * proxyApi membalas 503 + Retry-After tanpa menyentuh AeonFree (tidak memperpanjang blokir).
 */
let blockedUntil = 0;

/** GET yang jarang berubah → di-cache di Worker (detik). Rentang aman 30–60 detik. */
const CACHEABLE_GET = {
  "/api/site_settings.php": 45,
};

/** Maksimum entri cookie per-pengunjung di memori isolate (eviksi FIFO). */
const JAR_MAX = 1000;

/**
 * Nyalakan hanya setelah tes: meneruskan IP asli pengunjung ke PHP lewat header khusus
 * X-Visitor-IP (bukan X-Forwarded-For standar) supaya PHP bisa membedakan pengunjung.
 * iFastNet kadang bereaksi terhadap header forwarded — tes dulu sebelum true.
 */
const FORWARD_VISITOR_IP = false;

// Header yang tidak boleh diteruskan ke AeonFree (sama seperti proxy child panel).
const HOP_HEADERS = [
  "host", "cf-connecting-ip", "cf-ipcountry", "cf-ray", "cf-visitor", "cf-worker", "x-real-ip",
  "x-forwarded-host", "x-forwarded-for", "x-forwarded-proto", "x-forwarded-server", "forwarded",
  "x-original-host", "x-host", "connection", "keep-alive", "transfer-encoding", "upgrade",
];

/** Cookie __test per pengunjung (kunci = hash IP) untuk isolate ini. */
const cookieJar = new Map();

// ---------------------------------------------------------------------------------------------
// Identitas pengunjung
// ---------------------------------------------------------------------------------------------

/** Kunci stabil per pengunjung: hash IP asal (CF) — fallback 'anon' bila tidak ada. */
function visitorKey(request) {
  const ip =
    request.headers.get("cf-connecting-ip") ||
    (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() ||
    "";
  if (!ip) return "anon";
  let h = 5381;
  for (let i = 0; i < ip.length; i++) h = ((h << 5) + h + ip.charCodeAt(i)) >>> 0;
  return "v" + h.toString(36);
}

// ---------------------------------------------------------------------------------------------
// Penyelesai tantangan anti-bot
// ---------------------------------------------------------------------------------------------

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Halaman tantangan berisi:
 *   var a=toNumbers("..."),b=toNumbers("..."),c=toNumbers("...");
 *   document.cookie="__test="+toHex(slowAES.decrypt(c,2,a,b)) ...
 * a = kunci, b = IV, c = ciphertext (AES-128-CBC tanpa padding). Hasil dekripsi = nilai cookie.
 */
async function solveChallenge(html) {
  const found = [...html.matchAll(/toNumbers\("([0-9a-f]+)"\)/gi)].map((m) => m[1]);
  if (found.length < 3) return null;
  const [key, iv, data] = found.slice(0, 3).map(hexToBytes);
  if (key.length !== 16 || iv.length !== 16 || data.length === 0 || data.length % 16 !== 0) return null;

  // Web Crypto hanya mendukung AES-CBC dengan padding PKCS7. Ciphertext tantangan tidak berpadding,
  // jadi ditambah satu blok yang dibentuk agar plaintext-nya tepat blok padding valid (16 x 0x10).
  // Setelah itu dekripsi mengembalikan plaintext asli tanpa blok tambahan.
  const cryptoKey = await crypto.subtle.importKey("raw", key, { name: "AES-CBC" }, false, ["encrypt", "decrypt"]);
  const lastBlock = data.slice(data.length - 16);
  const padPlain = new Uint8Array(16).fill(16);
  const padEnc = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CBC", iv: lastBlock }, cryptoKey, padPlain));
  const forged = new Uint8Array(data.length + 16);
  forged.set(data, 0);
  forged.set(padEnc.slice(0, 16), data.length);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-CBC", iv }, cryptoKey, forged));
  return bytesToHex(plain);
}

/** Kembalikan HTML tantangan bila respons ini halaman tantangan AeonFree, selain itu null. */
async function readChallenge(res) {
  const type = res.headers.get("content-type") || "";
  if (res.status !== 200 || !type.includes("text/html")) return null;
  const html = await res.clone().text();
  return /aes\.js/i.test(html) && /toNumbers\(/i.test(html) ? html : null;
}

// ---------------------------------------------------------------------------------------------
// Penyimpanan cookie (per pengunjung)
// ---------------------------------------------------------------------------------------------

function edgeCache() {
  return globalThis.caches && globalThis.caches.default ? globalThis.caches.default : null;
}

async function loadCookie(key) {
  if (cookieJar.has(key)) return cookieJar.get(key);
  try {
    const cache = edgeCache();
    if (cache) {
      const hit = await cache.match(COOKIE_CACHE_PREFIX + key);
      if (hit) {
        const value = (await hit.text()).trim() || null;
        if (value) rememberCookie(key, value);
        return value;
      }
    }
  } catch (_) { /* cache tidak wajib */ }
  return cookieJar.get(key) || null;
}

function rememberCookie(key, value) {
  if (cookieJar.size >= JAR_MAX) {
    const first = cookieJar.keys().next().value;
    if (first !== undefined) cookieJar.delete(first);
  }
  cookieJar.set(key, value);
}

async function saveCookie(value, ctx, key) {
  rememberCookie(key, value);
  try {
    const cache = edgeCache();
    if (cache) {
      const put = cache.put(COOKIE_CACHE_PREFIX + key, new Response(value, { headers: { "Cache-Control": "public, max-age=86400" } }));
      if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(put); else await put;
    }
  } catch (_) { /* cache tidak wajib */ }
}

async function forgetCookie(ctx, key) {
  cookieJar.delete(key);
  try {
    const cache = edgeCache();
    if (cache) {
      const del = cache.delete(COOKIE_CACHE_PREFIX + key);
      if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(del); else await del;
    }
  } catch (_) { /* cache tidak wajib */ }
}

// ---------------------------------------------------------------------------------------------
// Cache API untuk GET yang jarang berubah
// ---------------------------------------------------------------------------------------------

async function apiCache() {
  try {
    return globalThis.caches ? await globalThis.caches.open(API_CACHE_NAME) : null;
  } catch (_) {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Request ke AeonFree
// ---------------------------------------------------------------------------------------------

/** Pasang cookie __test ke header Cookie (cookie lain dari browser tetap dipertahankan). */
function withTestCookie(headers, value) {
  const existing = headers.get("cookie") || "";
  const parts = existing
    .split(/;\s*/)
    .filter((p) => p && !p.toLowerCase().startsWith(COOKIE_NAME + "="));
  if (value) parts.push(`${COOKIE_NAME}=${value}`);
  if (parts.length) headers.set("cookie", parts.join("; "));
  else headers.delete("cookie");
}

function buildInit(request, body, cookie) {
  const headers = new Headers(request.headers);
  for (const h of HOP_HEADERS) headers.delete(h);
  // Identitas dasar agar request Worker tidak terlihat seperti bot tanpa header browser.
  if (!headers.has("user-agent")) {
    headers.set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36");
  }
  if (!headers.has("accept")) headers.set("Accept", "application/json, text/plain, */*");
  if (!headers.has("accept-language")) headers.set("Accept-Language", "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.6");
  // Opsional & default MATI: teruskan IP asli pengunjung lewat header khusus (tes dulu!).
  if (FORWARD_VISITOR_IP) {
    const ip = request.headers.get("cf-connecting-ip");
    if (ip) headers.set("X-Visitor-IP", ip);
  }
  withTestCookie(headers, cookie);
  return { method: request.method, headers, body, redirect: "manual" };
}

/** Samakan respons origin dengan host app: redirect tetap di app, atribut Domain cookie dibuang. */
function adaptResponse(res, host) {
  const out = new Response(res.body, res);
  const loc = out.headers.get("location");
  if (loc) {
    out.headers.set("location", loc.replace(/^https?:\/\/(www\.)?boosteryuk\.com(?=\/|$)/i, `https://${host}`));
  }
  const cookies = typeof out.headers.getSetCookie === "function" ? out.headers.getSetCookie() : [];
  if (cookies.length) {
    out.headers.delete("set-cookie");
    for (const c of cookies) out.headers.append("set-cookie", c.replace(/;\s*domain=[^;]*/gi, ""));
  }
  if (!out.headers.has("cache-control")) out.headers.set("Cache-Control", "no-store");
  return out;
}

function jsonError(message, status, extra) {
  return new Response(JSON.stringify({ ok: false, message, ...(extra || {}) }), {
    status,
    headers: { "Content-Type": "application/json; charset=UTF-8", "Cache-Control": "no-store" },
  });
}

/** 503 + Retry-After saat jendela blokir 429 aktif — origin TIDAK dihubungi sama sekali. */
function rateLimitGuardResponse() {
  const wait = Math.max(1, Math.ceil((blockedUntil - Date.now()) / 1000));
  return new Response(
    JSON.stringify({
      ok: false,
      message: "Server asal sedang membatasi request (429). Worker menahan diri supaya blokir tidak diperpanjang.",
      retry_after: 120,
      wait_seconds: wait,
    }),
    {
      status: 503,
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "Cache-Control": "no-store",
        "Retry-After": "120",
      },
    },
  );
}

/**
 * Kirim request ke AeonFree. Bila dibalas halaman tantangan, selesaikan tantangan lalu ulangi.
 * Bila dibalas 429, catat `blockedUntil` supaya Worker berhenti menembak selama 2 menit.
 * Mengembalikan { res, solved, challenged, error }.
 */
async function callOrigin(request, target, body, ctx) {
  const key = visitorKey(request);
  const send = (cookie) => fetch(target, buildInit(request, body, cookie));

  const note429 = (res) => {
    if (res && res.status === 429) blockedUntil = Date.now() + BLOCK_WINDOW_MS;
    return res;
  };

  let res = note429(await send(await loadCookie(key)));
  let challenge = await readChallenge(res);
  if (!challenge) return { res, solved: false, challenged: false };

  const value = await solveChallenge(challenge);
  if (!value) return { error: "Format tantangan AeonFree tidak dikenali", challenged: true };
  await saveCookie(value, ctx, key);

  res = note429(await send(value));
  if (await readChallenge(res)) {
    await forgetCookie(ctx, key);
    return { error: "AeonFree masih menantang request setelah tantangan diselesaikan", challenged: true };
  }
  return { res, solved: true, challenged: true };
}

// Worker memanggil PHP dengan kunci server dan sesi admin; data perangkat
// tidak melewati proxy publik dan tidak pernah masuk respons ke browser.
async function callPushPhp(payload, key, ctx) {
  if (Date.now() < blockedUntil) return { status: 503, body: null };
  const request = new Request('https://app.boosteryuk.com/api/push.php', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Push-Gateway-Key': key },
  });
  const body = new TextEncoder().encode(JSON.stringify(payload));
  const result = await callOrigin(request, ORIGIN + '/api/push.php', body, ctx);
  if (result.error || !result.res) return { status: 502, body: null };
  const parsed = await result.res.json().catch(() => null);
  return { status: result.res.status, body: parsed };
}

async function proxyApi(request, ctx) {
  const url = new URL(request.url);

  // Pengaman 429: selama jendela blokir, balas 503 + Retry-After tanpa menyentuh AeonFree.
  if (Date.now() < blockedUntil) return rateLimitGuardResponse();

  // Cache Worker untuk GET yang jarang berubah (mis. site_settings) — kurangi hit ke origin.
  const ttl = request.method === "GET" ? CACHEABLE_GET[url.pathname] : undefined;
  const cache = ttl ? await apiCache() : null;
  if (cache) {
    try {
      const hit = await cache.match(request.url);
      if (hit) {
        const out = new Response(hit.body, hit);
        out.headers.set("X-Worker-Cache", "HIT");
        return out;
      }
    } catch (_) { /* cache tidak wajib */ }
  }

  const target = ORIGIN + url.pathname + url.search;
  const body = ["GET", "HEAD"].includes(request.method) ? undefined : await request.arrayBuffer();
  try {
    const result = await callOrigin(request, target, body, ctx);
    if (result.error) return jsonError("Gagal konek ke server", 502, { detail: result.error });
    const adapted = adaptResponse(result.res, url.host);
    if (cache && ttl && result.res.ok) {
      try {
        const stored = new Response(adapted.clone().body, adapted.clone());
        stored.headers.set("Cache-Control", `public, max-age=${ttl}`);
        stored.headers.set("X-Worker-Cache", "MISS");
        const put = cache.put(request.url, stored);
        if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(put); else await put;
      } catch (_) { /* gagal menyimpan cache bukan kegagalan request */ }
    }
    return adapted;
  } catch (e) {
    return jsonError("Gagal konek ke server", 502, { detail: e instanceof Error ? e.message.slice(0, 120) : "fetch failed" });
  }
}

async function health(ctx) {
  const probe = { path: HEALTH_PROBE_PATH, blockedUntil };
  const t0 = Date.now();
  try {
    const request = new Request(`https://app.boosteryuk.com${HEALTH_PROBE_PATH}`, { method: "GET" });
    const result = await callOrigin(request, ORIGIN + HEALTH_PROBE_PATH, undefined, ctx);
    probe.challengeSeen = result.challenged;
    probe.challengeSolved = !!result.solved;
    if (result.error) {
      probe.error = result.error;
    } else {
      const text = await result.res.text();
      probe.status = result.res.status;
      probe.contentType = result.res.headers.get("content-type");
      probe.bytes = text.length;
      probe.preview = text.slice(0, 120);
    }
  } catch (e) {
    probe.error = e instanceof Error ? e.message : String(e);
  }
  probe.ms = Date.now() - t0;
  const okJson = !probe.error && String(probe.contentType || "").includes("json");
  return new Response(
    JSON.stringify({
      ok: okJson,
      origin: ORIGIN,
      webhook: {
        url: "https://app.boosteryuk.com" + WEBHOOK_PATH,
        metode: "POST/GET",
        header: WEBHOOK_HEADER,
        rumus_signature: "md5(MEMBER_CODE:SECRET:REF_ID)",
        diteruskan_ke: ORIGIN + WEBHOOK_PHP,
        uji: "https://app.boosteryuk.com" + WEBHOOK_PATH + "?probe=1",
      },
      probe,
      verdict: okJson
        ? "Worker dapat memanggil PHP di AeonFree (respons JSON diterima). Proxy /api siap dipakai."
        : "Worker belum mendapat respons JSON dari AeonFree (lihat probe).",
    }, null, 2),
    { headers: { "Content-Type": "application/json; charset=UTF-8", "Cache-Control": "no-store" } },
  );
}

function jsonOut(obj, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=UTF-8", "Cache-Control": "no-store", ...extraHeaders },
  });
}

/**
 * Terima webhook penyedia, teruskan ke PHP untuk validasi signature
 * md5(MEMBER_CODE:SECRET:REF_ID) + penyimpanan status (idempoten lewat trx_id).
 * Balasan ke penyedia selalu 200 (kecuali origin kena 429 → 503 agar dikirim ulang).
 */
async function handleWebhook(request, ctx) {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  if (!["GET", "POST"].includes(method)) return jsonOut({ ok: false, message: "Metode tidak didukung (pakai POST/GET)." }, 405);

  // ?probe=1 → cek rute hidup tanpa meneruskan apa pun (untuk uji URL di Member Area).
  if (url.searchParams.get("probe") === "1") {
    return jsonOut({
      ok: true,
      endpoint: "webhook TokoVoucher",
      url: url.origin + WEBHOOK_PATH,
      metode: "POST/GET",
      header_validasi: WEBHOOK_HEADER,
      rumus_signature: "md5(MEMBER_CODE:SECRET:REF_ID)",
      diteruskan_ke: ORIGIN + WEBHOOK_PHP,
      catatan: "Kirim webhook asli (POST JSON) ke URL ini; respons selalu 200 bila diteruskan.",
    });
  }

  const auth = (request.headers.get(WEBHOOK_HEADER) || "").trim();
  let raw = "";
  let buf;
  try {
    if (method === "POST") {
      buf = await request.arrayBuffer();
      raw = new TextDecoder().decode(buf).slice(0, 8000);
    }
  } catch (_) { buf = undefined; }

  let payload = null;
  try { payload = raw ? JSON.parse(raw) : null; } catch (_) { payload = null; }
  if (!payload || typeof payload !== "object") payload = Object.fromEntries(url.searchParams.entries());
  const refId = String(payload.ref_id || url.searchParams.get("ref_id") || "");

  // Origin sedang menahan diri (429): balas 503 supaya penyedia mengirim ulang webhook.
  if (Date.now() < blockedUntil) {
    return jsonOut(
      { ok: false, message: "Server asal sedang membatasi request; coba kirim ulang webhook.", ref_id: refId },
      503,
      { "Retry-After": "120" },
    );
  }

  const target = ORIGIN + WEBHOOK_PHP;
  const fwd = new Request(target, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(auth ? { [WEBHOOK_HEADER]: auth } : {}),
      "X-Webhook-Source-IP": request.headers.get("cf-connecting-ip") || "",
    },
  });
  const bodyBuf = buf && buf.byteLength ? buf : new TextEncoder().encode(JSON.stringify(payload)).buffer;

  let php = null;
  try {
    const result = await callOrigin(fwd, target, bodyBuf, ctx);
    if (result.error) {
      php = { ok: false, detail: result.error };
    } else {
      const text = await result.res.text();
      let parsed = null;
      try { parsed = JSON.parse(text); } catch (_) { parsed = null; }
      php = {
        ...(parsed && typeof parsed === "object" ? parsed : { ok: false, raw: text.slice(0, 300) }),
        http: result.res.status,
      };
    }
  } catch (e) {
    php = { ok: false, detail: e instanceof Error ? e.message.slice(0, 120) : "forward failed" };
  }

  return jsonOut({
    ok: true,
    diterima: true,
    ref_id: refId,
    signature_diterima: auth !== "",
    disimpan_di_php: !!(php && php.ok),
    php,
  });
}

// ---------------------------------------------------------------------------------------------
// Gateway PayPal (Orders v2) — token OAuth2 di-cache di isolate, refresh otomatis saat 401
// ---------------------------------------------------------------------------------------------

/** Token akses PayPal untuk isolate ini (bukan per pengunjung; milik merchant). */
let paypalToken = { value: "", expiresAt: 0, mode: "" };

function paypalMode(env) {
  return String(env.PAYPAL_MODE || "sandbox").toLowerCase() === "live" ? "live" : "sandbox";
}

function paypalBase(env) {
  return paypalMode(env) === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
}

function paypalConfigured(env) {
  return !!(env.PAYPAL_CLIENT_ID && env.PAYPAL_SECRET);
}

/** Error bernomor HTTP supaya pemanggil bisa membalas kode yang tepat. */
function paypalError(message, status, extra) {
  const e = new Error(message);
  e.status = status;
  if (extra) Object.assign(e, extra);
  return e;
}

/**
 * POST /v1/oauth2/token — Basic auth client_id:secret, grant_type=client_credentials.
 * error/error_description dari PayPal ikut dilaporkan supaya 401 bisa didiagnosa
 * (kredensial salah vs kredensial sandbox dipakai di live vs app belum aktif).
 */
async function paypalFetchToken(env) {
  if (!paypalConfigured(env)) {
    throw paypalError("PAYPAL_CLIENT_ID / PAYPAL_SECRET belum diisi di Worker (wrangler secret put).", 503, {
      name: "WORKER_UNCONFIGURED",
    });
  }
  let res;
  try {
    res = await fetch(paypalBase(env) + "/v1/oauth2/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
        Authorization: "Basic " + btoa(env.PAYPAL_CLIENT_ID + ":" + env.PAYPAL_SECRET),
      },
      body: "grant_type=client_credentials",
    });
  } catch (err) {
    throw paypalError("Tidak bisa menghubungi " + paypalBase(env) + " (" + (err && err.message ? err.message : "network") + ").", 502, {
      name: "NETWORK",
    });
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = null; }
  if (!res.ok || !data || !data.access_token) {
    const rawName = String((data && (data.error || data.name)) || "");
    const name = rawName.toUpperCase();
    const description = String((data && (data.error_description || data.message)) || "");
    throw paypalError(
      "OAuth2 PayPal ditolak (HTTP " + res.status + (rawName ? " " + rawName : "") + ")" + (description ? ": " + description.slice(0, 220) : "") +
      (res.status === 401 ? ". Pastikan PAYPAL_MODE=" + paypalMode(env) + " memakai kredensial app " + paypalMode(env) + " (kredensial sandbox tidak berlaku di live)." : "."),
      res.status || 502,
      { name: name || "OAUTH_REJECTED", detail: description.slice(0, 220), debugId: (data && data.debug_id) || "" },
    );
  }
  paypalToken = {
    value: String(data.access_token),
    expiresAt: Date.now() + (Math.max(60, Number(data.expires_in || 3600)) - 60) * 1000,
    mode: paypalMode(env),
  };
  return paypalToken.value;
}

async function paypalTokenValue(env, force) {
  if (!paypalConfigured(env)) {
    throw paypalError("PAYPAL_CLIENT_ID / PAYPAL_SECRET belum diisi di Worker (wrangler secret put).", 503, {
      name: "WORKER_UNCONFIGURED",
    });
  }
  const mode = paypalMode(env);
  if (!force && paypalToken.value && paypalToken.mode === mode && paypalToken.expiresAt > Date.now() + 30000) {
    return paypalToken.value;
  }
  return paypalFetchToken(env);
}

/**
 * Panggil REST API PayPal. Operasi tulis memakai Prefer: return=representation
 * dan PayPal-Request-Id (idempotensi). Respon 401 memicu satu kali refresh token
 * dengan request id baru, lalu permintaan diulang.
 */
async function paypalApi(env, path, options) {
  const opts = options || {};
  const method = String(opts.method || "GET").toUpperCase();
  const force = !!opts.force;
  const headers = { "Content-Type": "application/json", Accept: "application/json" };
  if (method !== "GET") {
    headers["Prefer"] = "return=representation";
    headers["PayPal-Request-Id"] = String(opts.requestId || crypto.randomUUID());
  }
  headers.Authorization = "Bearer " + (await paypalTokenValue(env, force));
  const body = method === "GET" ? undefined : opts.body === undefined || opts.body === null ? "{}" : JSON.stringify(opts.body);
  let res;
  try {
    res = await fetch(paypalBase(env) + path, { method, headers, body });
  } catch (err) {
    throw paypalError("Tidak bisa menghubungi PayPal (" + (err && err.message ? err.message : "network") + ").", 502, { name: "NETWORK" });
  }
  if (res.status === 401 && !force) {
    return paypalApi(env, path, { method, body: opts.body, requestId: crypto.randomUUID(), force: true });
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = text ? { raw: text.slice(0, 400) } : null; }
  return { http: res.status, data: data && typeof data === "object" ? data : {} };
}

/** Balasan seragam untuk PHP: {success,data} atau {success:false,message,http,name,debug_id}. */
function paypalOut(result) {
  const http = Number(result.http || 0);
  if (http >= 200 && http < 300) return jsonOut({ success: true, http, data: result.data || {} });
  const data = result.data || {};
  return jsonOut(
    {
      success: false,
      http,
      name: String(data.name || data.error || "").toUpperCase(),
      message: String(data.message || data.error_description || data.error || "PayPal menolak permintaan."),
      debug_id: String(data.debug_id || ""),
      details: Array.isArray(data.details) ? data.details.slice(0, 5) : [],
    },
    http >= 400 && http < 600 ? http : 502,
  );
}

/** Kunci gateway wajib cocok; tanpa itu endpoint internal tidak bisa dipakai. */
function paypalAuthorized(request, env) {
  const key = (request.headers.get(PAYPAL_KEY_HEADER) || "").trim();
  return !!env.PAYPAL_GATEWAY_KEY && key === String(env.PAYPAL_GATEWAY_KEY);
}

async function readPaypalPayload(request) {
  try {
    const parsed = await request.json();
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (_) {
    return {};
  }
}

/**
 * Endpoint internal untuk PHP:
 *   POST /api/paypal/ping            → status konfigurasi Worker
 *   POST /api/paypal/create          → {order}         POST /v2/checkout/orders
 *   POST /api/paypal/order           → {order_id}      GET  /v2/checkout/orders/{id}
 *   POST /api/paypal/capture         → {order_id}      POST /v2/checkout/orders/{id}/capture
 *   POST /api/paypal/capture-status  → {capture_id}    GET  /v2/payments/captures/{id}
 *   POST /api/paypal/verify-webhook  → {transmisi..., webhook_id, webhook_event}
 */
async function handlePaypalGateway(request, env, url) {
  const op = url.pathname.slice(PAYPAL_GATEWAY_PATH.length).replace(/^\//, "");
  if (op === "ping") {
    return jsonOut({
      success: true,
      worker: true,
      configured: paypalConfigured(env),
      key_set: !!env.PAYPAL_GATEWAY_KEY,
      mode: paypalMode(env),
      base_url: paypalBase(env),
      token_cached: !!paypalToken.value && paypalToken.mode === paypalMode(env) && paypalToken.expiresAt > Date.now(),
    });
  }
  if (request.method.toUpperCase() !== "POST") return jsonOut({ success: false, message: "Gunakan POST." }, 405);
  if (!paypalAuthorized(request, env)) {
    return jsonOut({ success: false, message: "Kunci gateway PayPal tidak valid (X-Paypal-Gateway-Key / PAYPAL_GATEWAY_KEY)." }, 403);
  }
  const payload = await readPaypalPayload(request);
  try {
    if (op === "create") return paypalOut(await paypalApi(env, "/v2/checkout/orders", { method: "POST", body: payload.order || {} }));
    if (op === "order") {
      if (!payload.order_id) return jsonOut({ success: false, message: "order_id wajib diisi." }, 400);
      return paypalOut(await paypalApi(env, "/v2/checkout/orders/" + encodeURIComponent(payload.order_id)));
    }
    if (op === "capture") {
      if (!payload.order_id) return jsonOut({ success: false, message: "order_id wajib diisi." }, 400);
      return paypalOut(await paypalApi(env, "/v2/checkout/orders/" + encodeURIComponent(payload.order_id) + "/capture", { method: "POST", body: {} }));
    }
    if (op === "capture-status") {
      if (!payload.capture_id) return jsonOut({ success: false, message: "capture_id wajib diisi." }, 400);
      return paypalOut(await paypalApi(env, "/v2/payments/captures/" + encodeURIComponent(payload.capture_id)));
    }
    if (op === "verify-webhook") {
      return paypalOut(await paypalApi(env, "/v1/notifications/verify-webhook-signature", { method: "POST", body: payload }));
    }
    return jsonOut({ success: false, message: "Operasi PayPal tidak dikenal: " + (op || "-") }, 404);
  } catch (e) {
    const status = Number(e.status || 502);
    return jsonOut(
      { success: false, http: status, name: String(e.name || ""), message: e.message, debug_id: String(e.debugId || ""), detail: String(e.detail || "") },
      status >= 400 && status < 600 ? status : 502,
    );
  }
}

/**
 * Webhook PayPal diterima di Worker lalu diteruskan ke PHP (signature tetap
 * diverifikasi PHP lewat op verify-webhook). Balasan 200 hanya bila PHP berhasil
 * menyimpan; selain itu 5xx supaya PayPal mengulang pengiriman.
 */
async function handlePaypalWebhook(request, env, ctx) {
  const url = new URL(request.url);
  if (url.searchParams.get("probe") === "1") {
    return jsonOut({
      success: true,
      endpoint: "webhook PayPal",
      url: url.origin + PAYPAL_WEBHOOK_PATH,
      metode: "POST",
      header_diteruskan: PAYPAL_WEBHOOK_HEADERS,
      diteruskan_ke: ORIGIN + PAYPAL_WEBHOOK_PHP,
      catatan: "URL ini yang didaftarkan di dashboard PayPal; verifikasi signature tetap di PHP.",
    });
  }
  if (request.method.toUpperCase() !== "POST") return jsonOut({ success: false, message: "Gunakan POST." }, 405);

  let buf;
  try { buf = await request.arrayBuffer(); } catch (_) { buf = new TextEncoder().encode("{}").buffer; }

  if (Date.now() < blockedUntil) {
    return jsonOut({ success: false, message: "Server asal sedang membatasi request; coba kirim ulang webhook." }, 503, { "Retry-After": "120" });
  }

  const headers = { "Content-Type": "application/json", Accept: "application/json" };
  for (const name of PAYPAL_WEBHOOK_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers[name] = value;
  }
  const target = ORIGIN + PAYPAL_WEBHOOK_PHP;
  const fwd = new Request(target, { method: "POST", headers });

  let php = null;
  let phpStatus = 502;
  try {
    const result = await callOrigin(fwd, target, buf, ctx);
    if (result.error) {
      php = { ok: false, detail: result.error };
    } else {
      const text = await result.res.text();
      let parsed = null;
      try { parsed = JSON.parse(text); } catch (_) { parsed = null; }
      php = { ...(parsed && typeof parsed === "object" ? parsed : { ok: false, raw: text.slice(0, 300) }), http: result.res.status };
      phpStatus = result.res.status >= 200 && result.res.status < 300 && php.ok !== false ? 200 : 500;
    }
  } catch (e) {
    php = { ok: false, detail: e instanceof Error ? e.message.slice(0, 120) : "forward failed" };
  }
  return jsonOut({ success: phpStatus === 200, diterima: true, php }, phpStatus);
}

/**
 * Webhook Heleket: body diteruskan apa adanya ke PHP (signature + isi invoice
 * diverifikasi di sana). Balasan 200 hanya bila PHP berhasil menyimpan; selain
 * itu 5xx supaya Heleket mengulang pengiriman.
 */
async function handleHeleketWebhook(request, ctx) {
  const url = new URL(request.url);
  if (url.searchParams.get("probe") === "1") {
    return jsonOut({
      success: true,
      endpoint: "webhook Heleket (deposit kripto)",
      url: url.origin + HELEKET_WEBHOOK_PATH,
      metode: "POST",
      ip_pengirim_diteruskan: "31.133.220.8 (header X-Webhook-Source-IP dikirim ke PHP)",
      diteruskan_ke: ORIGIN + HELEKET_WEBHOOK_PHP,
      catatan: "URL ini yang dipakai sebagai url_callback invoice Heleket; verifikasi signature tetap di PHP.",
    });
  }
  if (request.method.toUpperCase() !== "POST") return jsonOut({ success: false, message: "Gunakan POST." }, 405);

  let buf;
  try { buf = await request.arrayBuffer(); } catch (_) { buf = new TextEncoder().encode("{}").buffer; }

  // Origin sedang menahan diri (429): balas 503 supaya Heleket mengirim ulang.
  if (Date.now() < blockedUntil) {
    return jsonOut({ success: false, message: "Server asal sedang membatasi request; coba kirim ulang webhook." }, 503, { "Retry-After": "120" });
  }

  const target = ORIGIN + HELEKET_WEBHOOK_PHP;
  const fwd = new Request(target, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      // PHP memeriksa IP pengirim webhook (dokumen Heleket: 31.133.220.8).
      "X-Webhook-Source-IP": request.headers.get("cf-connecting-ip") || "",
    },
  });

  let php = null;
  let phpStatus = 502;
  try {
    const result = await callOrigin(fwd, target, buf, ctx);
    if (result.error) {
      php = { ok: false, detail: result.error };
    } else {
      const text = await result.res.text();
      let parsed = null;
      try { parsed = JSON.parse(text); } catch (_) { parsed = null; }
      php = { ...(parsed && typeof parsed === "object" ? parsed : { ok: false, raw: text.slice(0, 300) }), http: result.res.status };
      phpStatus = result.res.status >= 200 && result.res.status < 300 && php.ok !== false ? 200 : 500;
    }
  } catch (e) {
    php = { ok: false, detail: e instanceof Error ? e.message.slice(0, 120) : "forward failed" };
  }
  return jsonOut({ success: phpStatus === 200, diterima: true, php }, phpStatus);
}

// Hanya dua file publik rilis yang boleh dibaca; tidak ada daftar atau unggah.
async function appRelease(request, env, path) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Gunakan GET atau HEAD.', { status: 405, headers: { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' } });
  if (!env.APP_RELEASES) return new Response('Rilis aplikasi belum tersedia.', { status: 503, headers: { 'Cache-Control': 'no-store' } });
  try {
    const key = path === '/app/version.json' ? 'version.json' : 'app-release.apk';
    const object = request.method === 'HEAD' ? await env.APP_RELEASES.head(key) : await env.APP_RELEASES.get(key);
    if (!object) return new Response('Rilis aplikasi belum tersedia.', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    const isJson = path === '/app/version.json';
    const headers = new Headers({ 'Content-Type': isJson ? 'application/json; charset=utf-8' : 'application/vnd.android.package-archive', 'Content-Length': String(object.size), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    if (!isJson) headers.set('Content-Disposition', 'attachment; filename="app-release.apk"');
    return new Response(request.method === 'HEAD' ? null : object.body, { status: 200, headers });
  } catch { return new Response('Rilis aplikasi belum tersedia.', { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}

// Cron memanggil PHP memakai pengaman 429 dan penyelesai tantangan yang sama
// dengan proxy. Token perangkat hanya berpindah server-ke-server.
export async function runOtpNotifications(env, ctx) {
  const key = String(env.PUSH_GATEWAY_KEY || '').trim();
  if (!/^[a-f0-9]{64}$/.test(key) || !env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    console.error('Notifikasi OTP: konfigurasi gateway Firebase belum lengkap.');
    return;
  }
  const call = async (payload) => {
    const request = new Request('https://app.boosteryuk.com/api/otp_notifications.php', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Push-Gateway-Key': key }, body: JSON.stringify(payload),
    });
    const res = await proxyApi(request, ctx);
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.ok) throw new Error('Server PHP belum dapat memproses notifikasi OTP.');
    return body;
  };
  try {
    // Maksimum empat batch per menit, agar beban pada hosting dan provider terbatas.
    for (let round = 0; round < 4; round++) {
      const batch = await call({ action: 'worker_tick' });
      if (!Array.isArray(batch.devices) || batch.devices.length > 5) throw new Error('Antrean OTP tidak valid.');
      if (batch.devices.length) {
        if (!/^[a-f0-9]{32}$/.test(batch.lease || '')) throw new Error('Lease OTP tidak valid.');
        const seen = new Set();
        for (const d of batch.devices) {
          if (!Number.isSafeInteger(d.id) || d.id <= 0 || seen.has(d.id) || typeof d.token !== 'string' || d.token.length < 20 || d.token.length > 1024 || !/^[a-f0-9]{64}$/.test(d.hash || '')) throw new Error('Perangkat OTP tidak valid.');
          seen.add(d.id);
        }
        const gateway = await handleFirebaseGateway(new Request('https://app.boosteryuk.com/api/push-gateway', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Push-Gateway-Key': key },
          body: JSON.stringify({ title: 'Kode OTP sudah diterima', body: 'Buka halaman Order Nomor untuk melihat kode OTP kamu.', image: '', devices: batch.devices.map(({id, token}) => ({id, token})) }),
        }), env);
        const answer = await gateway.json().catch(() => null);
        if (!gateway.ok || !answer?.ok || !Array.isArray(answer.results)) throw new Error('Gateway Firebase belum dapat mengirim notifikasi OTP.');
        const results = batch.devices.map(d => {
          const matching = answer.results.filter(r => r.id === d.id);
          const status = matching.length === 1 && ['sent','invalid','failed'].includes(matching[0].status) ? matching[0].status : 'failed';
          return { id: d.id, hash: d.hash, status };
        });
        await call({ action: 'worker_ack', lease: batch.lease, results });
      }
      if (!batch.more) break;
    }
  } catch (error) {
    // Tidak mencatat token, kode OTP, kunci, atau respons provider.
    console.error('Notifikasi OTP:', error instanceof Error ? error.message : 'Pemeriksaan gagal.');
  }
}

export default {
  async scheduled(_controller, env, ctx) {
    await runOtpNotifications(env, ctx);
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/app/version.json' || url.pathname === '/app/app-release.apk') return appRelease(request, env, url.pathname);
    if (url.pathname === "/api/smm-ai") return handleSmmAi(request, env, () =>
      proxyApi(new Request('https://app.boosteryuk.com/api/site_settings.php?ai=1'), ctx));
    if (url.pathname === "/api/__health") return health(ctx);
    // Diagnostik IP keluar: membalas IP publik pemanggil (cf-connecting-ip) dan
    // tidak menyimpan/meneruskannya ke mana pun. Dipakai php-api/heleket_lib.php
    // (hk_server_ip) untuk tahu IP mana yang harus didaftarkan ke API allowlist
    // merchant Heleket saat API membalas 403 "You are restricted to access the
    // site.". IP yang dikembalikan selalu milik pemanggil itu sendiri.
    if (url.pathname === "/api/__source-ip") {
      return jsonOut({
        ok: true,
        ip: request.headers.get("cf-connecting-ip") || "",
        sumber: "cf-connecting-ip",
        // Dibuka dari browser = IP pengunjung, bukan IP keluar server PHP.
        catatan: "IP ini milik pemanggil. Untuk API allowlist Heleket yang dibutuhkan adalah IP keluar server: buka action=ping di php-api/heleket.php dan pakai kunci server_ip.",
      });
    }
    // Jalur baru: Worker memeriksa sesi admin dan mengambil perangkat dari PHP.
    if (url.pathname === "/api/push-broadcast") return handleFirebaseBroadcast(request, env, (payload, key) => callPushPhp(payload, key, ctx));
    // Gateway lama tetap tersedia untuk aplikasi yang belum diperbarui.
    if (url.pathname === "/api/push-gateway") return handleFirebaseGateway(request, env);
    if (url.pathname === WEBHOOK_PATH) return handleWebhook(request, ctx);
    if (url.pathname === PAYPAL_WEBHOOK_PATH) return handlePaypalWebhook(request, env, ctx);
    if (url.pathname === HELEKET_WEBHOOK_PATH) return handleHeleketWebhook(request, ctx);
    if (url.pathname === EMETERAI_WEBHOOK_PATH) return handleEmeteraiWebhook(request, env, (body, headers) => {
      const target = ORIGIN + EMETERAI_WEBHOOK_PHP;
      return callOrigin(new Request(target, { method: "POST", headers }), target, body, ctx);
    }, blockedUntil);
    if (url.pathname === PAYPAL_GATEWAY_PATH || url.pathname.startsWith(PAYPAL_GATEWAY_PATH + "/")) {
      return handlePaypalGateway(request, env, url);
    }
    if (url.pathname === EMETERAI_PATH || url.pathname.startsWith(EMETERAI_PATH + "/")) {
      return handleEmeteraiGateway(request, env, url);
    }
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return proxyApi(request, ctx);
    // Selain /api: layani file statis hasil build (UI tidak disentuh).
    return env.ASSETS.fetch(request);
  },
};
