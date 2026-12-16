# Brand Ambassador — pekerjaan belum selesai

Jangan aktifkan fitur atau jalankan `php-api/brand_ambassador.sql` di produksi sampai
integrasi dan pengujian di bawah selesai. Fungsi role, ledger, withdraw, handler
API, dan halaman sudah disiapkan; perubahan status pesanan belum terhubung ke
ledger. Jalur role dan profil dalam satu transaksi sudah disiapkan tetapi belum
aktif atau teruji end-to-end. API selalu mengembalikan 503, role baru terkunci
melalui `AD_BA_ROLE_READY = false`, dan menu/route masih terkunci lewat konstanta
build. Alur PHP diuji dengan stub dan query SQL diuji di
MariaDB 13 WASM; belum diuji dengan PHP/MySQL hosting atau transaksi bersamaan.

## Keputusan pemilik

- Setiap ambassador aktif mendapat 1% masing-masing dari setiap pesanan sukses di
  root domain sejak role diberikan. Jenis yang termasuk: SMM, nomor/OTP, topup
  game, PPOB, dan agen AI. Deposit dan child panel tidak dihitung.
- Status selesai yang dibatalkan membalikkan komisi; jika sudah dicairkan,
  kekurangan mengurangi komisi berikutnya.
- Role dicabut: tidak ada komisi baru, pencairan ditahan sampai role kembali.
- Withdraw DANA minimal Rp5.000, manual oleh admin, tanpa biaya. Jumlah dikunci
  ketika diajukan; status admin proses dan sukses. Satu request proses per user
  untuk mencegah pengajuan ganda dari tab berbeda.
- Halaman ambassador hanya menampilkan tanggal, nama layanan, harga, dan komisi;
  jangan mengirim identitas atau target pesanan user lain.

## Hal yang harus diintegrasikan

1. Periksa tipe kolom role di hosting dan migrasi dengan aman. Penggantian role
   pada `admin_data.php` harus atomik dengan pembukaan/penutupan periode role,
   mencatat tanggal pemberian, mempertahankan guard admin sendiri, serta mencegah
   role ambassador aktif tanpa ledger yang siap.
2. Catat asal root/child dan jenis pesanan dari konteks server tepercaya saat
   pesanan dibuat. `child_panel_orders` saja tidak cukup untuk mengecualikan
   child: beberapa pencatatan bisa gagal tanpa membatalkan order. Riwayat lama
   tanpa asal pasti tidak boleh diasumsikan root.
3. Ikuti semua jalur perubahan status: `order_status_lib.php`, perubahan admin
   pada `admin_data.php`, `otp.php`, `tokovoucher.php`, dan `agent_lifecycle.php`.
   Pembentukan riwayat ada di `order.php`, `otp.php`, `tokovoucher.php`, dan
   `agent_order.php`. Tandai sukses hanya ketika layanan benar-benar selesai.
4. Status dan ledger harus berubah secara atomik, idempoten, dan tahan retry;
   jika gagal harus ada cara rekonsiliasi tanpa kehilangan komisi atau menambah
   saldo dua kali. Catat pembalikan sebagai entri baru, bukan menghapus sejarah.
   Uji juga pesanan yang statusnya diubah kembali oleh admin.
5. Serialkan perubahan role, perubahan komisi, dan withdraw menggunakan strategi
   penguncian konsisten yang kompatibel dengan alur saldo dan refund yang ada.
   Validasi role dan jumlah saldo di server di dalam transaksi yang sama; lindungi
   permintaan ganda dan balapan antar-tab. Riwayat pesanan rutin dihapus setelah
   satu tahun, sehingga ledger dan snapshot tidak boleh bergantung pada baris itu.
6. Buat API berbatas akses untuk ambassador aktif dan admin utama, halaman serta
   menu yang diminta, input nomor DANA, dan perubahan status manual dengan audit.
   Pencabutan role harus menghentikan pencairan baru tanpa menghapus request lama.
7. Uji dengan MySQL/InnoDB dan transaksi bersamaan: beberapa ambassador, semua
   jenis pesanan, child panel, retry, callback ganda, refund setelah withdraw,
   pergantian role, request ganda, otorisasi, dan status sukses yang diubah ulang.
   Uji UI desktop/mobile, build, dan regresi. Verifikasi deploy PHP serta migrasi
   dan jangan menganggap transfer DANA otomatis.

`brand_ambassador_money.php` menyimpan 1% secara tepat dalam satuan Rp0,0001;
withdraw tetap dalam rupiah utuh. `brand_ambassador_lib.php` menyediakan operasi
terisolasi: periode role, reservasi dan penyelesaian withdraw, penanda asal, dan
sinkron ledger. Seluruh pemanggil status/role harus memperoleh mutex SEBELUM lock
lain, dalam transaksi yang sama; jangan memanggil helper setelah commit. Retry
withdraw memakai kunci request acak yang tetap sama saat retry, dan saldo negatif
akibat pembalikan menahan penyelesaian request yang belum dibayar. Admin perlu
memeriksa kelayakan terbaru sebelum mentransfer manual; API harus mengembalikan
alasan bila saldo sudah tidak mencukupi. Tes stub tidak membuktikan keamanan DB.
Asal child harus diverifikasi dari mekanisme yang tepercaya; header tenant yang
dapat dipalsukan atau dihilangkan tidak boleh menjadi bukti tunggal asal root.
`cp_request_host()` menerima header atau parameter permintaan, sementara Worker
app meneruskan header non-hop ke origin. Akses langsung ke origin juga harus
masuk dalam model ancaman. Belum ada bukti origin root yang tepercaya; jangan
hubungkan helper ledger hanya berdasarkan tidak adanya metadata child.

Pemeriksaan awal skema menolak tabel non-InnoDB dan kolom role yang tidak dapat
menampung nilai ambassador. Pemeriksaan ini bukan verifikasi lengkap migrasi,
indeks, atau integritas data di hosting. Jalur admin yang disiapkan memakai mutex
untuk perubahan role dan menyimpan profil dalam transaksi yang sama; hasil stub
rollback dan SQL MariaDB WASM tidak membuktikan endpoint admin, lingkungan
hosting, maupun perilaku transaksi bersamaan. Flag tetap harus nonaktif.

Tes lokal: `php scripts/test-brand-ambassador-money.php`,
`php scripts/test-brand-ambassador-lib.php`,
`php scripts/test-brand-ambassador-ledger.php`,
`node scripts/test-brand-ambassador-ui.mjs` (perlu jsdom untuk UI),
`node scripts/test-brand-ambassador-browser.mjs` (perlu build dan Playwright),
serta `BA_MARIADB_MODULE=/path/lite4mariadb/dist/index.mjs node scripts/test-brand-ambassador-sql.mjs`
untuk query MariaDB WASM. Uji ini belum mencakup PHP/MySQL live atau konkurensi.
