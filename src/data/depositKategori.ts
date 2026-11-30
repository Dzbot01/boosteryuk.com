import type { PaymentChannel } from '../services/tripay';

/**
 * =============================================================
 *  KATEGORI & KANAL DEPOSIT — pemetaan channel → menu deposit
 * -------------------------------------------------------------
 *  Halaman /deposit memakai lima menu tetap sesuai desain:
 *    Bank Indonesia · QR · E-Wallet · Kartu · Crypto
 *  Channel dari gateway (Tripay) dikelompokkan ke salah satu menu
 *  berdasarkan kode lalu `group` respon API. Channel yang tidak
 *  cocok dengan kelima menu (mis. Convenience Store) masuk menu
 *  tambahan "Lainnya" yang hanya dirender bila ada isinya, supaya
 *  tidak ada metode aktif yang hilang dari tampilan.
 *
 *  PayPal adalah metode milik sendiri (bukan channel Tripay):
 *  selalu tersedia di menu E-Wallet dengan ikon merek PayPal dan
 *  diproses lewat php-api/paypal.php (Orders v2, intent CAPTURE).
 *
 *  Heleket (kripto) juga metode milik sendiri: selalu tersedia di menu
 *  Crypto dan diproses lewat php-api/heleket.php (invoice kripto +
 *  webhook lewat Worker /api/heleket-webhook).
 * ============================================================= */

export type IdKategoriDeposit = 'bank' | 'qr' | 'ewallet' | 'kartu' | 'crypto' | 'lainnya';
export type PenyediaDeposit = 'tripay' | 'paypal' | 'heleket';

export interface KategoriDeposit {
  id: IdKategoriDeposit;
  label: string;
  /** Penjelasan singkat di bawah baris menu. */
  petunjuk: string;
}

/** Lima menu tetap — selalu dirender walau kategorinya kosong. */
export const KATEGORI_DEPOSIT: KategoriDeposit[] = [
  { id: 'bank', label: 'Bank Indonesia', petunjuk: 'Virtual account & transfer bank dalam negeri.' },
  { id: 'qr', label: 'QR', petunjuk: 'Scan QRIS dari e-wallet atau m-banking apa pun.' },
  { id: 'ewallet', label: 'E-Wallet', petunjuk: 'Dompet digital Indonesia dan PayPal.' },
  { id: 'kartu', label: 'Kartu', petunjuk: 'Kartu kredit atau debit Visa / Mastercard.' },
  { id: 'crypto', label: 'Crypto', petunjuk: 'Aset kripto lewat gateway pembayaran.' },
];

/** Menu cadangan untuk channel di luar lima kategori di atas. */
export const KATEGORI_LAINNYA: KategoriDeposit = {
  id: 'lainnya',
  label: 'Lainnya',
  petunjuk: 'Gerai ritel dan metode lain yang sedang aktif.',
};

/** Channel dengan penyedia (gateway) yang memprosesnya. */
export interface KanalDeposit extends PaymentChannel {
  provider: PenyediaDeposit;
  /** Ikon bawaan aplikasi; dipakai bila channel tidak punya icon_url. */
  ikonLokal?: 'paypal' | 'heleket';
}

/* ----------------------------- PayPal ----------------------------- */

/** Batas nominal PayPal: konversi ke USD membuat nominal kecil tidak praktis. */
export const PAYPAL_MINIMUM = 50000;
export const PAYPAL_MAKSIMUM = 10000000;
/**
 * Kurs tampilan bila server belum mengirim kurs (angka final tetap dari server).
 * Sumber: kurs tengah Bank Indonesia / JISDOR terbaru 2026 (Rp 18.375 per USD,
 * per 30 November 2026; kisaran sepekan Rp 18.200 - Rp 18.400).
 */
export const PAYPAL_KURS_FALLBACK = 18375;
/** Tanggal acuan kurs fallback di atas (ditampilkan sebagai keterangan). */
export const PAYPAL_KURS_TANGGAL = 'kurs tengah BI/JISDOR 2026';

