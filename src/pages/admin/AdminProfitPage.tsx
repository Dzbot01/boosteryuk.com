import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Banknote, CircleAlert, Info, Landmark, ReceiptText, TrendingUp, Wallet } from 'lucide-react';
import AdminShell, { adminCard } from './AdminShell';
import { adminDataApi, rupiah, type ProfitData } from '../../services/adminDataApi';

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[12.5px]">
      <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
      <dd className={strong ? 'font-extrabold text-slate-900 dark:text-white' : 'font-semibold text-slate-700 dark:text-slate-200'}>{v}</dd>
    </div>
  );
}

function Card({ icon: Icon, tone, label, value, sub, children }: {
  icon: typeof Wallet; tone: string; label: string; value: string | null; sub?: string; children?: React.ReactNode;
}) {
  return (
    <section className={`${adminCard} flex flex-col p-5`} aria-label={label}>
      <div className="flex items-center gap-3">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white ${tone}`}><Icon className="h-5 w-5" /></span>
        <p className="text-[12.5px] font-bold uppercase tracking-[0.12em] text-slate-400">{label}</p>
      </div>
      {value === null
        ? <span className="mt-4 block h-8 w-40 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
        : <p className="mt-4 font-display text-[28px] font-extrabold leading-none text-slate-900 dark:text-white">{value}</p>}
      {sub && <p className="mt-1.5 text-[12px] text-slate-500 dark:text-slate-400">{sub}</p>}
      {children && <dl className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-700/60">{children}</dl>}
    </section>
  );
}

/**
 * My Profit: penghasilan (SMM + Agen AI + Upgrade + Order OTP), transaksi, deposit masuk, saldo provider.
 * Penghasilan = markup SMM (harga jual web utama − harga asli provider) + sewa Agen AI (harga dasar paket)
 *             + Upgrade Boosteryuk Plus & EXTRA (harga penuh) + margin Order OTP (base_price − biaya
 *               provider max_usd × kurs; berlaku untuk order root domain maupun child panel, sedangkan
 *               markup panel tetap milik pemilik panel). Contoh markup SMM:
 * provider Rp10.000 → dijual Rp12.000 → penghasilan Rp2.000.
 */
export default function AdminProfitPage() {
  const [d, setD] = useState<ProfitData | null>(null);
  const [err, setErr] = useState('');
  const [alert, setAlert] = useState('');
  const [prov2, setProv2] = useState<{balance?: number; idr?: number; fx?: {rate: number; updated_at: number}; message?: string; loading: boolean}>({loading: true});
  const [prov, setProv] = useState<{ balance: number | null; msg: string; loading: boolean }>({ balance: null, msg: '', loading: true });
  const [prov3, setProv3] = useState<{balance?: number | null; currency?: string; message?: string; loading: boolean}>({loading: true});
  const [otp2, setOtp2] = useState<{balance?: number; currency?: string; idr?: number | null; fx?: {rate: number} | null; message?: string; loading: boolean}>({loading: true});

  const load = useCallback(async () => {
    setErr('');
    setProv2(p => ({...p, loading: true}));
    void adminDataApi.provider2Balance().then(b => setProv2(b.ok ? {...b, loading: false} : {loading: false, message: b.message || 'Saldo provider 2 tidak dapat dimuat.'}));
    void adminDataApi.smmgenBalance().then(b => setProv3(b.ok ? {...b, loading: false} : {loading: false, message: b.message || 'Saldo provider Server 3 tidak dapat dimuat.'}));
    setOtp2(o => ({...o, loading: true}));
    void adminDataApi.otpServer2Balance().then(b => setOtp2(b.ok ? {...b, loading: false} : {loading: false, message: b.message || 'Saldo OTP Server 2 tidak dapat dimuat.'}));
    setProv((p) => ({ ...p, loading: true }));
    const [r, b] = await Promise.all([adminDataApi.profit(), adminDataApi.providerHealth()]);
    if (!r.ok) setErr(r.message || 'Gagal memuat data profit.');
    else setD(r);
    setAlert(b.ok && b.shortfall > 0 ? (b.alert_sent ? 'Email alert saldo kurang dikirim ke boosteryukid@gmail.com.' : 'Saldo provider kurang. Email alert dibatasi tiap 6 jam; periksa konfigurasi Resend jika email belum diterima.') : '');
    setProv({ balance: b.ok ? b.balance : null, msg: b.ok ? '' : b.message || 'Saldo provider tidak bisa dimuat.', loading: false });
  }, []);
  useEffect(() => { void load(); }, [load]);

  const inc = d?.income;
  const est = inc?.estimated.orders ?? 0;
  const smmInc = inc?.smm ?? (inc ? { today: inc.recorded.today + inc.estimated.today, month: inc.recorded.month + inc.estimated.month, all: inc.recorded.all + inc.estimated.all, orders: inc.recorded.orders + inc.estimated.orders } : undefined);
  const agentInc = inc?.agent_ai ?? { today: 0, month: 0, all: 0, orders: 0 };
  const upgradeInc = inc?.upgrade ?? { today: 0, month: 0, all: 0, orders: 0 };
  const otpInc = inc?.otp ?? { today: 0, month: 0, all: 0, orders: 0 };
  const dep = d?.deposits;
  const trx = d?.transactions;

  return (
    <AdminShell title="My Profit" desc="Penghasilan dari SMM (markup), sewa Agen AI, paket Upgrade, dan Order OTP — transaksi, deposit masuk, dan saldo provider." loading={!d && !err} onRefresh={() => void load()}>
      {err && <p role="alert" className="mt-5 flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-3 text-[13px] font-semibold text-rose-700 dark:bg-rose-950/40"><CircleAlert className="h-4 w-4" /> {err}</p>}

      {alert && <p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200">{alert}</p>}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Card icon={TrendingUp} tone="bg-emerald-600" label="Penghasilan" value={inc ? rupiah(inc.month) : null} sub="SMM (markup) + Agen AI + Upgrade + Order OTP bulan ini">
          {inc && smmInc && (
            <>
              <Row k="Hari ini" v={rupiah(inc.today)} />
              <Row k="Bulan ini" v={rupiah(inc.month)} />
              <Row k="Total" v={rupiah(inc.all)} strong />
              <Row k="· dari Markup SMM (bulan ini)" v={rupiah(smmInc.month)} />
              <Row k="· dari Sewa Agen AI (bulan ini)" v={rupiah(agentInc.month)} />
              <Row k="· dari Upgrade Plus & EXTRA (bulan ini)" v={rupiah(upgradeInc.month)} />
              <Row k="· dari Order OTP (bulan ini)" v={rupiah(otpInc.month)} />
              <Row k="Markup SMM tercatat" v={`${inc.recorded.orders} pesanan · ${rupiah(inc.recorded.all)}`} />
              {est > 0 && <Row k="Estimasi pesanan lama" v={`${est} pesanan · ${rupiah(inc.estimated.all)}`} />}
              <Row k="Agen AI (total)" v={`${agentInc.orders} pesanan · ${rupiah(agentInc.all)}`} />
              <Row k="Upgrade Plus & EXTRA (total)" v={`${upgradeInc.orders} pesanan · ${rupiah(upgradeInc.all)}`} />
              <Row k="Order OTP (total)" v={`${otpInc.orders} order selesai · ${rupiah(otpInc.all)}`} />
            </>
          )}
        </Card>

        <Card icon={ReceiptText} tone="bg-cyan-600" label="Data transaksi" value={trx ? rupiah(trx.month.omzet) : null} sub={trx ? `${trx.month.n} transaksi bulan ini (tanpa yang batal)` : undefined}>
          {trx && (
            <>
              <Row k="Hari ini" v={`${trx.today.n} · ${rupiah(trx.today.omzet)}`} />
              <Row k="Layanan SMM (total)" v={`${trx.smm.n} · ${rupiah(trx.smm.omzet)}`} />
              <Row k="Agen AI, NexSpace, OTP, Upgrade" v={`${trx.lain.n} · ${rupiah(trx.lain.omzet)}`} />
              <Row k="Dibatalkan" v={`${trx.batal} pesanan`} />
              <div className="pt-1"><Link to="/admin/orders" className="inline-flex items-center gap-1 text-[12px] font-bold text-cyan-700 hover:underline dark:text-cyan-400">Lihat Data Pesanan <ArrowUpRight className="h-3.5 w-3.5" /></Link></div>
            </>
          )}
        </Card>

        {/* Top up manual admin TIDAK lagi dihitung sebagai deposit masuk (atas permintaan admin) —
            angka di kartu ini murni deposit gateway. */}
        <Card icon={Banknote} tone="bg-violet-600" label="Deposit masuk" value={dep ? rupiah(dep.month) : null} sub="Bulan ini (deposit gateway)">
          {dep && (
            <>
              <Row k="Hari ini" v={rupiah(dep.today)} />
              <Row k="Gateway bulan ini" v={`${dep.count_month} deposit · ${rupiah(dep.month)}`} />
              <Row k="Total semua" v={rupiah(dep.all)} strong />
              <div className="pt-1"><Link to="/admin/deposit" className="inline-flex items-center gap-1 text-[12px] font-bold text-cyan-700 hover:underline dark:text-cyan-400">Lihat Data Deposit <ArrowUpRight className="h-3.5 w-3.5" /></Link></div>
            </>
          )}
        </Card>

        <Card icon={Landmark} tone="bg-cyan-700" label="Saldo provider 2" value={prov2.loading ? null : prov2.balance === undefined ? '—' : `USD ${prov2.balance.toLocaleString('en-US', {maximumFractionDigits: 5})}`} sub={prov2.message || 'Saldo Naizop (USD) dan estimasi rupiah berdasarkan kurs referensi harian'}>
          {prov2.idr !== undefined && <Row k="Estimasi rupiah" v={rupiah(prov2.idr)} />}
          {prov2.fx && <><Row k="Kurs 1 USD" v={rupiah(prov2.fx.rate)} /><Row k="Pembaruan kurs" v={new Date(prov2.fx.updated_at * 1000).toLocaleString('id-ID', {timeZone: 'Asia/Jakarta'}) + ' WIB'} /></>}
        </Card>

        <Card icon={Landmark} tone="bg-indigo-600" label="Saldo provider Server 3" value={prov3.loading ? null : prov3.balance === undefined || prov3.balance === null ? '—' : `USD ${Number(prov3.balance).toLocaleString('en-US', {maximumFractionDigits: 5})}`} sub={prov3.message || 'Saldo provider Server 3 (USD) — penyedia opsi Server 3 di halaman Buat Pesanan'} />

        <Card icon={Landmark} tone="bg-teal-700" label="Saldo OTP Server 2" value={otp2.loading ? null : otp2.balance === undefined ? '—' : `USD ${otp2.balance.toLocaleString('en-US', {maximumFractionDigits: 4})}`} sub={otp2.message || 'Saldo akun OTP Server 2 (SMSCODE v2, USD/IDR) — hanya terlihat di admin'}>
          {otp2.idr !== undefined && otp2.idr !== null && <Row k="Saldo ledger IDR" v={rupiah(otp2.idr)} />}
          {otp2.fx && <Row k="Kurs 1 USD" v={rupiah(otp2.fx.rate)} />}
        </Card>

        <Card icon={Landmark} tone="bg-slate-800" label="Saldo provider" value={prov.loading ? null : prov.balance === null ? '—' : rupiah(prov.balance)} sub={prov.msg || 'Saldo akun provider layanan SMM (realtime)'}>
          {d && (
            <>
              <Row k="Total saldo semua user" v={rupiah(d.users.balance)} />
              <Row k="Jumlah user" v={d.users.total.toLocaleString('id-ID')} />
              {prov.balance !== null && (
                <Row k="Selisih saldo provider − saldo user" v={rupiah(prov.balance - d.users.balance)} strong />
              )}
            </>
          )}
        </Card>
      </div>

      <p className="mt-5 flex gap-2 rounded-xl bg-slate-100 px-4 py-3 text-[12px] leading-relaxed text-slate-600 dark:bg-slate-800 dark:text-slate-300">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Penghasilan = <b>markup SMM</b> (harga jual web − harga asli provider, mis. provider Rp10.000 dijual Rp12.000 → Rp2.000)
          + <b>sewa Agen AI</b> (harga dasar paket per bulan × durasi)
          + <b>Upgrade Plus &amp; EXTRA</b> (harga penuh paket).
          Pesanan batal tidak dihitung. Markup child panel adalah milik pemilik panel dan tidak termasuk di sini.
          {est > 0 && ' Pesanan lama sebelum pencatatan otomatis diperkirakan dengan markup tetap Rp4.425 per 1.000.'}
        </span>
      </p>
    </AdminShell>
  );
}
