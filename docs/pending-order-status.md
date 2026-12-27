# Status khusus pesanan berslug PENDING + refund otomatis

## Fungsi baru (additive)
- `php-api/pending_order_lib.php` → `pm_order_action($conn, $rowId, $status, $adminId)` hanya menerima baris `riwayat_pesanan` dengan `order_id` mengandung `PENDING-` (`PENDING-<unix>-<uid>-<rand>`, `V1-PENDING-…`, `S2/S3/S4-PENDING-…`) dan status saat ini `pending` / `proses`.
- Target status: `'proses'` atau `'batal'` (menerima juga `cenceled` / `cancelled` / `cancel`).
- Jika target `'batal'`: saldo user di-refund **tepat sebesar `riwayat_pesanan.price`** (nominal yang dipakai saat memesan layanan tersebut), bukan harga katalog saat ini.
- Idempoten: tabel baru `pending_order_refunds` (dibuat otomatis, `UNIQUE order_row_id`) + `SELECT … FOR UPDATE` + transaksi InnoDB → klik berulang / request bersamaan tidak bisa refund dua kali. Refund **tidak** ditulis ke `admin_balance_log` agar tidak mengubah statistik Deposit admin.
- `php-api/pending_order.php` → endpoint POST admin-only `{token, id, status}`.
- UI: di **Data Pesanan**, baris dengan ID `PENDING-` mendapat tombol tambahan (ikon pengaturan) → modal *"Status pesanan PENDING"* dengan **Tandai Diproses** dan **Batalkan & Refund \<nominal\>**.
- `admin_data.php` / action `order_status` lama **tidak diubah** (tetap tanpa perubahan saldo); `osx_sync_order` tetap melewati slug PENDING.

## Deploy
1. Upload `php-api/pending_order_lib.php` dan `php-api/pending_order.php` ke `/api` (satu folder dengan `configdb.php`).
2. Upload ulang `dist/` (frontend Data Pesanan).
3. Tabel `pending_order_refunds` dibuat otomatis pada pemanggilan pertama; tidak perlu migrasi manual.

## Uji
`node scripts/test-pending-order.mjs` PASS; php-parser PASS; `npm run build` PASS.
