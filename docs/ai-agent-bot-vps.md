# Alur Baru Agen AI: Website ↔ Bot `hsin-master` di VPS Luar

## Arsitektur

```
Browser (/sewa-agen-ai)
   │ orderAgent({tier, months, config})
   ▼
https://boosteryuk.com/api/agent_order.php  ── potong saldo, simpan riwayat
   │ POST /session  { orderId, email, config, phone, paket }
   │ header x-agent-token
   ▼
Cloudflare Tunnel (mis. https://wa-origin.boosteryuk.com)
   ▼
VPS BOT: bot/server.js  (127.0.0.1:8787)
   │ untuk tiap order: buat folder sesi + config.json milik user
   │ spawn `node hsin.js` dengan cwd = folder sesi itu
   ▼
bot/hsin-master/hsin.js  → baca ./config.json & ./database/session/session.db
```

Kode pairing dari stdout bot (`logger.pairingCode`) ditangkap `bot/server.js`, lalu
`php-api/agent.php?action=status` mengirimkannya ke email user (sekali per kode, idempoten)
dan halaman pairing juga menampilkan kode tersebut.

**Otomatisasi status & refund (tanpa perlu user membuka halaman):**
set `AGENT_WEBHOOK_URL=https://boosteryuk.com/api/agent_webhook.php` di VPS bot.
- Saat `STATUS : CONNECTED` → VPS POST `linked` ke `agent_webhook.php` → order langsung `selesai`.
- Saat batas 10 menit pairing habis (termasuk belum pernah mendapat kode pairing) → VPS POST
  `expired` ke `agent_webhook.php` → order `batal` + saldo di-refund otomatis.
- Webhook memakai `x-agent-token` yang sama dengan token VPS↔PHP dan idempoten.
- Sebagai cadangan bila webhook gagal / VPS restart, `agent_lifecycle.php` juga melakukan
  sinkron & refund saat status dibuka (`agent.php?action=status`, `my_agents.php`).

## Isolasi sesi & `config.json` per user

Setiap order membuat folder `<SESSIONS_DIR>/<orderId>/`:

| Isi | Keterangan |
|---|---|
| `config.json` | **Salinan persis** konfigurasi hasil form order user (`botName`, `ownerName`, `botVersion`, `ownerNumbers`, `stickerData`, `channelID`, `prefix`, `kyyzz`, `messages`), chmod 600 |
| `hsin.js`, `handler.js`, `utils/`, `plugins/`, `media/`, `node_modules/`, `package.json` | Symlink ke `BOT_DIR/hsin-master` (tidak menduplikasi source/dependensi) |
| `database/session/` | Folder SQLite **nyata** & terisolasi (creds WhatsApp, kontak, pesan) |
| `state.json` | Status terakhir + `info` (dipakai saat server.js restart), chmod 600 |

Karena `utils/myfunction.js` membaca `./config.json` dan `utils/store.js` membaca
`./database/session/session.db` relatif ke `process.cwd()`, tiap proses bot memakai
config dan nomor WhatsApp milik ordernya masing-masing — tanpa mengubah source bot.

## Langkah di VPS BOT (yang berisi `bot/hsin-master`)

Ganti `/opt/hsin` dengan folder tempat kamu menaruh bot, dan
`wa-origin.boosteryuk.com` dengan subdomain tunnel pilihanmu.

### 1. Siapkan dependensi bot
```bash
sudo apt update && sudo apt install -y nodejs npm cloudflared
# Pastikan Node >= 20 (node -v)
mkdir -p /opt/hsin
cd /opt/hsin
# Upload/ekstrak isi bot/hsin-master ke /opt/hsin/hsin-master
cd /opt/hsin/hsin-master
npm install          # butuh better-sqlite3, @shirokocode/shiroko-baileys, ffmpeg-static, dll.
node -e "console.log('bot OK')"
```

### 2. Pasang file penghubung `bot/server.js`
```bash
# Upload repo ini → bot/server.js ke /opt/hsin/server.js (SATU LEVEL di atas hsin-master)
cat > /opt/hsin/server-config.json <<'EOF'
{"token": "GANTI_DENGAN_TOKEN_RAHASIA_PANJANG"}
EOF
chmod 600 /opt/hsin/server-config.json
```
Token yang sama nantinya diisi di `agent_config.php` di hosting website.

Opsional (bila path berbeda):
```bash
export BOT_DIR=/opt/hsin/hsin-master
export AGENT_SESSIONS_DIR=/opt/hsin/sessions
export AGENT_PAIR_TIMEOUT_MIN=10
export AGENT_PORT=8787
export AGENT_WEBHOOK_URL=https://boosteryuk.com/api/agent_webhook.php
```

