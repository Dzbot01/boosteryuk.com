/**
 * Gateway e-Meterai Resmi.ID (https://docs.resmi.id/api/ext/v1) di Cloudflare Worker.
 *
 * Kunci API TIDAK pernah disimpan di PHP / browser: semua kredensial dibaca dari
 * Worker secret (wrangler secret put ...):
 *   RESMI_API_KEY_LIVE       : kunci dk_live_... (e-meterai sah Peruri, Rp10.500)
 *   RESMI_API_KEY_TEST       : kunci dk_test_... (simulasi gratis, nomor SIM-)
 *   RESMI_GATEWAY_KEY        : kunci internal PHP → Worker untuk mode LIVE
 *   RESMI_TEST_GATEWAY_KEY   : kunci internal KHUSUS admin panel untuk mode TEST
 *   RESMI_WEBHOOK_SECRET     : rahasia verifikasi X-Resmi-Signature (HMAC-SHA256)
 *   RESMI_BASE_URL           : opsional, bawaan https://docs.resmi.id/api/ext/v1
 *
 * Mode ditentukan oleh KUNCI API yang dipakai (sesuai dokumentasi Resmi.ID),
 * bukan oleh setelan akun. Di sini mode dikunci oleh kunci gateway yang dipresentasikan:
 *   - X-Emeterai-Gateway-Key = RESMI_GATEWAY_KEY      → live (dk_live_)
 *   - X-Emeterai-Gateway-Key = RESMI_TEST_GATEWAY_KEY → test (dk_test_), HANYA
 *     dipegang endpoint admin /api/emeterai.php (halaman uji di admin panel).
 * Dengan begitu mode test mustahil dipanggil dari endpoint user biasa sekalipun
 * ada yang mengirim header "mode: test".
 *
 * Endpoint internal (dipanggil PHP):
 *   POST /api/emeterai/ping            → status konfigurasi (tanpa secret)
 *   POST /api/emeterai/info            → GET /emeterai/info (harga, saldo, scopes)
 *   POST /api/emeterai/document-types  → GET /emeterai/document-types
 *   POST /api/emeterai/submit          → multipart → POST /emeterai (202)
 *   POST /api/emeterai/status          → GET /emeterai/{id}
 *   POST /api/emeterai/file            → GET /emeterai/{id}/file (base64 PDF)
 *   POST /api/emeterai/stamp           → submit + polling + unduh PDF bermeterai
 *
 * Webhook publik:
 *   POST /api/emeterai-webhook         → verifikasi HMAC body mentah → /api/emeterai_webhook.php
 */

export const EMETERAI_PATH = "/api/emeterai";
export const EMETERAI_WEBHOOK_PATH = "/api/emeterai-webhook";
export const EMETERAI_WEBHOOK_PHP = "/api/emeterai_webhook.php";
export const EMETERAI_KEY_HEADER = "X-Emeterai-Gateway-Key";
const EMETERAI_BASE_URL = "https://docs.resmi.id/api/ext/v1";
const MAX_PDF_BYTES = 25 * 1024 * 1024;
const SUBMIT_FIELDS = ["document_type", "document_number", "page", "corner", "x", "y", "external_ref"];
const CORNERS = new Set(["bottom_right", "bottom_left", "top_right", "top_left"]);

function emJson(obj, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=UTF-8", "Cache-Control": "no-store", ...extraHeaders },
  });
}

function emBase(env) {
  const custom = String(env.RESMI_BASE_URL || "").trim().replace(/\/+$/, "");
  return /^https:\/\//i.test(custom) ? custom : EMETERAI_BASE_URL;
}

function emAuth(request, env) {
  const presented = String(request.headers.get(EMETERAI_KEY_HEADER) || "").trim();
  if (!presented) return { error: "Header " + EMETERAI_KEY_HEADER + " wajib diisi.", status: 403 };
  // Kunci test dicek LEBIH DULU agar kunci admin test tidak pernah jatuh ke cabang live.
  if (env.RESMI_TEST_GATEWAY_KEY && presented === String(env.RESMI_TEST_GATEWAY_KEY)) {
    const apiKey = String(env.RESMI_API_KEY_TEST || "").trim();
    if (!apiKey.startsWith("dk_test_")) {
      return { error: "RESMI_API_KEY_TEST belum diisi dengan kunci dk_test_ di Worker (wrangler secret put).", status: 503, name: "WORKER_UNCONFIGURED" };
    }
    return { mode: "test", apiKey };
  }
  if (env.RESMI_GATEWAY_KEY && presented === String(env.RESMI_GATEWAY_KEY)) {
    const apiKey = String(env.RESMI_API_KEY_LIVE || "").trim();
    if (!apiKey.startsWith("dk_live_")) {
      return { error: "RESMI_API_KEY_LIVE belum diisi dengan kunci dk_live_ di Worker (wrangler secret put).", status: 503, name: "WORKER_UNCONFIGURED" };
    }
    return { mode: "live", apiKey };
  }
  return { error: "Kunci gateway e-Meterai tidak valid (X-Emeterai-Gateway-Key).", status: 403 };
}

