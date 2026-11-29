import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Gamepad2, Search, SearchX, Zap } from 'lucide-react';
import Seo from '../components/Seo';
import { filterByName } from '../data/topupGames';
import { TOPUP_GAME_DIBULATKAN, TOPUP_GAME_TOTAL_PRODUK, TOPUP_KATALOG_GAME } from '../data/topupKatalog';

/**
 * Marketplace "Topup Game": pencarian realtime + grid kartu game.
 * Pola latar = watermark gamepad pixel-art (SVG inline, sedikit lebih gelap dari #E5E5E7).
 *
 * Grid kartu HARD CODE dari snapshot katalog penuh (`src/data/topupKatalog.ts`) —
 * permintaan pemilik 29 Nov 2026 supaya user yang kembali ke halaman ini tidak terus
 * memuat data baru / memanggil API daftar produk penuh (`action=katalog`) tiap kunjungan:
 * halaman ini kini terbuka instan tanpa satu pun permintaan jaringan, dan tidak punya
 * lagi state "server tidak dapat dihubungi". Harga & kode produk tetap live di halaman
 * detail `/topup/:slug`, jadi pesanan tidak pernah memakai data basi.
 *
 * Permintaan pemilik 29 Nov 2026 (lanjutan): halaman ini HANYA memuat kartu game
 * (`TOPUP_KATALOG_GAME`). Kategori voucher (Google Play, Steam Wallet, Razer Gold,
 * PlayStation, Xbox, Wifi ID, …) tidak lagi bercampur di sini — rumahnya sekarang di
 * PPOB: `/ppob/voucher`, dirender dari daftar kartu voucher di file data yang sama.
 */
const PATTERN_SVG =
  "<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64' viewBox='0 0 64 64'>" +
  "<g fill='#c9c9ce' fill-opacity='0.5'>" +
  "<rect x='20' y='24' width='24' height='14' rx='7'/>" +
  "<rect x='10' y='28' width='8' height='5' rx='2'/>" +
  "<rect x='46' y='28' width='8' height='5' rx='2'/>" +
  "<circle cx='27' cy='30' r='2'/><circle cx='37' cy='30' r='2'/>" +
  "<rect x='24' y='18' width='4' height='4'/><rect x='36' y='18' width='4' height='4'/>" +
  '</g></svg>';
const PATTERN_URL = `url("data:image/svg+xml,${encodeURIComponent(PATTERN_SVG)}")`;

interface CardItem {
  slug: string;
  nama: string;
  sub: string;
  /** Ada bila item ini game topup (punya halaman detail & produk). */
  game?: boolean;
  /** Logo resmi game; gagal dimuat = placeholder ikon gamepad netral. */
  logo?: string;
}

/** Jumlah kartu & varian dibulatkan ke bawah supaya copy jujur ("160+", "2.100+"). */
const JUMLAH_JUDUL = TOPUP_GAME_DIBULATKAN;
const JUMLAH_VARIAN = Math.floor(TOPUP_GAME_TOTAL_PRODUK / 100) * 100;
const ANGKA = (n: number) => new Intl.NumberFormat('id-ID').format(n);

/**
 * Thumbnail kartu: LANGSUNG image resmi tanpa card background berwarna — gambar
 * memenuhi kotak persegi bersudut lembut, zoom halus saat hover.
 */
function GameThumb({ item }: { item: CardItem }) {
  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-2xl">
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
      <Gamepad2
        className={`absolute left-1/2 top-1/2 h-1/2 w-1/2 -translate-x-1/2 -translate-y-1/2 text-slate-300 ${item.logo ? 'hidden' : ''}`}
        strokeWidth={1.4}
      />
    </div>
  );
}