### 3. Jalankan connector dengan pm2
```bash
npm install -g pm2
pm2 start /opt/hsin/server.js --name agent-connector
pm2 save && pm2 startup   # ikuti perintah yang ditampilkan agar auto-start saat reboot
pm2 logs agent-connector
```
`server.js` hanya mendengar di `127.0.0.1:8787` — **tidak perlu membuka port 8787 di firewall**.
Cek lokal:
```bash
curl -s http://127.0.0.1:8787/health
# {"ok":true,"up":true,"pairTimeoutMin":10}
```

### 4. Hubungkan ke Cloudflare Tunnel

**Opsi A — CLI `cloudflared` (direkomendasikan):**
```bash
cloudflared tunnel login
cloudflared tunnel create wa-origin-bot
cloudflared tunnel route dns wa-origin-bot wa-origin.boosteryuk.com
mkdir -p /root/.cloudflared
cat > /root/.cloudflared/config.yml <<'EOF'
tunnel: <UUID_TUNNEL>
credentials-file: /root/.cloudflared/<UUID_TUNNEL>.json
ingress:
  - hostname: wa-origin.boosteryuk.com
    service: http://127.0.0.1:8787
  - service: http_status:404
EOF
cloudflared tunnel --config /root/.cloudflared/config.yml run wa-origin-bot &
# atau jadikan service:
cloudflared service install && systemctl enable --now cloudflared
```
> Bila subdomain `wa-origin.boosteryuk.com` masih dipakai VPS lama (NexSpace),
> buat subdomain baru mis. `bot-origin.boosteryuk.com` dan isi `bot_origin` di
> `agent_config.php` agar NexSpace tidak terganggu.

**Opsi B — Dashboard Cloudflare Zero Trust:**
`Networks → Tunnels → Create a tunnel → Install connector → Public Hostname`
- Subdomain: `wa-origin`, Domain: `boosteryuk.com`
- Service: **HTTP**, URL: `127.0.0.1:8787`

### 5. Verifikasi dari luar VPS
```bash
curl -s https://wa-origin.boosteryuk.com/health
# {"ok":true,"up":true,"pairTimeoutMin":10}
curl -s -H "x-agent-token: TOKEN_RAHASIA" https://wa-origin.boosteryuk.com/session/CEK
# 404 {"ok":false,"message":"Sesi tidak ditemukan"}  → token & route benar
```

## Langkah di hosting website (folder `/api`)

Upload file PHP terbaru ke `/api` (satu folder dengan `configdb.php`):

| File | Fungsi |
|---|---|
| `agent_vps.php` | **BARU** — kredensial + klien HTTP bersama ke VPS bot |
| `agent_order.php` | Kirim `config` ke `POST /session`, potong saldo atomik, refund bila gagal |
| `agent.php` | Proxy `status`/`resend`/`config`/`stop`/`restart` + kirim email kode pairing |
| `agent_webhook.php` | **BARU** — callback VPS `linked` → `selesai`, `expired` → `batal` + refund otomatis |
| `agent_lifecycle.php` | Sinkron `linked` → `selesai`, `expired` / timeout tanpa tautan → `batal` + refund |
| `agent_reminder.php` | Email kode pairing (`agent_pairing_mail`) + pengingat jatuh tempo |
| `my_agents.php` | Daftar agen dengan konfigurasi bot per user |

Isi `/api/agent_config.php` (jangan di-commit — sudah ada di `.gitignore` bila dibuat sebagai rahasia hosting):
```php
<?php return [
  'bot_origin' => 'https://wa-origin.boosteryuk.com', // URL tunnel VPS bot
  'origin'     => 'https://wa-origin.boosteryuk.com', // fallback
  'token'      => 'GANTI_DENGAN_TOKEN_RAHASIA_PANJANG', // sama dengan server-config.json
  'resend_key' => 're_...', // opsional; bila kosong pakai worker email
];
```
Pastikan pengiriman email aktif: isi `resend_key` di `agent_config.php` atau env
`RESEND_API_KEY`, atau pastikan worker `https://boosteryuk.boosteryukid.workers.dev/api/email/send`
bisa dipanggil. Kode pairing juga tampil langsung di halaman pairing sebagai cadangan.

## Endpoint `bot/server.js`

| Method & path | Body / hasil |
|---|---|
| `GET /health` | `{ok, up, pairTimeoutMin}` (tanpa token) |
| `POST /session` | `{orderId, email, config, pairingMethod?: 'code'|'qr', phone?, paket?}` → buat sesi + `config.json` + spawn bot |
| `GET /session/:id` | `{ok, status, hasCode, code, qr, pairingMethod, phone, botJid, expiresAt, remainingSec, log}` |