export const PAYPAL_CHANNEL: KanalDeposit = {
  group: 'E-Wallet',
  code: 'PAYPAL',
  name: 'PayPal',
  type: 'direct',
  fee_merchant: { flat: 0, percent: 0 },
  fee_customer: { flat: 0, percent: 0 },
  total_fee: { flat: 0, percent: 0 },
  minimum_amount: PAYPAL_MINIMUM,
  maximum_amount: PAYPAL_MAKSIMUM,
  active: true,
  provider: 'paypal',
  ikonLokal: 'paypal',
};

/* --------------------------- Heleket --------------------------- */

/** Batas nominal deposit kripto (Rupiah) — sama dengan batas deposit PayPal. */
export const HELEKET_MINIMUM = 50000;
export const HELEKET_MAKSIMUM = 10000000;
/**
 * Kurs tampilan bila server belum mengirim kurs (angka final tetap dari server).
 * Sama dengan deposit PayPal: kurs tengah BI/JISDOR 2026, Rp 18.375 per USD.
 */
export const HELEKET_KURS_FALLBACK = 18375;

export const HELEKET_CHANNEL: KanalDeposit = {
  group: 'Crypto',
  code: 'HELEKET',
  name: 'Heleket · Kripto',
  type: 'direct',
  fee_merchant: { flat: 0, percent: 0 },
  fee_customer: { flat: 0, percent: 0 },
  total_fee: { flat: 0, percent: 0 },
  minimum_amount: HELEKET_MINIMUM,
  maximum_amount: HELEKET_MAKSIMUM,
  active: true,
  provider: 'heleket',
  ikonLokal: 'heleket',
};

/** Channel gateway dibungkus jadi KanalDeposit, lalu metode milik sendiri ditambahkan. */
export function daftarKanal(channels: PaymentChannel[]): KanalDeposit[] {
  const kanals: KanalDeposit[] = channels.map((channel) => ({ ...channel, provider: 'tripay' as const }));
  if (!kanals.some((kanal) => kanal.code.toUpperCase() === 'PAYPAL')) kanals.push(PAYPAL_CHANNEL);
  if (!kanals.some((kanal) => kanal.code.toUpperCase() === 'HELEKET')) kanals.push(HELEKET_CHANNEL);
  return kanals;
}

/* --------------------------- Pemetaan ---------------------------- */

const POLA_KODE: { id: IdKategoriDeposit; pola: RegExp }[] = [
  { id: 'crypto', pola: /^HELEKET$/ },
  { id: 'qr', pola: /^QRIS|^QR[A-Z0-9]*$/ },
  { id: 'ewallet', pola: /^PAYPAL$/ },
  { id: 'kartu', pola: /CARD|KARTU|^CC$/ },
  { id: 'crypto', pola: /CRYPTO|COIN|BTC|ETH|USDT/ },
  { id: 'bank', pola: /VA$|^VA|BANK/ },
];

const POLA_GRUP: { id: IdKategoriDeposit; pola: RegExp }[] = [
  { id: 'qr', pola: /qris|\bqr\b/i },
  { id: 'ewallet', pola: /e-?wallet|dompet|wallet/i },
  { id: 'kartu', pola: /card|kartu|credit/i },
  { id: 'crypto', pola: /crypto|kripto|coin/i },
  { id: 'bank', pola: /virtual account|bank|internet banking/i },
];

/** Tentukan menu kategori sebuah channel: kode channel menang atas `group`. */
export function kategoriKanal(kanal: KanalDeposit): IdKategoriDeposit {
  const kode = kanal.code.toUpperCase();
  const dariKode = POLA_KODE.find((item) => item.pola.test(kode));
  if (dariKode) return dariKode.id;
  const grup = kanal.group || '';
  const dariGrup = POLA_GRUP.find((item) => item.pola.test(grup));
  return dariGrup ? dariGrup.id : 'lainnya';
}

export interface KelompokKategori {
  kategori: KategoriDeposit;
  kanals: KanalDeposit[];
}

/**
 * Susun daftar menu: lima kategori tetap (urut desain) ditambah
 * "Lainnya" hanya bila ada channel yang tidak masuk kelimanya.
 */
