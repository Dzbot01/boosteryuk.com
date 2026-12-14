# Brand Ambassador — pekerjaan belum selesai

Jangan aktifkan fitur atau jalankan `php-api/brand_ambassador.sql` di produksi sampai
integrasi dan pengujian di bawah selesai. Skema dan fungsi hitung saat ini belum
terhubung ke role, pesanan, saldo, withdraw, API, atau halaman.

## Keputusan pemilik

- Setiap ambassador aktif mendapat 1% masing-masing dari setiap pesanan sukses di
  root domain sejak role diberikan. Jenis yang termasuk: SMM, nomor/OTP, topup
  game, PPOB, dan agen AI. Deposit dan child panel tidak dihitung.
- Status selesai yang dibatalkan membalikkan komisi; jika sudah dicairkan,
  kekurangan mengurangi komisi berikutnya.
- Role dicabut: tidak ada komisi baru, pencairan ditahan sampai role kembali.
- Withdraw DANA minimal Rp5.000, manual oleh admin, tanpa biaya. Jumlah dikunci
  ketika diajukan; status admin proses dan sukses.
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
withdraw tetap dalam rupiah utuh. Tesnya tidak membuktikan keamanan integrasi DB.
