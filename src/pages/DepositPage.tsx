import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bitcoin,
  ChevronRight,
  CreditCard,
  Landmark,
  LoaderCircle,
  MoreHorizontal,
  QrCode,
  Search,
  Sparkles,
  TriangleAlert,
  Wallet,
} from 'lucide-react';
import Reveal from '../components/Reveal';
import IkonPaypal, { PaypalBadge } from '../components/IkonPaypal';
import IkonHeleket, { HeleketBadge } from '../components/IkonHeleket';
import { PAYPAL_QUICK_USD, QUICK_AMOUNTS, formatRupiah, formatUsd } from '../constants';
import { useAuth } from '../context/AuthContext';
import {
  KATEGORI_LAINNYA,
  daftarKanal,
  deskripsiKanal,
  findKanal,
  kelompokKategori,
  kategoriKanal,
  type IdKategoriDeposit,
  type KanalDeposit,
} from '../data/depositKategori';
import { useTripayChannels } from '../hooks/useTripayChannels';
import { DepositError, depositCall, depositLabel, depositPending, type DepositInvoice } from '../services/depositApi';
import { paypalCall, paypalPing } from '../services/paypalApi';
import { heleketCall, heleketPing } from '../services/heleketApi';
import { HELEKET_KURS_FALLBACK, PAYPAL_KURS_FALLBACK } from '../data/depositKategori';
import SnowDark from '../components/SnowDark';

/* ============================================================
   HALAMAN DEPOSIT — pilih kategori, pilih channel, isi nominal
   ------------------------------------------------------------
   • Menu kategori di atas modal card: Bank Indonesia, QR,
     E-Wallet, Kartu, Crypto (+ Lainnya bila ada channel ritel).
   • Daftar channel hanya menampilkan ikon dan namanya.
   • Klik channel → kartu berisi deskripsi, input nominal, dan
     tombol Konfirmasi. Pembuatan invoice terjadi DI SINI.
   • Setelah konfirmasi user diarahkan ke /deposit/<channel> yang
     hanya menampilkan link pembayaran / respon payment gateway.
   • PayPal (menu E-Wallet) diproses php-api/paypal.php.
   • Heleket (menu Crypto) diproses php-api/heleket.php: nominal Rupiah
     ditukar ke koin oleh gateway, saldo masuk setelah transaksi
     terkonfirmasi di jaringan (webhook lewat Worker).
   ============================================================ */

/** Ikon per menu kategori. */
const IKON_KATEGORI: Record<IdKategoriDeposit, typeof Wallet> = {
  bank: Landmark,
  qr: QrCode,
  ewallet: Wallet,
  kartu: CreditCard,
  crypto: Bitcoin,
  lainnya: MoreHorizontal,
};

/** Ikon channel: PayPal memakai ikon merek, sisanya logo dari gateway. */
function KanalIkon({ kanal, ukuran = 'h-11 w-11' }: { kanal: KanalDeposit; ukuran?: string }) {
  const [gagal, setGagal] = useState(false);

  if (kanal.ikonLokal === 'paypal') {
    return (
      <span className={`${ukuran} shrink-0 overflow-hidden rounded-xl p-1 ring-1 ring-slate-100 dark:ring-slate-800`}>
        <PaypalBadge />
      </span>
    );
  }
  if (kanal.ikonLokal === 'heleket') {
    /* Logo resmi Heleket (PNG transparan) di chip putih — ukuran mengikuti
       slot ikon channel, sama seperti badge PayPal. */
    return <HeleketBadge className={`${ukuran} shrink-0`} />;
  }
  return (
    <span className={`flex ${ukuran} shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1.5 ring-1 ring-slate-100 dark:bg-slate-900 dark:ring-slate-800`}>
      {kanal.icon_url && !gagal ? (
        <img src={kanal.icon_url} alt={kanal.name} loading="lazy" onError={() => setGagal(true)} className="h-full w-full object-contain" />
      ) : (
        <span className="text-[10px] font-black leading-tight text-slate-400 dark:text-slate-400">{kanal.code.slice(0, 4)}</span>
      )}
    </span>
  );
}