export function kelompokKategori(kanals: KanalDeposit[]): KelompokKategori[] {
  const perKategori = new Map<IdKategoriDeposit, KanalDeposit[]>();
  kanals.forEach((kanal) => {
    const id = kategoriKanal(kanal);
    const list = perKategori.get(id) ?? [];
    list.push(kanal);
    perKategori.set(id, list);
  });
  const hasil: KelompokKategori[] = KATEGORI_DEPOSIT.map((kategori) => ({
    kategori,
    kanals: perKategori.get(kategori.id) ?? [],
  }));
  const lainnya = perKategori.get('lainnya') ?? [];
  if (lainnya.length) hasil.push({ kategori: KATEGORI_LAINNYA, kanals: lainnya });
  return hasil;
}

/** Cari channel (gateway maupun PayPal) berdasarkan kode/slug URL. */
export function findKanal(kanals: KanalDeposit[], code: string | undefined): KanalDeposit | null {
  if (!code) return null;
  const target = decodeURIComponent(code).toUpperCase();
  return kanals.find((kanal) => kanal.code.toUpperCase() === target) ?? null;
}

/* --------------------------- Deskripsi --------------------------- */

const DESKRIPSI_KODE: Record<string, string> = {
  HELEKET:
    'Bayar deposit pakai kripto lewat Heleket. Nominal Rupiah ditukar ke koin dengan kurs server saat invoice dibuat, lalu kamu mengirim koin ke alamat yang muncul. Saldo masuk otomatis setelah transaksi terkonfirmasi di jaringan — biasanya beberapa menit.',
  PAYPAL:
    'Bayar pakai akun PayPal. Nominal Rupiah dikonversi ke mata uang akun PayPal dengan kurs server, lalu saldo masuk otomatis begitu pembayaran berstatus COMPLETED.',
  ALFAMART: 'Bayar di kasir Alfamart dengan menyebutkan kode pembayaran yang muncul di halaman deposit.',
  ALFAMIDI: 'Bayar di kasir Alfamidi dengan menyebutkan kode pembayaran yang muncul di halaman deposit.',
  INDOMARET: 'Bayar di kasir Indomaret dengan menyebutkan kode pembayaran yang muncul di halaman deposit.',
};

const DESKRIPSI_KATEGORI: Record<IdKategoriDeposit, string> = {
  bank: 'Transfer ke nomor virtual account lewat m-banking, ATM, atau teller. Nomor rekening tujuan tampil di halaman pembayaran setelah konfirmasi.',
  qr: 'Scan kode QRIS dari aplikasi e-wallet atau m-banking apa pun. Pembayaran terverifikasi otomatis dan saldo langsung masuk.',
  ewallet: 'Bayar memakai saldo dompet digital. Instruksi lengkap tampil di halaman pembayaran setelah konfirmasi.',
  kartu: 'Bayar memakai kartu kredit atau debit berlogo Visa / Mastercard melalui halaman pembayaran gateway.',
  crypto: 'Kirim aset kripto sesuai alamat dan jaringan yang ditampilkan gateway. Konfirmasi jaringan bisa memakan waktu beberapa menit.',
  lainnya: 'Selesaikan pembayaran mengikuti instruksi yang tampil di halaman pembayaran setelah konfirmasi.',
};

/** Kalimat penjelasan pada kartu channel yang sedang dipilih. */
export function deskripsiKanal(kanal: KanalDeposit): string {
  const dariKode = DESKRIPSI_KODE[kanal.code.toUpperCase()];
  if (dariKode) return dariKode;
  const kategori = kategoriKanal(kanal);
  if (kategori === 'bank') {
    return `Transfer ke virtual account ${kanal.name}. Nomor tujuan tampil di halaman pembayaran setelah konfirmasi, dan saldo masuk otomatis begitu pembayaran terverifikasi.`;
  }
  if (kategori === 'qr') {
    return `${kanal.name} — scan QRIS dari aplikasi e-wallet atau m-banking apa pun. Halaman berikutnya menampilkan QR, detail deposit, waktu tunggu, dan tombol cek status.`;
  }
  return DESKRIPSI_KATEGORI[kategori];
}