export default function TopupGamePage() {
  const [query, setQuery] = useState('');

  /** Grid kartu GAME dari snapshot hardcode — voucher tidak ikut (pindah ke PPOB). */
  const items = useMemo<CardItem[]>(
    () =>
      TOPUP_KATALOG_GAME.map((g) => ({
        slug: g.slug,
        nama: g.nama,
        sub: g.jumlah > 0 ? `${ANGKA(g.jumlah)} varian nominal · proses otomatis` : 'Top up resmi · proses otomatis',
        game: true,
        logo: g.logo || undefined,
      })),
    [],
  );

  const shown = useMemo(() => filterByName(items, query), [items, query]);

  return (
    <div
      className="min-h-screen px-4 pb-24 pt-6 md:px-6 xl:px-10"
      style={{ backgroundColor: '#e5e5e7', backgroundImage: PATTERN_URL }}
    >
      <Seo
        title="Topup Game"
        description={`Top up game di Boosteryuk: ${ANGKA(JUMLAH_JUDUL)}+ judul game populer dan ${ANGKA(JUMLAH_VARIAN)}+ varian nominal — diamond, UC, crystal, dan mata uang in-game lainnya. Bayar pakai saldo, harga tampil sebelum bayar, proses otomatis 24 jam, langsung masuk ke akun.`}
      />
      <div className="mx-auto max-w-[1900px]">
        <header className="mb-5">
          <h1 className="font-display text-[22px] font-extrabold tracking-tight text-[#14143c] sm:text-[26px]">Topup Game</h1>
          <p data-deskripsi-topup className="mt-1 max-w-3xl text-[13px] leading-relaxed text-slate-600 sm:text-[14px]">
            Diamond, UC, crystal, sampai voucher game favoritmu ada di sini — bayar pakai saldo, tanpa ribet, dan
            langsung masuk ke akun dalam hitungan detik.
          </p>
          {/* Poin jual singkat: angka nyata dari katalog, bukan basa-basi. */}
          <ul className="mt-2.5 flex flex-wrap items-center gap-1.5 sm:gap-2">
            {[
              { ikon: Gamepad2, teks: `${ANGKA(JUMLAH_JUDUL)}+ judul populer` },
              { ikon: BadgeCheck, teks: `${ANGKA(JUMLAH_VARIAN)}+ varian nominal` },
              { ikon: Zap, teks: 'Proses otomatis 24 jam' },
            ].map(({ ikon: Ikon, teks }) => (
              <li
                key={teks}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/85 px-2.5 py-1 text-[11px] font-bold text-slate-700 shadow-sm sm:text-[11.5px]"
              >
                <Ikon className="h-3.5 w-3.5 text-[#14143c]" strokeWidth={2.2} />
                {teks}
              </li>
            ))}
          </ul>
          <p className="mt-2.5 text-[12px] text-slate-500 sm:text-[12.5px]">
            Cari voucher (Google Play, Steam Wallet, Razer Gold, PlayStation, Xbox, dll.)? Kategori voucher kini
            punya rumah sendiri:{' '}
            <Link to="/ppob/voucher" className="font-bold text-[#14143c] underline decoration-2 underline-offset-2">
              Voucher Game
            </Link>{' '}
            di menu PPOB.
          </p>
          {/* Poin jual singkat: angka nyata dari katalog, bukan basa-basi. */}
          <ul className="mt-2.5 flex flex-wrap items-center gap-1.5 sm:gap-2">
            {[
              { ikon: Gamepad2, teks: `${ANGKA(JUMLAH_JUDUL)}+ judul populer` },
              { ikon: BadgeCheck, teks: `${ANGKA(JUMLAH_VARIAN)}+ varian nominal` },
              { ikon: Zap, teks: 'Proses otomatis 24 jam' },
            ].map(({ ikon: Ikon, teks }) => (
              <li
                key={teks}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/85 px-2.5 py-1 text-[11px] font-bold text-slate-700 shadow-sm sm:text-[11.5px]"
              >
                <Ikon className="h-3.5 w-3.5 text-[#14143c]" strokeWidth={2.2} />
                {teks}
              </li>
            ))}
          </ul>
        </header>

        {/* ============ PENCARIAN ============ */}
        <label className="relative block w-full lg:max-w-md">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" strokeWidth={2.2} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari game…"
            className="h-[46px] w-full rounded-full border border-slate-200 bg-white pl-11 pr-5 text-[13.5px] text-slate-800 shadow-sm outline-none transition focus:border-[#14143c]/40 focus:ring-2 focus:ring-[#14143c]/15 md:h-[54px] md:text-[14px]"
          />
        </label>

        {/* ============ GRID KARTU (hardcode, tanpa API) ============ */}
        <div
          data-katalog-hardcode="true"
          data-jumlah-kartu={shown.length}
          className="mt-6 grid grid-cols-3 items-stretch gap-4 md:grid-cols-4 md:gap-5 lg:grid-cols-6 xl:gap-6 2xl:grid-cols-8"
        >
          {shown.map((it) => {
            const body = (
              <>
                <GameThumb item={it} />
                <p className="mt-2.5 px-1 text-center text-[13px] leading-snug text-slate-800 md:text-[18px]">{it.nama}</p>
              </>
            );
            const cls =
              'group block rounded-2xl transition-all duration-200 hover:-translate-y-1 focus-visible:-translate-y-1';
            return it.game ? (
              <Link key={it.slug} to={`/topup/${it.slug}`} className={cls} title={it.sub}>
                {body}
              </Link>
            ) : (
              <div key={it.slug} className={cls} title={it.sub}>
                {body}
              </div>
            );
          })}
        </div>

        {/* ============ STATE KOSONG ============ */}
        {shown.length === 0 && (
          <div className="mx-auto mt-10 max-w-md rounded-2xl bg-white p-8 text-center shadow-sm">
            <SearchX className="mx-auto h-10 w-10 text-slate-300" strokeWidth={1.6} />
            <p className="mt-3 font-display text-[16px] font-extrabold text-slate-800">Game tidak ditemukan</p>
            <p className="mt-1.5 text-[13px] text-slate-500">
              {query ? 'Coba kata kunci lain.' : 'Daftar game belum tersedia untuk ditampilkan.'}
            </p>
            <button
              type="button"
              onClick={() => setQuery('')}
              className="mt-4 rounded-full bg-[#14143c] px-5 py-2 text-[12.5px] font-bold text-white transition hover:bg-[#1f1f52]"
            >
              Hapus pencarian
            </button>
          </div>
        )}

      </div>
    </div>
  );
}
