import AdminDataDot from '../../components/AdminDataDot';
import { useAdminNotifications } from '../../context/AdminNotificationsContext';
import { useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { Award, Gift, Settings, Server, Shield, ArrowUpRight, Database, DollarSign, Globe, Banknote, Crown, ClipboardList, Users, Wallet } from 'lucide-react';
import { nexspaceApi } from '../../services/nexspaceApi';
import { withdrawApi } from '../../services/childPanelApi';
import { brandAmbassadorApi } from '../../services/brandAmbassadorApi';
import Reveal from '../../components/Reveal';
import { useAuth } from '../../context/AuthContext';
import { useSiteSettings } from '../../context/SiteSettingsContext';
import { IS_CHILD_PANEL } from '../../lib/apiBase';

const CARDS = [
  {path:'/admin/events',icon:Gift,title:'Kelola Event',desc:'Atur jadwal, hitung mundur dan status event.',color:'from-violet-600 to-fuchsia-600'},
  {
    path: '/admin/orders',
    icon: ClipboardList,
    title: 'Data Pesanan',
    desc: 'Pesanan semua user lengkap dengan data user; refill & cek status pesanan SMM.',
    color: 'from-cyan-600 to-blue-700',
  },
  { path: '/admin/squad-verified-ml', icon: ClipboardList, title: 'Squad Verified ML Order', desc: 'Pesanan squad Mobile Legend beserta nama squad.', color: 'from-cyan-600 to-blue-700' },
  {
    path: '/admin/users',
    icon: Users,
    title: 'Data User',
    desc: 'Semua user di database: tambah / kurangi saldo dan edit data user.',
    color: 'from-indigo-500 to-indigo-700',
  },
  {
    path: '/admin/deposit',
    icon: Wallet,
    title: 'Data Deposit',
    desc: '10 deposit terbaru semua user, realtime dari database.',
    color: 'from-violet-500 to-fuchsia-700',
  },
  {
    path: '/admin/profit',
    icon: DollarSign,
    title: 'My Profit',
    desc: 'Penghasilan markup SMM, transaksi, deposit masuk, dan saldo provider.',
    color: 'from-emerald-500 to-emerald-700',
  },
  {
    path: '/admin/website',
    icon: Settings,
    title: 'Pengaturan Website',
    desc: 'Ubah logo, nama brand, footer, musik, dan papan informasi.',
    color: 'from-cyan-500 to-cyan-700',
  },
  {
    path: '/admin/child-panel',
    icon: Globe,
    title: 'Child Panel',
    desc: 'Kloning website di subdomain: logo, tema, slider, markup harga & voice.',
    color: 'from-violet-500 to-violet-700',
  },
  {
    path: '/admin/withdraw',
    icon: Banknote,
    title: 'Request Withdraw Child Panel',
    desc: 'Pencairan pendapatan pemilik child panel: detail tujuan transfer, tandai dibayar / tolak.',
    color: 'from-amber-500 to-orange-600',
  },
  {
    path: '/admin/brand-ambassador',
    icon: Award,
    title: 'Brand Ambassador',
    desc: 'Data user role Brand Ambassador, tanggal bergabung, pendapatan komisi 30%, dan request withdraw.',
    color: 'from-emerald-500 to-teal-600',
  },
  {
    path: '/admin/nexspace',
    icon: Crown,
    title: 'NexSpace Pro Request',
    desc: 'Pesanan NexSpace Pro yang menunggu data login: isi host, username, password — otomatis tampil ke pemesan.',
    color: 'from-slate-700 to-cyan-800',
  },
  {
    path: '/admin/server',
    icon: Server,
    title: 'Server Panel',
    desc: 'Pantau latensi API yang dipakai & tutup/buka akses order per server.',
    color: 'from-slate-700 to-slate-900',
  },
  {
    path: '/admin/database',
    icon: Database,
    title: 'Pengaturan Database',
    desc: 'Pembersihan rutin otomatis: semua riwayat order & deposit > 1 tahun (tiap tahun) dan data gagal > 1 bulan (tiap bulan).',
    color: 'from-slate-600 to-cyan-900',
  },
];

export default function AdminHomePage() {
  const navigate = useNavigate();
  const { markRead } = useAdminNotifications();
  const { user } = useAuth();
  const { settings } = useSiteSettings();
  const [pendingWd, setPendingWd] = useState(0);
  const [pendingNx, setPendingNx] = useState(0);
  const [pendingBa, setPendingBa] = useState(0);
  useEffect(() => {
    void withdrawApi.list('pending').then((r) => r.ok && setPendingWd(r.counts?.pending || 0));
    void nexspaceApi.adminList('pending').then((r) => r.ok && setPendingNx(r.counts?.pending || 0));
    if (!IS_CHILD_PANEL) {
      void brandAmbassadorApi.adminList('proses').then((r) => r.ok && setPendingBa(r.counts?.proses || 0));
    }
  }, []);

  return (
    <div className="mx-auto max-w-4xl px-4 pb-32 pt-10 sm:px-6">
      <Reveal>
        <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-slate-900 via-cyan-950 to-slate-900 p-6 shadow-[0_24px_60px_-30px_rgba(8,51,68,0.85)] sm:p-8">
          <div className="bg-dots absolute inset-0 opacity-20" />
          <div className="absolute -right-16 -top-16 h-52 w-52 rounded-full bg-cyan-400/20 blur-3xl" />
          <div className="relative flex items-center gap-4">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/12 text-white ring-1 ring-white/20">
              <Shield className="h-7 w-7" strokeWidth={2} />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-cyan-200/70">
                Admin Panel
              </p>
              <h1 className="mt-1 font-display text-[26px] font-extrabold leading-none tracking-tight text-white sm:text-[32px]">
                Halo, {user?.name.split(' ')[0]}
              </h1>
              <p className="mt-2 text-[13px] text-cyan-100/70">
                Kelola {settings.brandName}
                {settings.brandSuffix} dari satu tempat.
              </p>
            </div>
          </div>
        </div>
      </Reveal>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {CARDS.filter((c) => !IS_CHILD_PANEL || !['/admin/squad-verified-ml', '/admin/brand-ambassador'].includes(c.path)).map((c, i) => (
          <Reveal key={c.path} delay={60 + i * 50}>
            <button
              onClick={() => { markRead(c.path);navigate(c.path); }}
              className="group relative w-full overflow-hidden rounded-[24px] border border-slate-200 bg-white p-6 text-left shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl dark:border-slate-700/60 dark:bg-slate-800/80"
            >
              <AdminDataDot path={c.path} />
              <span
                className={`flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${c.color} text-white shadow-lg`}
              >
                <c.icon className="h-6 w-6" strokeWidth={2} />
              </span>
              {c.path === '/admin/nexspace' && pendingNx > 0 && (
                <span className="absolute right-5 top-5 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white">{pendingNx} menunggu</span>
              )}
              {c.path === '/admin/withdraw' && pendingWd > 0 && (
                <span className="absolute right-5 top-5 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white">{pendingWd} menunggu</span>
              )}
              {c.path === '/admin/brand-ambassador' && pendingBa > 0 && (
                <span className="absolute right-5 top-5 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white">{pendingBa} proses</span>
              )}
              <h2 className="mt-4 font-display text-[18px] font-extrabold tracking-tight text-slate-900 dark:text-white">
                {c.title}
              </h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
                {c.desc}
              </p>
              <span className="mt-4 inline-flex items-center gap-1 text-[12px] font-bold text-cyan-700 dark:text-cyan-400">
                Buka
                <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </span>
            </button>
          </Reveal>
        ))}
      </div>
    </div>
  );
}
