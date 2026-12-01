# Suara Guri (audio ElevenLabs + transkrip .srt) dan pemulihannya setelah login Google

## Sumber audio & teks

Audio AI lama di `src/assets` dihapus (`boosty-welcome.mp3`, `boosty-reseller.mp3`, `login-welcome.mp3`). Untuk website, suara ElevenLabs "Kak Ceria" berada di folder public:

- `public/guri-sapaan.mp3` - audio sapaan (diputar untuk mode `full` maupun `welcome`; sapaan ini sudah memuat info reseller/child panel).
- `public/guri-sapaan.srt` - transkrip ucapan, SUMBER teks subtitle.

Untuk aplikasi native Capacitor, `getGuriSapaan()` memilih pasangan unggahan commit `nambahin sound ai untuk apk` (1 Desember 2026):

- `public/ElevenLabs_2026-12-01T08_51_29_Kak Ceria - Cute Kids Storyteller_pvc_s50_sim75_v4.mp3`
- `public/ElevenLabs_2026-12-01T08_51_29_Kak_Ceria_-_Cute_Kids_Storyteller_pvc_s50_sim75_v4_ind.srt`

Browser tetap memakai `guri-sapaan.mp3` dan `guri-sapaan.srt`. Pemilihan yang sama berlaku untuk prime, sapaan login dan replay. Mode `off` tetap senyap. Nama MP3 aplikasi dienkode dalam URL karena mengandung spasi.

Subtitle dibaca oleh `muatCue()` dari file `.srt` saat runtime, diparsing lewat `src/lib/srt.ts` (`parseSrt` + `gabungCuePendek` untuk cue <0,45 detik), lalu diperbarui mengikuti `currentTime`. Bila `.srt` gagal diambil, dipakai salinan cadangan yang sesuai dengan masing-masing file, bukan transkrip platform lain. Aset aplikasi dibundel ke APK, sehingga menggantinya memerlukan build dan distribusi APK baru.

`.htaccess` menambahkan `AddType text/plain .srt` dan `Cache-Control: no-cache, must-revalidate` untuk `guri-sapaan.(mp3|srt)` agar penggantian file langsung terlihat.

Alur Google redirect tidak lagi memakai handler login lama yang memanggil controller suara. `GuriVoiceSession` di layout sekarang memulai suara setelah AuthContext memuat sesi terverifikasi (termasuk kembali dari redirect dan restore sesi). Tidak ada perubahan OAuth/token/backend.

- Satu sapaan per token/mode dalam instance layout; refresh saldo/profil dan navigasi tidak mengulangnya. Reload dokumen dapat memulai sapaan lagi.
- Domain utama memakai full; child panel menunggu tenant sebelum memainkan welcome/full/off. Bila konfigurasi child gagal, tidak memaksakan suara domain utama. Mode off membersihkan audio dan subtitle.
- Autoplay tetap mengikuti kebijakan browser. Klik login memanggil prime secara sinkron sebelum await. Jika autoplay sesudah redirect ditolak, controller otomatis mencoba lagi pada interaksi biasa berikutnya tanpa tombol/kontrol tambahan di kartu. Gesture dari halaman sebelum redirect tidak menjamin izin suara di dokumen baru; tidak ada bypass kebijakan browser.
- Logout menghentikan audio dan melepas gesture listener. Promise play lama tidak boleh menghidupkan ulang suara sesudah stop/logout.
- Subtitle mengikuti `currentTime` audio, teksnya dari file `.srt` di folder public; tidak ada dependensi runtime baru (fetch + parser sendiri).

## Deploy

Frontend saja: `npm ci && npm run build`, lalu upload isi `dist/` - pastikan `guri-sapaan.mp3` dan `guri-sapaan.srt` (dari `public/`) ikut terupload ke root situs. Tidak perlu upload PHP, menjalankan SQL, atau mengubah Worker. Audio lama hasil build (`assets/boosty-welcome-*.mp3`, `assets/boosty-reseller-*.mp3`) boleh dihapus dari server.

## Validasi

`NODE_PATH=/tmp/server3-tests/node_modules node scripts/test-guri-voice.mjs` memakai jsdom dan Audio mock untuk sesi login, replay guard, panel modes, subtitle, autoplay/gesture tanpa tombol, logout, stale promise, dan login kembali. `scripts/test-guri-srt.mjs` menguji parser `.srt` (waktu, BOM/CRLF, cue pendek, blok tanpa waktu), pengambilan transkrip saat runtime + cadangan bila gagal, dan bahwa audio lama benar-benar terhapus. Test-only jsdom dipasang di luar proyek. Build dan regresi UI dijalankan terpisah. Pemutaran MP3 nyata, volume perangkat, dan kebijakan Safari/iOS tetap perlu diperiksa melalui browser/perangkat sungguhan; browser dapat mensyaratkan tap setelah redirect.
