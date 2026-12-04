# Asisten AI layanan SMM

Asisten pada `/layanan` menggunakan katalog server yang dipilih di formulir. Jawaban dikirim bertahap melalui OpenRouter model `baidu/ernie-5.5-flash-preview:free`; pesan percakapan dan sebagian data katalog dikirim ke penyedia. Jangan memasukkan kata sandi atau informasi rahasia. Daftar untuk percakapan adalah maksimal 18 layanan yang cocok, bukan seluruh katalog. Perbandingan menggunakan tepat dua layanan yang dipilih pada server aktif. AI bisa salah; harga, syarat dan ketersediaan harus diperiksa lagi pada formulir. Tombol Pesan hanya memilih layanan, bukan membuat pesanan atau melewati konfirmasi.

## Pemasangan

1. Simpan API key OpenRouter sebagai **secret** bernama `OPENROUTER_API_KEY` di Cloudflare Worker `boosteryuk-com`, environment produksi. Gunakan Cloudflare Dashboard → Workers & Pages → Worker → Settings → Variables and Secrets → Add → Secret. Jangan menaruh key di frontend, file repository, chat, atau variabel Vite. Key tidak disertakan dalam repo.
2. Deploy Worker bersama `worker/smm-ai.js` dan `wrangler.jsonc` serta deploy UI. Periksa domain `app.boosteryuk.com` mengarah ke Worker dan route `/api/smm-ai` aktif. Untuk environment preview, secret harus dikonfigurasi secara terpisah bila ingin mencoba AI. Jika belum dikonfigurasi, UI memakai bantuan lama/fallback.
3. Pastikan `SMM_AI_RATE_LIMIT` tersedia pada deployment. Namespace `43821761` harus unik di akun Cloudflare; jika dipakai Worker lain, ganti ID di `wrangler.jsonc` dengan integer unik. Pembatasan 12 permintaan/menit per IP bersifat perkiraan dan per lokasi Cloudflare, bukan kuota global. Endpoint sengaja dapat dipakai pengunjung tanpa login; batasi lebih lanjut dengan WAF/rate limit Cloudflare dan pantau penggunaan OpenRouter untuk mengurangi penyalahgunaan. Worker gagal tertutup bila binding atau IP tidak ada.
4. Uji di web utama, child panel, dan perangkat Android dengan secret aktif: kirim pesan, pastikan jawaban streaming, lanjutkan percakapan, bandingkan dua layanan, dan periksa pilihan di formulir. Coba juga tanpa secret dan ketika upstream gagal. Streaming native pada WebView perlu diuji di perangkat fisik.

Worker tidak menyimpan percakapan. Pengiriman percakapan dan konteks katalog ke pihak ketiga tunduk pada kebijakan penyedia; jangan gunakan AI sebagai sumber harga final. Bila model free tidak tersedia, rate-limited, jaringan putus, atau respons tidak lengkap, bantuan bawaan tetap tersedia dan tidak ada pilihan perbandingan palsu.

## Diagnostik error

Chat menampilkan sumber error secara umum dan status HTTP Worker atau status asli penyedia jika tersedia, beserta pesan error terstruktur dari server. Nama penyedia disamarkan di teks asisten yang ditampilkan, termasuk error; data percakapan tetap dikirim dan disimpan seperti semula. Pada error SSE, pesan dan kode provider diteruskan bila ada. API key, bearer token dan parameter URL disamarkan; HTML, metadata mentah dan body yang terlalu besar tidak ditampilkan. Error jaringan/CORS yang tidak mengembalikan respons hanya bisa dilaporkan sebagai gangguan koneksi; browser tidak menyediakan status asli untuk kasus tersebut. Pesan lama tetap menjadi fallback.

Status Worker 503 yang menyebut kunci API AI berarti secret `OPENROUTER_API_KEY` belum tersedia pada environment Worker yang melayani permintaan. Pesan binding `SMM_AI_RATE_LIMIT` berarti konfigurasi pembatas perlu diperiksa. Status OpenRouter 401/402/429 atau error model adalah jawaban provider; periksa status akun, key, kuota dan ketersediaan model di dashboard OpenRouter tanpa membagikan key. Lakukan uji nyata setelah secret dan Worker dipasang; tes lokal memakai respons tiruan.

## Batas output dan reasoning

Batas output permintaan sekarang 16.384 token, termasuk token reasoning dan teks jawaban, karena limit 1.200 sebelumnya dapat habis sebelum model menjawab. Reasoning tetap aktif dan jawaban tetap streaming. Waktu tunggu koneksi ke OpenRouter maksimal 180 detik. Batas yang lebih besar meningkatkan kemungkinan jawaban selesai, tetapi tidak menjamin model atau provider selalu berhasil dan dapat meningkatkan durasi serta pemakaian kuota.

Reasoning lengkap dipertahankan untuk kelanjutan percakapan selama muat dalam batas 120 KiB; jika melebihi batas, metadata tersebut dibuang seluruhnya, bukan dipotong, sehingga tidak menggagalkan jawaban. Riwayat dibatasi ke pasangan percakapan terbaru dan ukuran request dibatasi di Worker. Bila provider memerlukan reasoning yang terlalu besar untuk dibawa kembali, permintaan berikutnya tetap dapat gagal dan detail error akan ditampilkan. Jika jawaban terlihat tetapi terpotong oleh batas token atau panjang tampilan, teksnya tetap ditampilkan dengan peringatan; hasil perbandingan yang terpotong tidak dapat dipesan dan tidak dimasukkan ke riwayat. Jika tidak ada teks, fallback tetap dipakai.

## Pengetahuan dan aturan admin

Admin root dapat mengisi pengetahuan, larangan, dan kewajiban di **Admin Panel → Pengaturan Website → Pengetahuan dan aturan AI layanan**. Setiap kolom maksimal 4.000 karakter dan boleh dikosongkan. Pengaturan berlaku untuk AI pemesanan SMM, termasuk akses dari child panel; bukan untuk Agen AI sewaan. Isinya **publik** dan dikirim ke OpenRouter, jadi jangan masukkan kunci, kata sandi, atau data pribadi. Arahan melengkapi, bukan menggantikan aturan keamanan dasar; model tetap dapat keliru dan aturan prompt bukan jaminan teknis. Data katalog tetap menjadi sumber detail layanan dan pemesanan tetap memerlukan konfirmasi pengguna.

Upload `php-api/site_settings.php` terbaru ke `/api/site_settings.php` **sebelum** menerapkan Worker dan frontend baru. Pastikan `GET /api/site_settings.php?ai=1` mengembalikan objek `aiKnowledge` dengan tiga kolom teks, lalu deploy Worker dan frontend. Worker memuat pengaturan dari origin melalui proxy dan cache sampai 45 detik, bukan dari input browser; jika pembacaan gagal, AI memakai fallback agar aturan admin tidak diam-diam dilewati. Setelah deploy, simpan pengaturan admin dan uji setelah cache kedaluwarsa. Tidak perlu menyimpan secret OpenRouter di pengaturan ini.


### Pembatasan 429
Worker mencoba ulang maksimal dua kali hanya untuk respons HTTP 429 sebelum streaming dimulai, dengan jeda singkat dan acak. Jika `Retry-After` lebih dari tiga detik atau tidak valid, Worker tidak mencoba ulang. Error 429 setelah stream dimulai tidak diulang agar jawaban tidak duplikat. Batas Worker sendiri tetap berlaku. Jika masalah berlanjut, admin perlu memeriksa kuota atau batas akun/model di penyedia; retry tidak dapat menambah kuota. Deploy Worker diperlukan untuk perubahan ini.