export default function DepositPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { channels, fallback, loading, error } = useTripayChannels();
  const [query, setQuery] = useState('');
  const [kategori, setKategori] = useState<IdKategoriDeposit>('bank');
  const [kodeTerpilih, setKodeTerpilih] = useState('');
  const [amountText, setAmountText] = useState('');
  /** Nominal DOLAR (khusus PayPal — gateway ini tidak menerima Rupiah). */
  const [usdText, setUsdText] = useState('');
  /** Kurs server 1 USD → IDR, dibaca dari paypal.php?action=ping. */
  const [kursPaypal, setKursPaypal] = useState<number | null>(null);
  /** Kurs + koin/jaringan deposit kripto, dibaca dari heleket.php?action=ping. */
  const [kursHeleket, setKursHeleket] = useState<number | null>(null);
  const [koinHeleket, setKoinHeleket] = useState<{ mataUang: string; koin: string; jaringan: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorBuat, setErrorBuat] = useState('');
  const [aktif, setAktif] = useState<DepositInvoice | null>(null);
  const [memuatAktif, setMemuatAktif] = useState(true);

  /* Semua channel gateway + PayPal sebagai satu daftar KanalDeposit. */
  const kanals = useMemo(() => daftarKanal(channels), [channels]);
  const kelompok = useMemo(() => kelompokKategori(kanals), [kanals]);
  const menu = useMemo(
    () => kelompok.filter((item) => item.kategori.id !== 'lainnya' || item.kanals.length > 0),
    [kelompok],
  );

  /* Pulihkan deposit aktif supaya user tidak membuat invoice kedua. */
  useEffect(() => {
    let hidup = true;
    setMemuatAktif(true);
    depositCall('active')
      .then((data) => {
        if (hidup) setAktif(data.invoice ?? null);
      })
      .catch(() => {
        if (hidup) setAktif(null);
      })
      .finally(() => {
        if (hidup) setMemuatAktif(false);
      });
    return () => {
      hidup = false;
    };
  }, [user?.id]);

  const pencarian = query.trim().toLowerCase();
  const cocokkan = useCallback(
    (kanal: KanalDeposit) =>
      !pencarian ||
      kanal.name.toLowerCase().includes(pencarian) ||
      kanal.code.toLowerCase().includes(pencarian) ||
      kanal.group.toLowerCase().includes(pencarian),
    [pencarian],
  );

  const isiKategori = useMemo(() => {
    const grup = kelompok.find((item) => item.kategori.id === kategori);
    return (grup?.kanals ?? []).filter(cocokkan);
  }, [kelompok, kategori, cocokkan]);

  const kategoriAktif = useMemo(
    () => kelompok.find((item) => item.kategori.id === kategori)?.kategori ?? KATEGORI_LAINNYA,
    [kelompok, kategori],
  );

  /* Jumlah kecocokan di menu lain — dipakai sebagai petunjuk pencarian. */
  const cocokLain = useMemo(() => {
    if (!pencarian) return 0;
    return kanals.filter((kanal) => cocokkan(kanal) && kategoriKanal(kanal) !== kategori).length;
  }, [pencarian, kanals, cocokkan, kategori]);

  const terpilih = useMemo(() => findKanal(kanals, kodeTerpilih), [kanals, kodeTerpilih]);
  /* Kurs PayPal selalu dari SERVER (paypal_config.php / env PAYPAL_IDR_RATE).
     Fallback hanya dipakai sebelum ping kembali, supaya kartu tetap tampil. */
  const isPaypal = terpilih?.provider === 'paypal';
  const kurs = kursPaypal && kursPaypal > 0 ? kursPaypal : PAYPAL_KURS_FALLBACK;
  /* Deposit kripto: kurs & koin default juga dari SERVER (heleket_config.php).
     Fallback hanya dipakai sebelum ping kembali supaya kartu tetap tampil. */
  const isHeleket = terpilih?.provider === 'heleket';
  const kursKripto = kursHeleket && kursHeleket > 0 ? kursHeleket : HELEKET_KURS_FALLBACK;
  /* Kolom nominal berformat DOLAR dipakai metode yang memang menagih dalam USD:
     PayPal (tagihan final USD) dan Heleket (invoice kripto dalam USD). Keduanya
     tetap mengirim Rupiah bulat ke server, hanya kursnya yang milik masing-masing
     metode (paypal.php / heleket.php action=ping). */
  const pakaiUsd = isPaypal || isHeleket;
  const kursAktif = isPaypal ? kurs : kursKripto;
  useEffect(() => {
    if (!isPaypal || kursPaypal !== null) return;
    let hidup = true;
    paypalPing()
      .then((data) => {
        if (hidup && Number(data.idr_rate) > 0) setKursPaypal(Number(data.idr_rate));
      })
      .catch(() => {
        /* kurs fallback dipakai; angka final tetap dihitung server */
      });
    return () => {
      hidup = false;
    };
  }, [isPaypal, kursPaypal]);
  useEffect(() => {
    if (!isHeleket || kursHeleket !== null) return;
    let hidup = true;
    heleketPing()
      .then((data) => {
        if (!hidup) return;
        if (Number(data.idr_rate) > 0) setKursHeleket(Number(data.idr_rate));
        setKoinHeleket({
          mataUang: String(data.currency || 'USD'),
          koin: String(data.to_currency || ''),
          jaringan: String(data.network || ''),
        });
      })
      .catch(() => {
        /* kurs fallback dipakai; angka final tetap dihitung server */
      });
    return () => {
      hidup = false;
    };
  }, [isHeleket, kursHeleket]);

  const min = terpilih?.minimum_amount ?? 1000;
  const maks = terpilih?.maximum_amount ?? 10000000;
  /** Nominal USD yang diketik (PayPal & Heleket) — maksimal 2 desimal. */
  const usd = Number(usdText) || 0;
  const usdValid = !!usdText && usd > 0 && /^\d+(\.\d{1,2})?$/.test(usdText.trim());
  /* Yang dikirim ke server SELALU Rupiah bulat: untuk metode dolar hasilnya
     dikonversi dengan kurs server metode itu, untuk channel lain langsung dari
     input Rupiah. */
  const amount = pakaiUsd ? Math.round(usd * kursAktif) : Number(amountText) || 0;
  const bonus = Math.floor((amount * 3) / 100);
  const valid =
    !!terpilih &&
    Number.isInteger(amount) &&
    amount >= min &&
    amount <= maks &&
    (!pakaiUsd || usdValid);
  /** Batas channel dalam USD (untuk label + placeholder input dolar). */
  const minUsd = min / kursAktif;
  const maksUsd = maks / kursAktif;
  const adaAktif = depositPending(aktif);

  /* Nominal cepat: hanya yang berada di dalam batas channel terpilih. */
  /* Nominal cepat dalam DOLAR (PayPal & Heleket), tetap disaring dengan batas
     Rupiah channel. Daftar USD-nya sama: PAYPAL_QUICK_USD di constants.ts. */
  const nominalCepatUsd = useMemo(() => {
    if (!pakaiUsd) return [];
    const cocok = PAYPAL_QUICK_USD.filter((nilai) => {
      const rupiah = Math.round(nilai * kursAktif);
      return rupiah >= min && rupiah <= maks;
    });
    if (cocok.length >= 2) return cocok;
    return [Math.ceil(minUsd * 100) / 100, Math.ceil(maksUsd * 0.1 * 100) / 100].filter(
      (nilai, index, list) => nilai > 0 && list.indexOf(nilai) === index,
    );
  }, [pakaiUsd, kursAktif, min, maks, minUsd, maksUsd]);

  const nominalCepat = useMemo(() => {
    if (!terpilih) return [];
    const dasar = QUICK_AMOUNTS.filter((nilai) => nilai >= min && nilai <= maks);
    if (dasar.length >= 2) return dasar;
    const ganti = [min, Math.min(maks, min * 2), Math.min(maks, min * 5)];
    return ganti.filter((nilai, index, list) => list.indexOf(nilai) === index);
  }, [terpilih, min, maks]);

  const pilih = (kanal: KanalDeposit) => {
    setKodeTerpilih(kanal.code);
    setAmountText('');
    setUsdText('');
    setErrorBuat('');
  };

  /** Kirim create ke gateway yang sesuai lalu pindah ke halaman slug. */
  const konfirmasi = async () => {
    if (!terpilih || !valid || busy || adaAktif) return;
    setBusy(true);
    setErrorBuat('');
    try {
      const data =
        terpilih.provider === 'paypal'
          ? await paypalCall('create', { amount })
          : terpilih.provider === 'heleket'
            ? await heleketCall('create', { amount })
            : await depositCall('create', { amount, method: terpilih.code });
      const invoice = data.invoice;
      if (!invoice) throw new Error('Server tidak mengembalikan invoice. Coba lagi atau hubungi admin.');
      const kunci = terpilih.provider === 'paypal' ? 'order' : 'invoice';
      navigate(`/deposit/${encodeURIComponent(terpilih.code)}?${kunci}=${encodeURIComponent(invoice.merchant_ref)}`);
    } catch (e) {
      if (e instanceof DepositError && e.invoice) {
        // Server menolak karena masih ada deposit aktif: tampilkan invoice itu.
        setAktif(e.invoice);
      } else {
        try {
          const pulih = await depositCall('active');
          setAktif(pulih.invoice ?? null);
        } catch {
          /* biarkan pesan error asli yang tampil */
        }
      }
      setErrorBuat(e instanceof Error ? e.message : 'Gagal membuat invoice. Coba lagi.');
    } finally {
      setBusy(false);
    }
  };

  const lanjutkanAktif = () => {
    if (!aktif) return;
    const kunci = aktif.method.toUpperCase() === 'PAYPAL' ? 'order' : 'invoice';
    navigate(`/deposit/${encodeURIComponent(aktif.method)}?${kunci}=${encodeURIComponent(aktif.merchant_ref)}`);
  };

  return (
    <div className="page-align-left relative mx-auto max-w-2xl px-4 pb-32 pt-8 sm:px-6 lg:max-w-5xl">
      {/* Ilustrasi dekoratif deposit. Desktop: sisi kanan atas dengan jarak lega
          dari header situs (top-10, bukan menempel di tepi atas) dan ukuran lebih
          besar. Posisinya absolute di luar aliran konten, jadi Card/modal lain
          tidak berubah ukuran maupun bergeser. */}
      <img
        src="/images/deposit-ilustrasi.webp"
        alt=""
        aria-hidden="true"
        data-ikon-deposit="desktop"
        loading="eager"
        decoding="async"
        className="pointer-events-none absolute right-0 top-10 hidden w-56 select-none lg:block xl:w-72"
      />
      {/* Judul */}
      <Reveal delay={30}>
        <h1 className="text-[28px] font-extrabold tracking-tight text-slate-900 sm:text-[32px] dark:text-white">Deposit</h1>
        <p className="mt-1.5 text-[13.5px] text-slate-500 dark:text-slate-400">
          Pilih metode pembayaran untuk melakukan deposit saldo.
        </p>
        <Link to="/riwayat-deposit" className="mt-3 inline-flex rounded-xl border border-cyan-300 px-4 py-2 text-sm font-bold text-cyan-600">
          Riwayat Deposit &amp; invoice aktif
        </Link>
      </Reveal>

      <Reveal delay={60}>
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-cyan-200 bg-cyan-50 px-3.5 py-1.5 text-[11.5px] font-bold text-cyan-700 dark:border-cyan-800/60 dark:bg-cyan-950/40">
            <Sparkles className="h-3.5 w-3.5" strokeWidth={2.4} />
            Bonus deposit aktif — 3% untuk semua channel
          </div>
          {fallback ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-[10.5px] font-bold text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950/40">
              <TriangleAlert className="h-3 w-3" strokeWidth={2.6} />
              Daftar bawaan
            </span>
          ) : null}
        </div>
      </Reveal>

      {/* Alert error channel */}
      {error ? (
        <Reveal delay={85}>
          <div role="alert" className="mt-3 flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-3 dark:bg-rose-950/40">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-500 text-white">
              <TriangleAlert className="h-3.5 w-3.5" strokeWidth={2.8} />
            </span>
            <p className="text-[12px] font-semibold leading-relaxed text-rose-700">
              Fitur Deposit Lainnya seperti Qris 2 sedang ditutup sementara, Silakan gunakan Qris 1 untuk pembayaran Alternatif.
            </p>
          </div>
        </Reveal>
      ) : null}

      {/* Deposit aktif yang belum dibayar */}
      {adaAktif && aktif ? (
        <Reveal delay={100}>
          <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-700/60 dark:bg-amber-950/40" data-deposit-aktif="true">
            <div className="flex items-start gap-3">
              {/* Logo metode ikut tampil supaya jelas deposit aktif ini lewat gateway apa. */}
              {aktif.method.toUpperCase() === 'HELEKET' ? <HeleketBadge className="h-10 w-10 shrink-0" /> : null}
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-extrabold text-amber-800 dark:text-amber-200">
                  Masih ada deposit menunggu pembayaran · {depositLabel(aktif.status)}
                </p>
                <p className="mt-1 break-all font-mono text-[11.5px] text-amber-700 dark:text-amber-300">{aktif.merchant_ref}</p>
                <p className="mt-1 text-[11.5px] text-amber-700/90 dark:text-amber-300/90">
                  {aktif.method} · {formatRupiah(aktif.nominal || 0)} + bonus {formatRupiah(aktif.bonus || 0)} = saldo {formatRupiah(aktif.credit)}.
                  Satu deposit aktif per akun — selesaikan atau batalkan dulu untuk membuat yang baru.
                </p>
                <button
                  onClick={lanjutkanAktif}
                  className="mt-3 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-[12.5px] font-bold text-white transition-colors hover:bg-amber-600"
                >
                  Lanjutkan pembayaran
                  <ChevronRight className="h-4 w-4" strokeWidth={2.6} />
                </button>
              </div>
            </div>
          </div>
        </Reveal>
      ) : null}

      {/* Mobile/tablet: ilustrasi yang sama tampil tepat sebelum card channel
          pembayaran (di desktop ia pindah ke pojok kanan atas di atas). */}
      <Reveal delay={105}>
        <img
          src="/images/deposit-ilustrasi.webp"
          alt=""
          aria-hidden="true"
          data-ikon-deposit="mobile"
          loading="lazy"
          decoding="async"
          className="pointer-events-none mx-auto mt-6 w-44 select-none sm:w-52 lg:hidden"
        />
      </Reveal>

      {/* ==========================================================
          MODAL CARD — menu kategori · daftar channel · konfirmasi
         ========================================================== */}
      <Reveal delay={110}>
        <SnowDark block depth={12} className="mt-5 w-full">
        <section
          className="w-full overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_28px_70px_-46px_rgba(15,23,42,0.6)] dark:border-slate-700 dark:bg-slate-900"
          data-modal-deposit="true"
        >
          <header className="border-b border-slate-100 px-4 py-4 sm:px-5 dark:border-slate-800">
            <h2 className="text-[15px] font-extrabold tracking-tight text-slate-900 dark:text-white">Pilih metode pembayaran</h2>
            <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
              Tentukan kategori, pilih channel, lalu isi nominal. Halaman berikutnya hanya menampilkan link pembayaran dari gateway.
            </p>
            <div className="relative mt-3">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-400" strokeWidth={2.4} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari channel (QRIS, BNI, PayPal…)"
                aria-label="Cari channel pembayaran"
                className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 text-[13px] font-medium text-slate-800 outline-none transition-colors focus:border-cyan-400 focus:ring-4 focus:ring-cyan-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          </header>

          {/* Menu kategori */}
          <div
            role="tablist"
            aria-label="Kategori metode pembayaran"
            className="flex gap-2 overflow-x-auto border-b border-slate-100 px-3 py-3 sm:px-4 dark:border-slate-800"
            data-menu-kategori="true"
          >
            {menu.map((item) => {
              const Ikon = IKON_KATEGORI[item.kategori.id];
              const dipilih = item.kategori.id === kategori;
              return (
                <button
                  key={item.kategori.id}
                  type="button"
                  role="tab"
                  aria-selected={dipilih}
                  data-kategori-deposit={item.kategori.id}
                  onClick={() => setKategori(item.kategori.id)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-[12px] font-extrabold transition-all ${
                    dipilih
                      ? 'bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-900'
                      : 'border border-slate-200 bg-white text-slate-600 hover:border-cyan-300 hover:text-cyan-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <Ikon className="h-4 w-4" strokeWidth={2.4} />
                  {item.kategori.label}
                </button>
              );
            })}
          </div>

          {/* Daftar channel: ikon + nama saja */}
          <div className="px-4 py-4 sm:px-5" role="tabpanel" aria-label={`Channel ${kategoriAktif.label}`}>
            <p className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">{kategoriAktif.petunjuk}</p>

            {loading || memuatAktif ? (
              <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
                {[0, 1, 2, 3, 4, 5].map((index) => (
                  <div key={index} className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
                    <div className="h-11 w-11 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800 lg:h-16 lg:w-16" />
                    <div className="h-2.5 w-4/5 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-6" data-daftar-kanal={kategori}>
                {isiKategori.map((kanal) => {
                  const dipilih = kanal.code === kodeTerpilih;
                  return (
                    <SnowDark key={kanal.code} block depth={6} className="w-full">
                      <button
                        type="button"
                        aria-pressed={dipilih}
                        data-kanal-deposit={kanal.code}
                        onClick={() => pilih(kanal)}
                        className={`flex w-full flex-col items-center gap-2 rounded-2xl border p-3 text-center transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md lg:gap-2.5 lg:p-4 ${
                          dipilih
                            ? 'border-cyan-400 bg-cyan-50/70 ring-2 ring-cyan-500/20 dark:bg-cyan-950/30'
                            : 'border-slate-200 bg-white hover:border-cyan-300 dark:border-slate-700 dark:bg-slate-900'
                        }`}
                      >
                        <KanalIkon kanal={kanal} ukuran="h-11 w-11 lg:h-16 lg:w-16" />
                        <span className="line-clamp-2 text-[11px] font-bold leading-tight text-slate-800 dark:text-slate-100">{kanal.name}</span>
                      </button>
                    </SnowDark>
                  );
                })}
              </div>
            )}

            {!loading && isiKategori.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center text-[12px] font-medium text-slate-500 dark:border-slate-600 dark:bg-slate-800/60 dark:text-slate-400">
                {pencarian
                  ? `Tidak ada channel “${query}” pada menu ${kategoriAktif.label}.`
                  : `Belum ada channel aktif pada menu ${kategoriAktif.label}.`}
              </p>
            ) : null}

            {cocokLain > 0 ? (
              <p className="mt-2 text-[11px] font-semibold text-cyan-600 dark:text-cyan-400">
                {cocokLain} channel lain cocok dengan pencarianmu di menu berbeda.
              </p>
            ) : null}
          </div>

          {/* Kartu channel terpilih: deskripsi + nominal + konfirmasi */}
          {terpilih ? (
            <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-4 sm:px-5 dark:border-slate-800 dark:bg-slate-800/40" data-kartu-konfirmasi={terpilih.code}>
              <div className="flex items-start gap-3">
                <KanalIkon kanal={terpilih} ukuran="h-12 w-12 lg:h-20 lg:w-20" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[14.5px] font-extrabold text-slate-900 dark:text-white">{terpilih.name}</p>
                    {terpilih.provider === 'paypal' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#003087] px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wide text-white">
                        <IkonPaypal className="h-2.5 w-2.5" />
                        PayPal
                      </span>
                    ) : terpilih.provider === 'heleket' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wide text-white">
                        <IkonHeleket className="h-3.5 w-3.5 rounded-[4px] bg-white p-[2px]" />
                        Kripto
                      </span>
                    ) : (
                      <span className="rounded-full bg-slate-200/70 px-2 py-0.5 font-mono text-[9.5px] font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                        {terpilih.code}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-slate-600 dark:text-slate-300">{deskripsiKanal(terpilih)}</p>
                  <p className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {pakaiUsd ? (
                      <>
                        Min. {formatUsd(minUsd)} · Maks. {formatUsd(maksUsd)} · bonus 3% masuk sebagai saldo
                      </>
                    ) : (
                      <>
                        Min. {formatRupiah(min)} · Maks. {formatRupiah(maks)} · bonus 3% masuk sebagai saldo
                      </>
                    )}
                  </p>
                  {isPaypal ? (
                    <p className="mt-1 text-[11px] font-bold text-[#003087] dark:text-sky-300" data-kurs-paypal={kurs}>
                      Kurs server 1 USD = {formatRupiah(kurs)}
                      {kursPaypal === null ? ' (memuat kurs terbaru…)' : ''} · setara {formatRupiah(min)} s/d {formatRupiah(maks)}
                    </p>
                  ) : null}
                  {isHeleket ? (
                    <p className="mt-1 text-[11px] font-bold text-amber-600 dark:text-amber-400" data-kurs-heleket={kursKripto}>
                      Kurs server 1 {koinHeleket?.mataUang || 'USD'} = {formatRupiah(kursKripto)}
                      {kursHeleket === null ? ' (memuat kurs terbaru…)' : ''} · setara {formatRupiah(min)} s/d {formatRupiah(maks)}
                      {koinHeleket?.koin
                        ? ` · dibayar dalam ${koinHeleket.koin}${koinHeleket.jaringan ? ` jaringan ${koinHeleket.jaringan}` : ''}`
                        : ' · koin dipilih di halaman pembayaran'}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => setKodeTerpilih('')}
                  aria-label="Tutup kartu nominal"
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 transition-colors hover:text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
                >
                  <ChevronRight className="h-4 w-4 rotate-180" strokeWidth={2.6} />
                </button>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,220px)]">
                <div>
                  <label className="block text-[12px] font-bold text-slate-700 dark:text-slate-200" htmlFor="deposit-amount">
                    {pakaiUsd ? 'Nominal deposit (USD)' : 'Nominal deposit'}
                  </label>
                  {pakaiUsd ? (
                    /* Metode yang menagih dalam USD (PayPal & Heleket): kolom nominal
                       berformat DOLAR. Konversi ke Rupiah memakai kurs server metode itu;
                       yang dikirim ke server tetap Rupiah bulat. */
                    <div className="relative mt-1.5">
                      <span
                        className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-[17px] font-black ${
                          isPaypal ? 'text-[#003087] dark:text-sky-300' : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        $
                      </span>
                      <input
                        id="deposit-amount"
                        inputMode="decimal"
                        autoComplete="off"
                        value={usdText}
                        onChange={(event) => {
                          /* hanya angka + satu titik desimal, maksimal 2 desimal */
                          const bersih = event.target.value
                            .replace(/[^\d.]/g, '')
                            .replace(/(\..*)\./g, '$1')
                            .replace(/^(\d*\.\d{0,2}).*$/, '$1');
                          setUsdText(bersih);
                        }}
                        placeholder={minUsd.toFixed(2)}
                        aria-label="Nominal deposit dalam dolar AS"
                        data-mata-uang="USD"
                        className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3.5 font-mono text-[17px] font-black tabular-nums text-slate-900 outline-none transition-colors focus:border-cyan-400 focus:ring-4 focus:ring-cyan-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                  ) : (
                    <input
                      id="deposit-amount"
                      inputMode="numeric"
                      value={amountText}
                      onChange={(event) => setAmountText(event.target.value.replace(/\D/g, ''))}
                      placeholder={String(min)}
                      aria-label="Nominal deposit dalam Rupiah"
                      data-mata-uang="IDR"
                      className="mt-1.5 h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-[17px] font-black tabular-nums text-slate-900 outline-none transition-colors focus:border-cyan-400 focus:ring-4 focus:ring-cyan-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {pakaiUsd
                      ? nominalCepatUsd.map((nilai) => (
                          <button
                            key={nilai}
                            type="button"
                            onClick={() => setUsdText(String(nilai))}
                            data-nominal-cepat-usd={nilai}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[12px] font-bold text-slate-700 transition-colors hover:border-cyan-300 hover:text-cyan-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            {formatUsd(nilai)}
                          </button>
                        ))
                      : nominalCepat.map((nilai) => (
                          <button
                            key={nilai}
                            type="button"
                            onClick={() => setAmountText(String(nilai))}
                            data-nominal-cepat={nilai}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[12px] font-bold text-slate-700 transition-colors hover:border-cyan-300 hover:text-cyan-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            {formatRupiah(nilai)}
                          </button>
                        ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex items-center justify-between gap-3 py-1.5 text-[12px]">
                    <span className="text-slate-500 dark:text-slate-400">Nominal</span>
                    <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                      {pakaiUsd ? formatUsd(usd) : formatRupiah(amount)}
                    </span>
                  </div>
                  {pakaiUsd ? (
                    <div className="flex items-center justify-between gap-3 border-t border-slate-100 py-1.5 text-[12px] dark:border-slate-800">
                      <span className="text-slate-500 dark:text-slate-400">Setara Rupiah</span>
                      <span className="font-mono font-bold tabular-nums text-slate-700 dark:text-slate-200">{formatRupiah(amount)}</span>
                    </div>
                  ) : null}
                  {isHeleket ? (
                    /* Perkiraan saja: jumlah koin final dikirim Heleket saat invoice dibuat
                       (kurs gateway + komisi), jadi tidak dihitung di browser. */
                    <div className="flex items-center justify-between gap-3 border-t border-slate-100 py-1.5 text-[12px] dark:border-slate-800">
                      <span className="text-slate-500 dark:text-slate-400">Perkiraan {koinHeleket?.koin || 'kripto'}</span>
                      <span className="font-mono font-bold tabular-nums text-slate-700 dark:text-slate-200">
                        {amount > 0 ? `±${(amount / kursKripto).toFixed(2)}` : '—'}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between gap-3 border-t border-slate-100 py-1.5 text-[12px] dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Bonus 3%</span>
                    <span className="font-mono font-bold tabular-nums text-emerald-600">+{formatRupiah(bonus)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-slate-100 py-1.5 text-[12px] dark:border-slate-800">
                    <span className="font-bold text-slate-700 dark:text-slate-200">Saldo masuk</span>
                    <span className="font-mono font-black tabular-nums text-cyan-600">{formatRupiah(amount + bonus)}</span>
                  </div>
                </div>
              </div>

              {errorBuat ? (
                <p role="alert" className="mt-3 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-[11.5px] font-semibold text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40">
                  {errorBuat}
                </p>
              ) : null}

              <button
                type="button"
                disabled={!valid || busy || adaAktif || memuatAktif}
                onClick={() => void konfirmasi()}
                className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-cyan-600 text-[13.5px] font-extrabold text-white shadow-lg shadow-cyan-600/20 transition-all hover:bg-cyan-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {busy ? <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2.6} /> : null}
                {busy ? 'Memproses…' : adaAktif ? 'Selesaikan deposit aktif dulu' : 'Konfirmasi deposit'}
              </button>
              <p className="mt-2 text-[10.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                Tagihan final termasuk biaya gateway tampil pada halaman pembayaran. Invoice tersimpan di akun, termasuk setelah refresh.
                {isPaypal
                  ? ` Nominal diketik dalam USD lalu dikonversi ke Rupiah memakai kurs server (1 USD = ${formatRupiah(kurs)}); tagihan final di PayPal tetap dalam USD.`
                  : ''}
                {isHeleket
                  ? ` Nominal diketik dalam USD seperti tagihan Heleket; saldo masuk dihitung dalam Rupiah memakai kurs server (1 ${koinHeleket?.mataUang || 'USD'} = ${formatRupiah(kursKripto)}). Jumlah koin, jaringan, dan alamat final dikirim Heleket setelah invoice dibuat — kirim persis jumlah itu supaya saldo tidak tertahan.`
                  : ''}
              </p>
            </div>
          ) : null}
        </section>
        </SnowDark>
      </Reveal>

      {/* Skeleton saat memuat daftar channel */}
      {loading ? (
        <p className="mt-4 flex items-center justify-center gap-2 text-[11.5px] font-semibold text-slate-400 dark:text-slate-400">
          <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
          Memuat channel pembayaran…
        </p>
      ) : null}
    </div>
  );
}