**Metode pairing** (dipilih di form order website, tidak masuk `config.json` bot):
- `'code'` (bawaan): connector menjawab `[1]` + `ownerNumbers[0]` ke prompt `hsin.js`; kode pairing dikirim ke email & ditampilkan di website.
- `'qr'`: connector menjawab `[2]`; matriks QR dari stdout bot ditangkap sebagai `qr` dan ditampilkan di halaman pairing untuk discan di WhatsApp.
| `POST /session/:id/resend` | Hapus creds lama, spawn ulang, kode pairing baru |
| `GET /session/:id/config` | `{config, hasApiKey, status}` — `kyyzz.apikey` disamarkan `__KEEP__` untuk prefill form edit |
| `POST /session/:id/config` | `{config}` → perbarui `config.json` sesi (`__KEEP__` mempertahankan apikey lama; restart untuk efek penuh) |
| `POST /session/:id/stop` | Hentikan bot, kredensial WhatsApp & `config.json` tetap tersimpan |
| `POST /session/:id/restart` | Jalankan ulang bot dari `config.json` & kredensial tersimpan (tanpa pairing ulang bila sudah tertaut) |
| `DELETE /session/:id` | Hentikan bot & hapus folder sesi |

Di halaman **Agen AI Saya**, agen dengan status `selesai` memiliki tombol **Edit config.json**,
**Stop Bot**, dan **Restart Bot**. Form edit diisi dari konfigurasi saat order; kunci API tidak
pernah dikirim ke browser — jika dikosongkan, kunci lama di VPS tetap dipakai.

Semua endpoint kecuali `/health` wajib header `x-agent-token`.

## Catatan migrasi dari VPS lama

- `vps-nexspace/server.js` adalah connector **lama** (menjalankan `index.js` di VPS lama
  dan endpoint NexSpace). Setelah `bot_origin`/`origin` diarahkan ke tunnel VPS bot baru,
  order Agen AI **tidak lagi** memanggil VPS lama. NexSpace tetap bisa memakai tunnel lama
  selama `origin` NexSpace tidak diubah.
- `bot/server.js` tidak mengubah source `bot/hsin-master`; cukup taruh di folder induknya.

## Troubleshooting

| Gejala | Penyebab & solusi |
|---|---|
| Order balas **HTTP 500** | **Bukan masalah tunnel** (tunnel mati hanya menghasilkan 502/530 + saldo kembali). Buka `https://boosteryuk.com/api/agent.php?action=ping`: bila `ok:true` berarti PHP↔tunnel↔`bot/server.js` sudah tersambung, jadi 500 berasal dari PHP/hosting. Penyebab paling sering: **`agent_vps.php` belum di-upload ke `/api`**, `agent_config.php` belum ada, atau `INSERT riwayat_pesanan` gagal (kolom `detail`/`order_type` belum ada). Setelah upload ulang `agent_order.php` terbaru, pesan error asli akan tampil di halaman order |
| `agent.php?action=ping` → `ok:false`, `http:0` / `error` | Cek `bot_origin`/`origin` & `token` di `agent_config.php`, lalu verifikasi `curl https://<subdomain>/health` dari luar VPS |
| `Cloudflare 530` / order gagal + saldo kembali | Tunnel belum aktif. Cek `cloudflared tunnel list`, `pm2 logs agent-connector`, dan DNS route |
| `VPS HTTP 502 / 504` | Tunnel aktif tapi `server.js` mati. Cek `pm2 status`, `curl http://127.0.0.1:8787/health` |
| `Token tidak valid` (401) | `AGENT_TOKEN`/`server-config.json` di VPS ≠ `token` di `agent_config.php` |
| `Bot tidak ditemukan di .../hsin.js` | `BOT_DIR` salah; set env `BOT_DIR` ke folder `hsin-master` |
| Kode pairing tidak sampai email | Cek `resend_key` / worker email di hosting; kode tetap tampil di halaman pairing & log VPS |
| Bot tidak menerima config baru | Pastikan bot dijalankan dengan `cwd` folder sesi (connector melakukan itu); untuk perubahan live pakai `POST /session/:id/config` lalu restart sesi |
| Status `linked` tapi order belum `selesai` | `agent_webhook.php` / `agent_lifecycle.php` belum di-upload; refresh halaman Agen AI Saya memicu sinkron ulang |
| Waktu pairing habis tapi saldo belum kembali | Cek `AGENT_WEBHOOK_URL` di VPS & upload `agent_webhook.php` ke `/api`; sinkron cadangan tetap berjalan saat buka `agent.php?action=status` / Agen AI Saya |
| Tombol Stop/Restart/Edit config.json tidak ada | `my_agents.php` & `agent.php` terbaru belum di-upload, atau `bot_status` VPS tidak terbaca (cek `agent.php?action=ping`) |