/** Panggil REST Resmi.ID dengan Authorization: Bearer <kunci mode>. */
async function emFetch(auth, env, path, options = {}) {
  const headers = { Accept: "application/json", Authorization: "Bearer " + auth.apiKey, ...(options.headers || {}) };
  let res;
  try {
    res = await fetch(emBase(env) + path, { method: options.method || "GET", headers, body: options.body });
  } catch (err) {
    return { success: false, http: 502, code: "NETWORK", message: "Tidak bisa menghubungi Resmi.ID (" + (err && err.message ? err.message : "network") + ")." };
  }
  if (options.binary && res.ok) return { success: true, http: res.status, raw: res };
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch (_) { parsed = null; }
  const data = parsed && typeof parsed === "object" ? parsed : {};
  if (res.ok) return { success: true, http: res.status, data: data.data || {}, replay: !!data.replay };
  const err = data.error && typeof data.error === "object" ? data.error : {};
  return {
    success: false,
    http: res.status,
    code: String(err.code || "HTTP_" + res.status),
    message: String(err.message || "Resmi.ID menolak permintaan (HTTP " + res.status + ").").slice(0, 300),
  };
}

function emOut(result, extra = {}) {
  if (result.success) return emJson({ success: true, http: result.http || 200, ...result, ...extra });
  const status = Number(result.http || 502);
  return emJson(
    { success: false, http: status, code: result.code || "", message: result.message || "Permintaan e-Meterai gagal.", ...extra },
    status >= 400 && status < 600 ? status : 502,
  );
}

function emBytesToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  }
  return btoa(bin);
}

function emDelay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Terima multipart dari PHP, validasi PDF, lalu teruskan ke POST /emeterai. */
async function emSubmit(auth, env, request) {
  let form;
  try {
    form = await request.formData();
  } catch (_) {
    return { success: false, http: 400, code: "file_required", message: "Body multipart/form-data wajib diisi." };
  }
  const file = form.get("file");
  if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
    return { success: false, http: 422, code: "file_required", message: "Field file (PDF) wajib diisi." };
  }
  const pdfBuf = await file.arrayBuffer();
  if (!pdfBuf.byteLength) return { success: false, http: 422, code: "invalid_pdf", message: "Berkas PDF kosong." };
  if (pdfBuf.byteLength > MAX_PDF_BYTES) return { success: false, http: 413, code: "file_too_large", message: "PDF maksimal 25 MB." };
  const head = new TextDecoder().decode(new Uint8Array(pdfBuf, 0, Math.min(5, pdfBuf.byteLength)));
  if (!head.startsWith("%PDF-")) return { success: false, http: 422, code: "invalid_pdf", message: "Berkas bukan PDF yang valid." };

  const docType = String(form.get("document_type") || "").trim();
  if (!docType) return { success: false, http: 422, code: "invalid_document_type", message: "document_type wajib diisi (ambil dari GET /emeterai/document-types)." };
  const corner = String(form.get("corner") || "bottom_right").trim();
  if (!CORNERS.has(corner)) return { success: false, http: 422, code: "invalid_position", message: "corner tidak dikenal." };

  const out = new FormData();
  out.append("file", new Blob([pdfBuf], { type: "application/pdf" }), "dokumen.pdf");
  out.append("document_type", docType);
  for (const key of SUBMIT_FIELDS) {
    if (key === "document_type") continue;
    const v = form.get(key);
    if (v !== null && v !== undefined && String(v) !== "") out.append(key, String(v).slice(0, 100));
  }
  if (!out.has("corner")) out.append("corner", corner);

  const docNumber = String(form.get("document_number") || "").trim();
  const externalRef = String(form.get("external_ref") || "").trim();
  const idem = String(request.headers.get("Idempotency-Key") || form.get("idempotency_key") || docNumber || externalRef || "").trim().slice(0, 100);
  const headers = idem ? { "Idempotency-Key": idem } : {};
  return emFetch(auth, env, "/emeterai", { method: "POST", body: out, headers });
}

