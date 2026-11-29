import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, SearchX, Ticket, Zap } from 'lucide-react';
import Seo from '../components/Seo';
import { filterByName } from '../data/topupGames';
import {
  TOPUP_KATALOG_VOUCHER,
  TOPUP_VOUCHER_DIBULATKAN,
  TOPUP_VOUCHER_TOTAL_PRODUK,
  type KatalogTopupItem,
} from '../data/topupKatalog';

/**
 * Halaman "Voucher Game" milik PPOB — rumah baru kategori voucher yang dulu bercampur
 * di grid Topup Game. Permintaan pemilik 29 Nov 2026: halaman Topup Game hanya memuat
 * game, sedangkan kategori voucher (Google Play, Steam Wallet, Razer Gold, PlayStation,
 * Xbox, Wifi ID, …) pindah ke PPOB — dan inilah tempatnya (tile "Voucher Game" di card
 * Menu halaman /ppob membuka halaman ini).
 *
 * Sama seperti grid Topup Game, datanya HARD CODE dari snapshot katalog penuh
 * (`TOPUP_KATALOG_VOUCHER` di src/data/topupKatalog.ts), jadi halaman terbuka instan
 * tanpa memanggil API daftar produk. Klik kartu membuka halaman order yang sudah
 * teruji (`/ppob/voucher/:slug` → komponen detail top up) sehingga harga & kode produk
 * tetap ditarik live lewat proxy server saat memesan.
 */
const ANGKA = (n: number) => new Intl.NumberFormat('id-ID').format(n);
const JUMLAH_VOUCHER = TOPUP_VOUCHER_DIBULATKAN;
const JUMLAH_VARIAN = Math.floor(TOPUP_VOUCHER_TOTAL_PRODUK / 10) * 10;

/** Thumbnail kartu voucher: logo resmi memenuhi kotak persegi, fallback ikon netral. */
function VoucherThumb({ item }: { item: KatalogTopupItem }) {
  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-white">
      {item.logo ? (
        <img
          src={item.logo}
          alt={item.nama}
          loading="lazy"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
            const g = e.currentTarget.nextElementSibling;
            if (g) g.classList.remove('hidden');
          }}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.05]"
        />
      ) : null}
      <Ticket
        className={`absolute left-1/2 top-1/2 h-1/2 w-1/2 -translate-x-1/2 -translate-y-1/2 text-slate-300 ${item.logo ? 'hidden' : ''}`}
        strokeWidth={1.4}
      />
    </div>
  );
}

export default function PpobVoucherPage() {
  const [query, setQuery] = useState('');
  const shown = useMemo(() => filterByName(TOPUP_KATALOG_VOUCHER, query), [query]);

  return (
    <div className="min-h-screen bg-[#F4F6FB] pb-[100px] dark:bg-slate-950">
      <Seo
        title="Voucher Game"
        description={`Voucher game & hiburan digital di PPOB Boosteryuk: ${ANGKA(JUMLAH_VOUCHER)}+ voucher (Google Play, Steam Wallet, Razer Gold, PlayStation, Xbox, dan lainnya), ${ANGKA(JUMLAH_VARIAN)}+ varian nominal. Bayar pakai saldo, proses otomatis 24 jam.`}
        noindex
      />

      <div className="mx-auto w-full max-w-md px-4 md:max-w-3xl lg:max-w-5xl lg:px-6">
        <section className="mt-4 rounded-[20px] bg-white p-4 shadow-[0_10px_30px_-14px_rgba(37,99,235,0.45)] dark:bg-slate-900 md:p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#3B82F6] text-white">
              <Ticket className="h-5 w-5" strokeWidth={2.2} />
            </span>
            <div className="min-w-0">
              <h1 className="text-[16px] font-extrabold tracking-tight text-slate-900 dark:text-white">Voucher Game</h1>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                Voucher game & hiburan digital yang dulu bercampur di halaman Topup Game kini berkumpul di sini —
                bayar pakai saldo, kode voucher dikirim otomatis setelah pembayaran.
              </p>
              <ul className="mt-2 flex flex-wrap items-center gap-1.5">
                {[`${ANGKA(JUMLAH_VOUCHER)}+ voucher`, `${ANGKA(JUMLAH_VARIAN)}+ varian nominal`].map((t) => (
                  <li
                    key={t}
                    className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[10.5px] font-bold text-[#1D4ED8] dark:bg-blue-950/40 dark:text-blue-300"
                  >
                    {t}
                  </li>
                ))}
                <li className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[10.5px] font-bold text-[#1D4ED8] dark:bg-blue-950/40 dark:text-blue-300">
                  <Zap className="h-3 w-3" strokeWidth={2.4} /> Proses otomatis 24 jam
                </li>
              </ul>
            </div>
          </div>

          {/* ============ PENCARIAN ============ */}
          <label className="relative mt-4 block w-full lg:max-w-md">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" strokeWidth={2.2} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari voucher…"
              className="h-[44px] w-full rounded-full border border-slate-200 bg-slate-50 pl-11 pr-5 text-[13px] text-slate-800 outline-none transition focus:border-blue-300 focus:bg-white focus:ring-2 focus:ring-blue-500/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </label>

          {/* ============ GRID KARTU VOUCHER (hardcode, tanpa API) ============ */}
          <div
            data-voucher-grid="true"
            data-jumlah-kartu={shown.length}
            className="mt-4 grid grid-cols-3 items-stretch gap-2.5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8"
          >
            {shown.map((it) => (
              <Link
                key={it.slug}
                to={`/ppob/voucher/${it.slug}`}
                title={`${it.nama} · ${ANGKA(it.jumlah)} varian nominal`}
                className="group flex flex-col rounded-2xl border border-slate-100 bg-slate-50/70 p-2 transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:bg-[#EFF6FF] dark:border-slate-800 dark:bg-slate-800/40 dark:hover:border-blue-900/60"
              >
                <VoucherThumb item={it} />
                <p className="mt-2 line-clamp-2 w-full text-center text-[11px] font-bold leading-tight text-slate-700 dark:text-slate-200">
                  {it.nama}
                </p>
                <p className="mt-0.5 text-center text-[9.5px] font-semibold text-slate-400">{ANGKA(it.jumlah)} nominal</p>
              </Link>
            ))}
          </div>

          {/* ============ STATE KOSONG ============ */}
          {shown.length === 0 && (
            <div className="mx-auto mt-6 max-w-sm rounded-2xl bg-slate-50 p-6 text-center dark:bg-slate-800/40">
              <SearchX className="mx-auto h-9 w-9 text-slate-300" strokeWidth={1.6} />
              <p className="mt-2.5 text-[14px] font-extrabold text-slate-800 dark:text-slate-100">Voucher tidak ditemukan</p>
              <p className="mt-1 text-[12px] text-slate-500 dark:text-slate-400">
                {query ? 'Coba kata kunci lain.' : 'Daftar voucher belum tersedia untuk ditampilkan.'}
              </p>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="mt-3 rounded-full bg-[#2563EB] px-4 py-1.5 text-[12px] font-bold text-white transition hover:bg-[#1D4ED8]"
              >
                Hapus pencarian
              </button>
            </div>
          )}

          <p className="mt-4 text-[11px] text-slate-400 dark:text-slate-500">
            Mau top up diamond atau UC game? Buka{' '}
            <Link to="/topup" className="font-bold text-[#2563EB]">
              Topup Game
            </Link>{' '}
            — halaman ini khusus voucher & hiburan digital.
          </p>
        </section>
      </div>
    </div>
  );
}
