# Server 1 — jalur katalog layanan (`services.php`)

## Masalah yang diperbaiki

Halaman **Buat Pesanan** (`/layanan`) dan **Overview** memuat daftar layanan Server 1 lewat
`POST /api/services.php` (`src/supabase.ts` → `ENDPOINTS.services`), tetapi berkas itu
**tidak pernah ada di repo** — hanya hidup di hosting. Server 2/3/4 sudah punya berkas
katalognya sendiri di repo (`naizop_services.php`, `medanpedia_services.php`,
`smmgen_services.php`).

Akibatnya, begitu folder `/api` di hosting diganti atau diunggah ulang dari repo, jalur
katalog Server 1 hilang: endpoint membalas 404/HTML, `invokeProxy` menolak dengan
`Server balas HTML bukan JSON. Cek .../services.php`, dan Overview hanya menampilkan
`Layanan belum tersedia.` tanpa sebab.

## Yang ditambah

`php-api/services.php` (baru, ikut di-commit) — proxy katalog Server 1:

1. Baca `config.php` di folder yang sama (`$API_ID`, `$API_KEY`, `$BASE_URL`) — kontrak yang
   sama dengan `order.php` dan `order_price.php`. **Tidak butuh MySQL.**
2. Cache 10 menit di `services_list_cache.json`. **Bukan** `services_cache.json`: berkas itu
   milik `order_price.php` dan isinya peta `id → tarif`, jadi tidak boleh tertimpa.
3. Bila provider gagal/timeout tetapi cache lama ada, cache lama tetap dikirim dengan
   `stale:true` supaya UI tidak kosong.
4. Balasan sukses: `{ok:true, server:1, count:N, cached:bool, stale:bool, note:string|null, services:[...]}` —
   `note` terisi hanya saat memakai cache basi (sebab provider tidak dipakai, untuk diagnosa) —
   tarif apa adanya (per 1000), markup web/Plus/panel tetap dihitung frontend
   (`servicesApi.ts`) dan dihitung ulang di server oleh `order_price.php` saat order.
5. Balasan gagal selalu JSON + HTTP `503` dengan `message` yang menyebut sebabnya
   (`config.php tidak ada`, `Konfigurasi Server 1 belum lengkap`, `provider tidak menjawab`,
   `balasan provider bukan JSON`, `daftar layanan kosong dari provider: ...`).
   API key provider tidak pernah ikut dikirim ke browser.

## Perubahan frontend (sempit, hanya jalur ini)

| berkas | perubahan |
| --- | --- |
| `src/supabase.ts` | payload `action:'services'` ikut mengirim `server` (default 1) dan `id` (`''` = minta semua). Endpoint Server 1/2/3/4 tidak berubah. |
| `src/services/servicesApi.ts` | pesan gagal dari endpoint dibaca dari `msg` **atau** `message` **atau** `error` — sebelumnya hanya `msg`, jadi sebab asli tertelan jadi `Daftar layanan tidak tersedia.` |
| `src/pages/OverviewPage.tsx` | kegagalan API ditampilkan apa adanya (`data-layanan-gagal`) + tombol **Muat ulang** (`data-muat-ulang-layanan`) yang memanggil ulang `fetchServices()`; `Layanan belum tersedia.` hanya muncul bila API sukses tetapi daftar kosong. |

Perilaku lain (gabungan layanan Server 3 ber-prefix `M3:` ke daftar Server 1, filter emoji
banned, `closedServers`, harga & markup) tidak diubah.

## Deploy

1. Upload `php-api/services.php` ke `/api/` (satu folder dengan `config.php`).
2. Pastikan folder `/api/` boleh ditulis proses PHP (untuk `services_list_cache.json`).
   Bila tidak bisa ditulis, endpoint tetap jalan — hanya tanpa cache.
3. Upload `dist/` seperti biasa (perubahan frontend).

## Cek cepat

| URL | hasil yang diharapkan |
| --- | --- |
| `/api/services.php?probe=1` | `{"ok":true,"probe":true,"config":{"endpoint":".../services","api_id":...,"api_key":"terisi (N karakter)"},"cache":{...}}` — tanpa mengirim daftar layanan |
| `/api/services.php?refresh=1` | ambil ulang dari provider, cache ditimpa |
| `/api/services.php?id=101` | hanya layanan dengan id itu |
| `POST /api/services.php` `{"token":"...","server":1,"id":""}` | `{ok:true,...,services:[...]}` |
| `POST /api/services.php` `{"token":"...","server":2}` | `400` + petunjuk endpoint server yang benar |

## Uji otomatis

- `scripts/test-server1-services.mjs` — kontrak `services.php` (parse PHP, cache, pesan
  gagal, tanpa bocor key) + jalur frontend (endpoint, payload `server:1`, penerusan pesan
  gagal, rute Server 2/4 tidak berubah).
- `scripts/test-overview-server1.mjs` — render halaman Overview (jsdom): pesan gagal tampil,
  tombol Muat ulang memanggil ulang API, daftar rekomendasi terisi setelah sukses.
- `scripts/test-naizop.mjs` — diperbarui ke struktur sekarang (Server 1 + gabungan Server 3,
  pemilih server `1 | 2 | 4`), bukan mengembalikan kode lama.
