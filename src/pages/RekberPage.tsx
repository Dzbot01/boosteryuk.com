import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle, CheckCircle2, ChevronRight, FileText, LoaderCircle, RefreshCw, ShieldCheck,
  ShoppingCart, Stamp, Users,
} from 'lucide-react';
import Seo from '../components/Seo';
import Reveal from '../components/Reveal';
import TransactionButton from '../components/TransactionButton';
import { useAuth } from '../context/AuthContext';
import {
  rekberApi, rekberMeteraiRequired, rekberServiceFee, rekberTotalAmount, REKBER_METERAI_FEE, rupiah,
  type RekberRoom,
} from '../services/rekberApi';

const COLOR = {
  primary: 'var(--by-primary)',
  dark: 'var(--by-ink)',
  secondary: 'var(--by-ink-2)',
  border: 'var(--by-line)',
  surface: 'var(--by-surface)',
};

const SYARAT = [
  'Jasa Rekber (Rekening Bersama) membantu transaksi penjual dan pembeli agar dana ditahan aman sampai barang diterima dan disetujui.',
  'Isi nama lengkap penjual, nama lengkap pembeli, pilih Peran Anda, serta item/barang dan harga barang dengan benar.',
  'Setelah Pesan berhasil, Anda masuk ke Room chat. Bagikan tombol Undang (URL undangan sesi sementara berlaku 24 jam, otomatis untuk peran sebaliknya) agar pihak lawan transaksi otomatis masuk ke room.',
  'Pembuat room menekan Ready di pojok kanan atas room chat untuk memanggil Admin Rekber lewat email; Admin akan segera bergabung.',
  'Bila Penjual, Pembeli, dan Admin Rekber sudah bergabung, Admin menekan tombol payment di prompt bar untuk membuat link payment sebesar harga barang ditambah biaya jasa.',
  'Setelah pembayaran sukses, sistem otomatis mengirim pesan konfirmasi pembayaran sukses ke room chat.',
  'Biaya jasa (fee admin) dari harga barang: Rp10.000 → Rp3.000; Rp50.000 ke atas → Rp5.000; Rp1.000.000 ke atas → Rp15.000. Harga total = harga barang + biaya jasa (+ e-Meterai bila dipilih).',
  'Harga barang di atas Rp1.000.000 WAJIB menambahkan Surat Perjanjian Bermeterai Resmi (e-Meterai Peruri) + Rp15.000.',
];

const STATUS_LABEL: Record<string, string> = {
  menunggu: 'Menunggu undangan',
  ready: 'Ready · menunggu admin',
  menunggu_pembayaran: 'Menunggu payment',
  dibayar: 'Dibayar',
};

