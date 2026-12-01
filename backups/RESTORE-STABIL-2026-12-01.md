# Titik stabil 2026-12-01 (cara kembali bila terjadi masalah besar)

Salinan ini memotret keadaan proyek pada commit `98de659` (main, setelah PR
#146 merged): semua fitur deposit (Tripay/PayPal/Heleket), katalog layanan,
worker proxy, dan kontrak test dalam keadaan hijau (sweep 71 PASS / 4 FAIL
baseline, build Cloudflare success).

## Cara 1 - lewat Git (disarankan)

Tag `stabil-2026-12-01` sudah di-push ke origin dan menunjuk `98de659`:

    git fetch origin --tags
    git checkout stabil-2026-12-01        # melihat-lihat versi stabil
    # atau mengembalikan branch ke versi stabil:
    git reset --hard stabil-2026-12-01

## Cara 2 - lewat arsip di folder ini

`stabil-2026-12-01.tar.gz` = worktree lengkap TANPA node_modules/dist/.git
(642 berkas, ~20 MB):

    tar xzf backups/stabil-2026-12-01.tar.gz -C /tmp/restore
    cd /tmp/restore/boosteryuk.com && npm ci && npm run build

Arsip berguna bila riwayat Git tidak terjangkau (repo terhapus dsb.);
untuk kerja sehari-hari pakai tag Git karena menyimpan riwayat penuh.
