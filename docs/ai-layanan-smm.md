# Asisten AI layanan SMM

Asisten pada `/layanan` menggunakan katalog server yang dipilih di formulir. Jawaban dikirim bertahap melalui OpenRouter model `baidu/ernie-5.5-flash-preview:free`; pesan percakapan dan sebagian data katalog dikirim ke penyedia. Jangan memasukkan kata sandi atau informasi rahasia. Daftar untuk percakapan adalah maksimal 18 layanan yang cocok, bukan seluruh katalog. Perbandingan menggunakan tepat dua layanan yang dipilih pada server aktif. AI bisa salah; harga, syarat dan ketersediaan harus diperiksa lagi pada formulir. Tombol Pesan hanya memilih layanan, bukan membuat pesanan atau melewati konfirmasi.

## Pemasangan

1. Simpan API key OpenRouter sebagai **secret** bernama `OPENROUTER_API_KEY` di Cloudflare Worker `boosteryuk-com`, environment produksi. Gunakan Cloudflare Dashboard → Workers & Pages → Worker → Settings → Variables and Secrets → Add → Secret. Jangan menaruh key di frontend, file repository, chat, atau variabel Vite. Key tidak disertakan dalam repo.
2. Deploy Worker bersama `worker/smm-ai.js` dan `wrangler.jsonc` serta deploy UI. Periksa domain `app.boosteryuk.com` mengarah ke Worker dan route `/api/smm-ai` aktif. Untuk environment preview, secret harus dikonfigurasi secara terpisah bila ingin mencoba AI. Jika belum dikonfigurasi, UI memakai bantuan lama/fallback.
3. Pastikan `SMM_AI_RATE_LIMIT` tersedia pada deployment. Namespace `43821761` harus unik di akun Cloudflare; jika dipakai Worker lain, ganti ID di `wrangler.jsonc` dengan integer unik. Pembatasan 12 permintaan/menit per IP bersifat perkiraan dan per lokasi Cloudflare, bukan kuota global. Endpoint sengaja dapat dipakai pengunjung tanpa login; batasi lebih lanjut dengan WAF/rate limit Cloudflare dan pantau penggunaan OpenRouter untuk mengurangi penyalahgunaan. Worker gagal tertutup bila binding atau IP tidak ada.
4. Uji di web utama, child panel, dan perangkat Android dengan secret aktif: kirim pesan, pastikan jawaban streaming, lanjutkan percakapan, bandingkan dua layanan, dan periksa pilihan di formulir. Coba juga tanpa secret dan ketika upstream gagal. Streaming native pada WebView perlu diuji di perangkat fisik.

Worker tidak menyimpan percakapan. Pengiriman percakapan dan konteks katalog ke pihak ketiga tunduk pada kebijakan penyedia; jangan gunakan AI sebagai sumber harga final. Bila model free tidak tersedia, rate-limited, jaringan putus, atau respons tidak lengkap, bantuan bawaan tetap tersedia dan tidak ada pilihan perbandingan palsu.

## Diagnostik error

Chat menampilkan sumber error dan status HTTP Worker atau status asli OpenRouter jika tersedia, beserta pesan error terstruktur dari server. Pada error SSE, pesan dan kode provider diteruskan bila ada. API key, bearer token dan parameter URL disamarkan; HTML, metadata mentah dan body yang terlalu besar tidak ditampilkan. Error jaringan/CORS yang tidak mengembalikan respons hanya bisa dilaporkan sebagai gangguan koneksi; browser tidak menyediakan status asli untuk kasus tersebut. Pesan lama tetap menjadi fallback.

Status Worker 503 yang menyebut `OPENROUTER_API_KEY` berarti secret belum tersedia pada environment Worker yang melayani permintaan. Pesan binding `SMM_AI_RATE_LIMIT` berarti konfigurasi pembatas perlu diperiksa. Status OpenRouter 401/402/429 atau error model adalah jawaban provider; periksa status akun, key, kuota dan ketersediaan model di dashboard OpenRouter tanpa membagikan key. Lakukan uji nyata setelah secret dan Worker dipasang; tes lokal memakai respons tiruan.