/** POST /emeterai → polling GET /emeterai/{id} → GET /emeterai/{id}/file. */
async function emStamp(auth, env, payload) {
  const form = new FormData();
  for (const key of ["document_type", "document_number", "page", "corner", "x", "y", "external_ref", "idempotency_key"]) {
    if (payload && payload[key] !== undefined && payload[key] !== null && String(payload[key]) !== "") {
      form.append(key, String(payload[key]));
    }
  }
  const pdfBase64 = String((payload && payload.pdf_base64) || "").trim();
  if (!pdfBase64 || pdfBase64.length > Math.ceil(MAX_PDF_BYTES * 4 / 3) + 64) {
    return { success: false, http: 422, code: "invalid_pdf", message: "pdf_base64 wajib diisi (maks. 25 MB)." };
  }
  const bin = atob(pdfBase64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  form.append("file", new Blob([bytes], { type: "application/pdf" }), "dokumen.pdf");

  const submitReq = new Request("https://emeterai.internal/submit", { method: "POST", body: form });
  const submitted = await emSubmit(auth, env, submitReq);
  if (!submitted.success) return submitted;

  let job = submitted.data;
  const maxPoll = Math.max(1, Math.min(12, Number((payload && payload.max_poll) || 5)));
  const delayMs = Math.max(100, Math.min(10000, Number((payload && payload.delay_ms) || 5000)));
  for (let i = 0; i < maxPoll && (job.status === "queued" || job.status === "processing"); i++) {
    await emDelay(delayMs);
    const polled = await emFetch(auth, env, "/emeterai/" + encodeURIComponent(job.id));
    if (!polled.success) return polled;
    job = polled.data;
  }
  if (job.status === "queued" || job.status === "processing") {
    return { success: true, http: 202, job, pending: true, mode: auth.mode };
  }
  if (job.status !== "stamped") {
    return {
      success: false,
      http: 409,
      code: String((job.error && job.error.code) || "EMETERAI_FAILED"),
      message: String((job.error && job.error.message) || "Pembubuhan e-meterai gagal: " + job.status),
      job,
    };
  }
  const fileRes = await emFetch(auth, env, "/emeterai/" + encodeURIComponent(job.id) + "/file", { binary: true });
  if (!fileRes.success) return fileRes;
  const buf = await fileRes.raw.arrayBuffer();
  return { success: true, http: 200, job, pending: false, mode: auth.mode, pdf_base64: emBytesToBase64(buf), size_bytes: buf.byteLength };
}

/**
 * Endpoint internal PHP: POST /api/emeterai/<op>.
 * Semua operasi (kecuali ping) memerlukan X-Emeterai-Gateway-Key yang cocok.
 */
export async function handleEmeteraiGateway(request, env, url) {
  const op = url.pathname.slice(EMETERAI_PATH.length).replace(/^\//, "");
  if (op === "ping") {
    return emJson({
      success: true,
      worker: true,
      base_url: emBase(env),
      live_key_set: !!env.RESMI_API_KEY_LIVE && String(env.RESMI_API_KEY_LIVE).startsWith("dk_live_"),
      test_key_set: !!env.RESMI_API_KEY_TEST && String(env.RESMI_API_KEY_TEST).startsWith("dk_test_"),
      gateway_key_set: !!env.RESMI_GATEWAY_KEY,
      test_gateway_key_set: !!env.RESMI_TEST_GATEWAY_KEY,
      webhook_secret_set: !!env.RESMI_WEBHOOK_SECRET,
    });
  }
  if (request.method.toUpperCase() !== "POST") return emJson({ success: false, message: "Gunakan POST." }, 405);
  const auth = emAuth(request, env);
  if (auth.error) return emJson({ success: false, http: auth.status, code: auth.name || "FORBIDDEN", message: auth.error }, auth.status);
  const modeInfo = { mode: auth.mode };

  try {
    if (op === "submit") return emOut(await emSubmit(auth, env, request), modeInfo);
    let payload = {};
    try {
      const parsed = await request.json();
      if (parsed && typeof parsed === "object") payload = parsed;
    } catch (_) { payload = {}; }
    if (op === "info") return emOut(await emFetch(auth, env, "/emeterai/info"), modeInfo);
    if (op === "document-types" || op === "document_types") return emOut(await emFetch(auth, env, "/emeterai/document-types"), modeInfo);
    if (op === "status") {
      if (!payload.id) return emJson({ success: false, message: "id wajib diisi." }, 400);
      return emOut(await emFetch(auth, env, "/emeterai/" + encodeURIComponent(String(payload.id))), modeInfo);
    }
    if (op === "file") {
      if (!payload.id) return emJson({ success: false, message: "id wajib diisi." }, 400);
      const res = await emFetch(auth, env, "/emeterai/" + encodeURIComponent(String(payload.id)) + "/file", { binary: true });
      if (!res.success) return emOut(res, modeInfo);
      const buf = await res.raw.arrayBuffer();
      return emOut({ success: true, http: 200, pdf_base64: emBytesToBase64(buf), size_bytes: buf.byteLength }, modeInfo);
    }
    if (op === "stamp") return emOut(await emStamp(auth, env, payload), modeInfo);
    return emJson({ success: false, message: "Operasi e-Meterai tidak dikenal: " + (op || "-") }, 404);
  } catch (err) {
    return emJson({ success: false, http: 502, message: err instanceof Error ? err.message.slice(0, 220) : "Gateway e-Meterai gagal." }, 502);
  }
}

function emHex(bytes) {
  return Array.from(new Uint8Array(bytes)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function emEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length || !a.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Webhook Resmi.ID: X-Resmi-Signature: t=<unix detik>,v1=<hex>
 * v1 = HMAC-SHA256(RESMI_WEBHOOK_SECRET, t + "." + body_mentah).
 * Wajib dihitung dari body mentah, tolak stempel > 5 menit lalu, lalu
 * teruskan ke PHP untuk dicatat secara idempoten berdasarkan data.id.
 */
export async function handleEmeteraiWebhook(request, env, forwardToPhp, blockedUntil = 0) {
  if (new URL(request.url).searchParams.get("probe") === "1") {
    return emJson({
      success: true,
      endpoint: "webhook e-Meterai Resmi.ID",
      url: new URL(request.url).origin + EMETERAI_WEBHOOK_PATH,
      metode: "POST",
      header: "X-Resmi-Signature: t=<unix>,v1=<hex>",
      diteruskan_ke: EMETERAI_WEBHOOK_PHP,
    });
  }
  if (request.method.toUpperCase() !== "POST") return emJson({ success: false, message: "Gunakan POST." }, 405);
  const secret = String(env.RESMI_WEBHOOK_SECRET || "").trim();
  if (!secret) return emJson({ success: false, message: "RESMI_WEBHOOK_SECRET belum diisi di Worker." }, 503);
  if (Date.now() < blockedUntil) {
    return emJson({ success: false, message: "Server asal sedang membatasi request; coba kirim ulang webhook." }, 503, { "Retry-After": "120" });
  }
  const sigHeader = String(request.headers.get("X-Resmi-Signature") || "");
  const parts = Object.fromEntries(sigHeader.split(",").map((p) => p.split("=").map((x) => x.trim())));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || Math.abs(Date.now() / 1000 - t) > 300) {
    return emJson({ success: false, code: "invalid_signature", message: "Stempel waktu webhook tidak valid." }, 400);
  }
  let raw;
  try { raw = await request.arrayBuffer(); } catch (_) { return emJson({ success: false, message: "Body webhook tidak terbaca." }, 400); }
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const prefix = new TextEncoder().encode(String(t) + ".");
  const signed = new Uint8Array(prefix.length + raw.byteLength);
  signed.set(prefix, 0);
  signed.set(new Uint8Array(raw), prefix.length);
  const expected = emHex(await crypto.subtle.sign("HMAC", key, signed));
  if (!emEqualHex(expected, String(parts.v1 || "").toLowerCase())) {
    return emJson({ success: false, code: "invalid_signature", message: "Tanda tangan webhook tidak cocok." }, 400);
  }

  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json",
    [EMETERAI_KEY_HEADER]: String(env.RESMI_GATEWAY_KEY || ""),
  };
  let php = null;
  let status = 502;
  try {
    const result = await forwardToPhp(raw, headers);
    if (result.error) php = { ok: false, detail: result.error };
    else {
      const text = await result.res.text();
      let parsed = null;
      try { parsed = JSON.parse(text); } catch (_) { parsed = null; }
      php = { ...(parsed && typeof parsed === "object" ? parsed : { ok: false, raw: text.slice(0, 300) }), http: result.res.status };
      status = result.res.status >= 200 && result.res.status < 300 && php.ok !== false ? 200 : 500;
    }
  } catch (err) {
    php = { ok: false, detail: err instanceof Error ? err.message.slice(0, 120) : "forward failed" };
  }
  return emJson({ success: status === 200, diterima: true, php }, status);
}