export default function RekberPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [sellerName, setSellerName] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [peran, setPeran] = useState<'penjual' | 'pembeli'>('pembeli');
  const [itemName, setItemName] = useState('');
  const [priceRaw, setPriceRaw] = useState('');
  const [withMeterai, setWithMeterai] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [rooms, setRooms] = useState<RekberRoom[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);

  const price = Number(priceRaw.replace(/[^0-9]/g, '')) || 0;
  const meteraiWajib = rekberMeteraiRequired(price);
  const meteraiAktif = meteraiWajib || withMeterai;
  const serviceFee = rekberServiceFee(price);
  const meteraiFee = meteraiAktif ? REKBER_METERAI_FEE : 0;
  const totalFee = serviceFee + meteraiFee;
  const totalAmount = rekberTotalAmount(price, meteraiAktif);
  const inviteRole = peran === 'penjual' ? 'pembeli' : 'penjual';

  const valid = useMemo(() =>
    sellerName.trim().length >= 2 && buyerName.trim().length >= 2 && itemName.trim().length >= 2 &&
    price >= 10000 && price <= 100000000 && agreed,
    [sellerName, buyerName, itemName, price, agreed],
  );

  const loadRooms = useCallback(async () => {
    if (!user) { setRooms([]); return; }
    setRoomsLoading(true);
    const res = await rekberApi.myRooms();
    setRooms(res.ok ? (res.rooms || []) : []);
    setRoomsLoading(false);
  }, [user]);

  useEffect(() => {
    void loadRooms();
    const timer = window.setInterval(() => { void loadRooms(); }, 10000);
    return () => window.clearInterval(timer);
  }, [loadRooms]);

  const handleOrder = async () => {
    if (!user) { setNotice('Silakan login terlebih dahulu untuk memesan Jasa Rekber.'); return; }
    if (!valid) return;
    setLoading(true);
    setNotice('');
    const res = await rekberApi.create({
      seller_name: sellerName.trim(),
      buyer_name: buyerName.trim(),
      peran,
      item_name: itemName.trim(),
      item_price: price,
      with_meterai: meteraiAktif,
    });
    setLoading(false);
    if (!res.ok || !res.room) {
      setNotice(res.message || 'Gagal membuat room Jasa Rekber.');
      return;
    }
    navigate(`/rekber/room/${encodeURIComponent(res.room.id)}`);
  };

  return (
    <div className="min-h-screen pb-20 pt-6">
      <Seo title="Jasa Rekber — Jasa Rekening Bersama | Boosteryuk" description="Layanan Jasa Rekening Bersama (Rekber) Boosteryuk dengan room chat, undangan sesi, dan payment." />
      <Reveal>
        <div className="mx-auto w-full max-w-3xl px-4">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl" style={{ background: 'color-mix(in srgb, var(--by-primary) 16%, transparent)', color: COLOR.primary }}>
              <ShieldCheck className="h-6 w-6" strokeWidth={2} />
            </div>
            <div>
              <h1 className="text-[22px] font-extrabold tracking-tight" style={{ color: COLOR.dark }}>Jasa Rekber</h1>
              <p className="text-[12.5px]" style={{ color: COLOR.secondary }}>Jasa Rekening Bersama — transaksi penjual &amp; pembeli lebih aman</p>
            </div>
          </div>

          {/* Modal card: Syarat dan Ketentuan layanan */}
          <section data-rekber-terms="true" className="rounded-2xl border p-5 shadow-lg sm:p-6"
            style={{ borderColor: COLOR.border, background: COLOR.surface }}>
            <div className="mb-3 flex items-center gap-2">
              <FileText className="h-5 w-5" style={{ color: COLOR.primary }} />
              <h2 className="text-[15px] font-bold" style={{ color: COLOR.dark }}>Syarat dan Ketentuan layanan</h2>
            </div>
            <ol className="space-y-2 text-[12.5px] leading-relaxed" style={{ color: COLOR.secondary }}>
              {SYARAT.map((text, i) => (
                <li key={i} className="flex gap-2.5" data-rekber-syarat={i + 1}>
                  <span className="font-bold" style={{ color: COLOR.primary }}>{i + 1}.</span>
                  <span>{text}</span>
                </li>
              ))}
            </ol>
          </section>

          {/* Modal form pemesanan di bawahnya */}
          <section data-rekber-form="true" className="mt-5 rounded-2xl border p-5 shadow-lg sm:p-6"
            style={{ borderColor: COLOR.border, background: COLOR.surface }}>
            <h2 className="mb-4 text-[15px] font-bold" style={{ color: COLOR.dark }}>Form Pemesanan Jasa Rekber</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-semibold" style={{ color: COLOR.secondary }}>Nama lengkap penjual</span>
                <input value={sellerName} onChange={(e) => setSellerName(e.target.value)} maxLength={120} placeholder="Nama lengkap penjual"
                  className="w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none focus:ring-2"
                  style={{ borderColor: COLOR.border, background: 'transparent', color: COLOR.dark }} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-semibold" style={{ color: COLOR.secondary }}>Nama lengkap pembeli</span>
                <input value={buyerName} onChange={(e) => setBuyerName(e.target.value)} maxLength={120} placeholder="Nama lengkap pembeli"
                  className="w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none focus:ring-2"
                  style={{ borderColor: COLOR.border, background: 'transparent', color: COLOR.dark }} />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-[12px] font-semibold" style={{ color: COLOR.secondary }}>Peran</span>
                <select value={peran} onChange={(e) => setPeran(e.target.value === 'penjual' ? 'penjual' : 'pembeli')}
                  data-rekber-peran="true"
                  className="w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none focus:ring-2"
                  style={{ borderColor: COLOR.border, background: 'transparent', color: COLOR.dark }}>
                  <option value="penjual">Penjual</option>
                  <option value="pembeli">Pembeli</option>
                </select>
                <span className="mt-1 block text-[11px]" style={{ color: COLOR.secondary }}>
                  Pilih peran Anda sebagai pembuat room · undangan otomatis untuk peran <b>{inviteRole === 'penjual' ? 'Penjual' : 'Pembeli'}</b>.
                </span>
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-[12px] font-semibold" style={{ color: COLOR.secondary }}>Item/Barang yang dijual</span>
                <input value={itemName} onChange={(e) => setItemName(e.target.value)} maxLength={255} placeholder="Contoh: iPhone 15 Pro Max 256GB"
                  className="w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none focus:ring-2"
                  style={{ borderColor: COLOR.border, background: 'transparent', color: COLOR.dark }} />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-[12px] font-semibold" style={{ color: COLOR.secondary }}>Harga Item/Barang</span>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] font-semibold" style={{ color: COLOR.secondary }}>Rp</span>
                  <input value={priceRaw ? new Intl.NumberFormat('id-ID').format(price) : ''}
                    onChange={(e) => setPriceRaw(e.target.value.replace(/[^0-9]/g, ''))}
                    inputMode="numeric" placeholder="10000" data-rekber-harga="true"
                    className="w-full rounded-xl border py-2.5 pl-10 pr-3 text-[13px] outline-none focus:ring-2"
                    style={{ borderColor: COLOR.border, background: 'transparent', color: COLOR.dark }} />
                </div>
                <span className="mt-1 block text-[11px]" style={{ color: COLOR.secondary }}>
                  Minimal Rp10.000 · Biaya jasa Rp3.000 (&lt;Rp50.000) · Rp5.000 (Rp50.000+) · Rp15.000 (Rp1.000.000+)
                </span>
              </label>
            </div>

            {/* Add-on checklist e-Meterai */}
            <div className="mt-4 rounded-xl border p-3.5" style={{ borderColor: COLOR.border }}>
              <label className={`flex items-start gap-2.5 ${meteraiWajib ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
                <input type="checkbox" data-rekber-meterai="true"
                  checked={meteraiAktif}
                  disabled={meteraiWajib}
                  onChange={(e) => setWithMeterai(e.target.checked)}
                  className="mt-0.5 h-[17px] w-[17px] shrink-0 rounded"
                  style={{ accentColor: COLOR.primary }} />
                <span className="text-[12.5px] font-semibold leading-snug" style={{ color: COLOR.dark }}>
                  Tambah Surat Perjanjian Bermeterai Resmi (e-Meterai Peruri) + Rp 15.000
                </span>
              </label>
              <ul className="ml-7 mt-2 space-y-1 text-[11.5px]" style={{ color: COLOR.secondary }}>
                <li className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color: COLOR.primary }} /> Dokumen sah di pengadilan</li>
                <li className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color: COLOR.primary }} /> Ada nomor seri Peruri &amp; bisa diverifikasi</li>
              </ul>
              {meteraiWajib && (
                <p className="ml-7 mt-2 flex items-center gap-1.5 text-[11.5px] font-semibold text-rose-500">
                  <Stamp className="h-3.5 w-3.5" /> Wajib dipilih untuk harga barang di atas Rp1.000.000
                </p>
              )}
            </div>

            {/* Rincian harga total = harga barang + biaya jasa/fee admin */}
            <div className="mt-4 space-y-1.5 rounded-xl border p-3.5 text-[12.5px]" style={{ borderColor: COLOR.border }}>
              <div className="flex justify-between" style={{ color: COLOR.secondary }}>
                <span>Harga barang</span><span>{rupiah(price)}</span>
              </div>
              <div className="flex justify-between" style={{ color: COLOR.secondary }}>
                <span>Biaya jasa (fee admin)</span><span>{rupiah(serviceFee)}</span>
              </div>
              {meteraiAktif && (
                <div className="flex justify-between" style={{ color: COLOR.secondary }}>
                  <span>e-Meterai Peruri</span><span>{rupiah(meteraiFee)}</span>
                </div>
              )}
              <div className="flex justify-between" style={{ color: COLOR.secondary }}>
                <span>Total biaya jasa (fee admin)</span><span>{rupiah(totalFee)}</span>
              </div>
              <div className="flex justify-between border-t pt-2 text-[14px] font-extrabold" style={{ borderColor: COLOR.border, color: COLOR.dark }} data-rekber-total="true">
                <span>Harga total (harga barang + biaya jasa)</span><span>{rupiah(totalAmount)}</span>
              </div>
              <p className="text-[11px]" style={{ color: COLOR.secondary }}>
                Harga total dibayar melalui tombol payment oleh Pembeli setelah Penjual, Pembeli, dan Admin Rekber bergabung di room.
              </p>
            </div>

            <label className="mt-4 flex cursor-pointer items-start gap-2">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-[15px] w-[15px] shrink-0 rounded" style={{ accentColor: COLOR.primary }} />
              <span className="text-[12.5px]" style={{ color: COLOR.secondary }}>Saya telah membaca dan menyetujui Syarat dan Ketentuan layanan Jasa Rekber.</span>
            </label>

            <TransactionButton
              onClick={() => void handleOrder()}
              disabled={loading || !user || !valid}
              className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[14px] font-bold text-white shadow-lg shadow-cyan-600/20 transition-all hover:opacity-90 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <><LoaderCircle className="h-4 w-4 animate-spin" /> Memproses…</>
              ) : (
                <><ShoppingCart className="h-4 w-4" strokeWidth={2.4} /> Pesan</>
              )}
            </TransactionButton>

            {notice && (
              <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-rose-300/60 bg-rose-50 px-3 py-2.5 text-[12px] text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {notice}
              </p>
            )}
          </section>

          {/* Modal room aktif: tetap bisa masuk kembali setelah refresh / keluar halaman */}
          <section data-rekber-active-rooms="true" className="mt-5 rounded-2xl border p-5 shadow-lg sm:p-6"
            style={{ borderColor: COLOR.border, background: COLOR.surface }}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-[15px] font-bold" style={{ color: COLOR.dark }}>
                <Users className="h-4 w-4" style={{ color: COLOR.primary }} /> Room Aktif Saya
              </h2>
              <button type="button" onClick={() => void loadRooms()} aria-label="Muat ulang room aktif"
                className="rounded-lg border p-1.5" style={{ borderColor: COLOR.border, color: COLOR.secondary }}>
                <RefreshCw className={`h-3.5 w-3.5 ${roomsLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
            {!user ? (
              <p className="text-[12.5px]" style={{ color: COLOR.secondary }}>Login untuk melihat room aktif Anda.</p>
            ) : rooms.length === 0 ? (
              <p className="text-[12.5px]" style={{ color: COLOR.secondary }}>Belum ada room aktif. Buat pesanan di atas atau buka tautan undangan untuk bergabung.</p>
            ) : (
              <div className="space-y-2.5">
                {rooms.map((room) => (
                  <div key={room.id} data-rekber-my-room={room.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5"
                    style={{ borderColor: COLOR.border }}>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[12px] font-bold" style={{ color: COLOR.dark }}>{room.id}</span>
                        <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10.5px] font-bold" style={{ color: COLOR.primary }}>
                          {STATUS_LABEL[room.status] || room.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-[12.5px] font-semibold" style={{ color: COLOR.dark }}>{room.item_name}</p>
                      <p className="text-[11.5px]" style={{ color: COLOR.secondary }}>
                        Penjual: {room.seller_name} · Pembeli: {room.buyer_name} · Peran Anda: {room.viewer_role || 'Admin'}
                      </p>
                      <p className="text-[11.5px]" style={{ color: COLOR.secondary }}>
                        Harga total: <b style={{ color: COLOR.dark }}>{rupiah(room.total_amount)}</b> (barang {rupiah(room.item_price)} + fee {rupiah(room.total_fee)})
                      </p>
                    </div>
                    <button type="button" onClick={() => navigate(`/rekber/room/${encodeURIComponent(room.id)}`)}
                      data-rekber-masuk-room={room.id}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl px-3.5 py-2 text-[12.5px] font-bold text-white"
                      style={{ background: COLOR.primary }}>
                      Masuk Room <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </Reveal>
    </div>
  );
}
