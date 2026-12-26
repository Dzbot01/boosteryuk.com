import TransactionButton from '../components/TransactionButton';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, X, LoaderCircle, CheckCircle2, AlertCircle, Smartphone, Bot } from 'lucide-react';
import Seo from '../components/Seo';
import Reveal from '../components/Reveal';
import AiAssistantCard from '../components/AiAssistantCard';
import { socialIconUrl, waLink } from '../constants';
import { markupFactor } from '../lib/tenant';
import { buildAgentBotConfig, DEFAULT_AGENT_BOT_FORM, type AgentBotFormValues } from '../data/agentBotConfig';
import aiAgent from '../assets/ai-agent.png';
import { useAuth } from '../context/AuthContext';
import { isValidEmail } from '../services/otp';
import { orderAgent, resendAgentCode, getAgentStatus, getMyAgents, type AgentStatus, type MyAgent } from '../services/agentApi';

const formatRupiah = (v: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(v);

/* Platform di tiap sudut belah ketupat (urutan sinar: WA -> Discord -> Telegram -> Facebook -> WA) */
const PLATFORMS = [
  { id: 'whatsapp', name: 'WhatsApp', slug: 'whatsapp', color: '#25D366', corner: 'left' },
  { id: 'discord', name: 'Discord', slug: 'discord', color: '#5865F2', corner: 'top' },
  { id: 'telegram', name: 'Telegram', slug: 'telegram', color: '#229ED9', corner: 'right' },
  { id: 'facebook', name: 'Facebook', slug: 'facebook', color: '#1877F2', corner: 'bottom' },
] as const;

type PlatformId = (typeof PLATFORMS)[number]['id'];

const CORNER_POS: Record<string, string> = {
  top: 'left-1/2 top-0 -translate-x-1/2 -translate-y-1/2',
  right: 'right-0 top-1/2 translate-x-1/2 -translate-y-1/2',
  bottom: 'left-1/2 bottom-0 -translate-x-1/2 translate-y-1/2',
  left: 'left-0 top-1/2 -translate-x-1/2 -translate-y-1/2',
};

/* ===== Paket Agen AI WhatsApp ===== */
const WA_FEATURES = [
  'Jaga Grup',
  'Auto Respon',
  'Store Manajemen',
  'Tampilan Button Ekslusif',
  'Database User',
  'Fitur Multi Media',
  'API Payment Gateway',
];

const BISNIS_SALES_URL = waLink('Min, aku dari website. Info selengkapnya tentang pake bisnis ai agent.');

interface Tier {
  id: string;
  name: string;
  price: number;
  badge: string;
  desc: string;
  featureCount: number; // berapa fitur awal yang aktif
  paymentGateway: boolean;
}

const WA_TIERS: Tier[] = [
  { id: 'starter', name: 'Starter', price: 10000, badge: 'Pemula', desc: 'Cocok untuk pemula yang baru mulai pakai Agen AI WhatsApp.', featureCount: 3, paymentGateway: false },
  { id: 'medium', name: 'Medium', price: 39000, badge: 'Populer', desc: 'Untuk yang mulai serius — fitur lebih lengkap & siap berkembang.', featureCount: 6, paymentGateway: false },
  { id: 'bisnis', name: 'Bisnis', price: 75000, badge: 'Terlengkap', desc: 'Paket terlengkap untuk bisnis — semua fitur + payment gateway.', featureCount: 7, paymentGateway: true },
];

const PROCESS_STEPS = [
  'Memvalidasi pesanan…',
  'Menyiapkan lingkungan Agen AI…',
  'Membangun database pengguna…',
  'Menghubungkan nomor WhatsApp…',
  'Mengaktifkan fitur paket…',
  'Mengirim kode verifikasi ke email…',
];

type Phase = 'select' | 'beam' | 'packages' | 'form' | 'processing' | 'pairing' | 'done';

export default function SewaAgenAiPage() {
  const navigate = useNavigate();
  const { user, topUp, refresh } = useAuth();

  // flow
  const [platform, setPlatform] = useState<PlatformId | null>(null);
  const [phase, setPhase] = useState<Phase>('select');
  const [beamKey, setBeamKey] = useState(0);
  const [tierIdx, setTierIdx] = useState<number | null>(null);

  // form konfigurasi bot (field mengikuti config.json)
  const [form, setForm] = useState<AgentBotFormValues>(DEFAULT_AGENT_BOT_FORM);
  const setField = <K extends keyof AgentBotFormValues>(key: K, value: AgentBotFormValues[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));
  const [durasi, setDurasi] = useState('1');

  // processing / pairing
  const [stepIdx, setStepIdx] = useState(0);
  const [notice, setNotice] = useState<{ ok: boolean; msg: string } | null>(null);
  const [resending, setResending] = useState(false);
  const [pendingOrder, setPendingOrder] = useState<{ name: string; total: number; due: number } | null>(null);
  const orderIdRef = useRef<string>('');
  const [waStatus, setWaStatus] = useState<AgentStatus>('starting');
  // Sisa waktu tautan (detik) dari VPS; batas 10 menit.
  const [waRemaining, setWaRemaining] = useState<number | null>(null);
  const [refundInfo, setRefundInfo] = useState<string | null>(null);
  const [waLog, setWaLog] = useState<string[]>([]);
  const [waPhone, setWaPhone] = useState('');
  const [waCode, setWaCode] = useState<string | null>(null);
  const [waQr, setWaQr] = useState<string | null>(null);
  const finishedRef = useRef(false);

  const firstName = user?.username?.split(' ')[0] || user?.email?.split('@')[0] || 'Bos';

  const pickPlatform = (id: PlatformId) => {
    if (phase === 'beam' || phase === 'processing') return;
    setPlatform(id);
    setTierIdx(null);
    setPhase('beam');
    setBeamKey((k) => k + 1);
    // sinar mengelilingi belah ketupat lalu kembali -> tampilkan paket
    window.setTimeout(() => setPhase('packages'), 2600);
  };

  const months = Math.min(12, Math.max(1, Number(durasi) || 1)); // sama dgn batas server (1–12)
  const tier = tierIdx != null ? WA_TIERS[tierIdx] : null;
  // Child panel: tampilkan harga + markup panel (server menghitung ulang harga final).
  const total = tier ? Math.ceil(tier.price * months * markupFactor('agent')) : 0;

  // Sinar keluar dari ikon yang DIPILIH, lalu lanjut searah siklus (WA->Discord->Telegram->Facebook).
  // Segmen i mulai dari sudut i; delay diputar agar segmen dari ikon terpilih animasi duluan.
  const selIdx = Math.max(0, PLATFORMS.findIndex((p) => p.id === platform));
  const beamDelay = (i: number) => `${((i - selIdx + 4) % 4) * 0.62}s`;

  const chooseTier = (i: number) => {
    setTierIdx(i);
    setPhase('form');
    setNotice(null);
  };

  const platformName = () => PLATFORMS.find((p) => p.id === platform)?.name ?? 'WhatsApp';

  // Saldo sudah dipotong & pesanan disimpan saat klik Pesan (lihat runProcessing).
  // Saat WA tertaut, cukup tampilkan layar selesai.
  const finishOrder = useCallback(() => {
    setPhase('done');
  }, []);

  const runProcessing = async () => {
    if (!tier) return;
    if (!user) { setNotice({ ok: false, msg: 'Silakan login dulu untuk memesan.' }); return; }
    const config = buildAgentBotConfig(form);
    if (!config.botName || !config.ownerName || !config.botVersion) {
      setNotice({ ok: false, msg: 'botName, ownerName, dan botVersion wajib diisi.' }); return;
    }
    if (!config.ownerNumbers.length) {
      setNotice({ ok: false, msg: 'Isi minimal satu ownerNumbers (nomor WhatsApp pemilik).' }); return;
    }
    if (!config.channelID || !config.prefix.single || !config.kyyzz.apikey) {
      setNotice({ ok: false, msg: 'channelID, prefix.single, dan kyyzz.apikey wajib diisi.' }); return;
    }
    if (user.balance < total) { setNotice({ ok: false, msg: `Saldo tidak cukup. Butuh ${formatRupiah(total)}.` }); return; }
    if (!isValidEmail(user.email || '')) { setNotice({ ok: false, msg: 'Email akun tidak valid untuk kirim kode pairing.' }); return; }

    setNotice(null);
    finishedRef.current = false;
    setPhase('processing');
    setStepIdx(0);
    for (let i = 0; i < PROCESS_STEPS.length; i++) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise((r) => setTimeout(r, 850));
      setStepIdx(i + 1);
    }
    // Pesan ke server: saldo dipotong DI DATABASE (agent_order.php, format seperti order.php),
    // riwayat_pesanan tersimpan, lalu PHP memanggil bot/server.js di VPS bot untuk membuat
    // sesi baru dengan config.json milik user ini + mengirim kode pairing ke email.
    const res = await orderAgent({ tier: tier.id, months, config, pairingMethod: form.pairingMethod });
    if (!res.ok || !res.orderId) {
      setNotice({ ok: false, msg: res.message || 'Gagal membuat pesanan. Coba lagi.' });
      setPhase('form');
      // Jika server sempat memotong lalu mengembalikan saldo, sinkronkan tampilan saldo.
      if (res.refunded) void refresh();
      return;
    }
    orderIdRef.current = res.orderId;
    const due = Date.now() + months * 30 * 24 * 3600 * 1000;
    setPendingOrder({ name: res.serviceName?.split(' - ')[0] || `Agen AI ${platformName()} ${tier.name}`, total: res.price ?? total, due });
    // Saldo di UI disamakan dengan saldo TERBARU dari database (bukan sekadar dikurangi di UI).
    if (typeof res.new_balance === 'number') {
      void topUp(res.new_balance - user.balance); // topUp juga memanggil refresh() dari me.php
    } else {
      void refresh();
    }
    setWaStatus(res.status || 'pairing');
    setWaPhone(config.ownerNumbers[0]);
    setWaCode(res.code || null);
    setWaQr(res.qr || null);
    setWaLog([]);
    setWaRemaining(600); // batas tautan 10 menit (disinkronkan dari VPS saat polling)
    setRefundInfo(null);
    setPhase('pairing');
  };

  // Polling status agen saat fase pairing -> linked = selesai; expired = refund & batal.
  const checkPairing = useCallback(async () => {
    if (!orderIdRef.current) return;
    const r = await getAgentStatus(orderIdRef.current);
    if (r.ok && r.status) {
      setWaStatus(r.status);
      if (Array.isArray(r.log)) setWaLog(r.log);
      if (r.code) setWaCode(r.code);
      if (r.qr) setWaQr(r.qr);
      if (r.phone) setWaPhone(r.phone);
      if (typeof r.remainingSec === 'number') setWaRemaining(r.remainingSec);
      if (r.status === 'linked') finishOrder();
      if (r.status === 'expired') {
        // Saldo sudah dikembalikan & order jadi 'batal' di DATABASE (webhook VPS / agent_lifecycle.php).
        setRefundInfo(
          r.refunded
            ? `Waktu tautan 10 menit habis tanpa kode/tautan WhatsApp. Bot dihentikan, order dibatalkan, dan saldo ${r.refund_amount ? formatRupiah(r.refund_amount) + ' ' : ''}sudah dikembalikan ke akunmu.`
            : 'Waktu tautan 10 menit habis tanpa kode/tautan WhatsApp. Bot dihentikan dan order dibatalkan.',
        );
        void refresh();
      }
    }
  }, [finishOrder, refresh]);

  useEffect(() => {
    if (phase !== 'pairing' || !orderIdRef.current) return;
    const t = window.setInterval(() => void checkPairing(), 4000);
    return () => window.clearInterval(t);
  }, [phase, checkPairing]);

  // Hitung mundur lokal; saat mencapai 0 langsung cek status agar refund tidak menunggu polling berikutnya.
  useEffect(() => {
    if (phase !== 'pairing' || waRemaining === null) return;
    if (waRemaining <= 0) { void checkPairing(); return; }
    const t = window.setTimeout(() => setWaRemaining((x) => (x === null ? x : Math.max(0, x - 1))), 1000);
    return () => window.clearTimeout(t);
  }, [phase, waRemaining, checkPairing]);

  const resendCode = async () => {
    if (!orderIdRef.current) return;
    setResending(true);
    setWaCode(null);
    setWaQr(null);
    const r = await resendAgentCode(orderIdRef.current);
    setResending(false);
    setNotice(r?.ok ? { ok: true, msg: 'Kode pairing baru sudah dikirim ke email. Waktu tautan diulang 10 menit.' } : { ok: false, msg: r?.message || 'Gagal kirim ulang kode.' });
    if (r?.ok && typeof r.remainingSec === 'number') setWaRemaining(r.remainingSec);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 pb-32 pt-8 sm:px-6">
      <Seo title="Sewa Agen AI" description="Sewa Agen AI WhatsApp, Telegram, Facebook & Discord dari Boosteryuk. Pilih paket, atur fitur, langsung aktif." noindex />


      {/* Guri Booster card (sama seperti layanan) */}
      <Reveal delay={80}>
        <AiAssistantCard userName={firstName} category="" serviceName={null} hasTarget={false} qty={0} priceText="" ordering={false} orderNotice={null} />
      </Reveal>

      {/* Judul */}
      <Reveal delay={100}>
        <div className="mt-2 text-center">
          <h1 className="font-display text-2xl font-black tracking-tight text-slate-900 sm:text-3xl dark:text-white">Sewa Agen AI</h1>
          <p className="mx-auto mt-1.5 max-w-md text-[13.5px] text-slate-500 dark:text-slate-400">Pilih platform untuk melihat paket Agen AI.</p>
        </div>
      </Reveal>

      {/* ===== Belah ketupat + ikon ===== */}
      <Reveal delay={120}>
        <div className="relative mx-auto mt-8 aspect-square w-full max-w-[340px]">
          <svg viewBox="0 0 300 300" className={`h-full w-full ${phase === 'beam' ? 'beam-run' : ''}`} key={beamKey}>
            {/* garis dasar belah ketupat */}
            <polygon points="150,24 276,150 150,276 24,150" fill="none" stroke="currentColor" strokeWidth="2" className="text-slate-300 dark:text-slate-700" />
            {/* 4 segmen sinar neon (WA->Discord->Telegram->Facebook->WA) */}
            <path d="M24,150 L150,24" pathLength={100} fill="none" strokeWidth="3.5" className="beam-seg" style={{ stroke: '#25D366', color: '#25D366', animationDelay: beamDelay(0) }} />
            <path d="M150,24 L276,150" pathLength={100} fill="none" strokeWidth="3.5" className="beam-seg" style={{ stroke: '#5865F2', color: '#5865F2', animationDelay: beamDelay(1) }} />
            <path d="M276,150 L150,276" pathLength={100} fill="none" strokeWidth="3.5" className="beam-seg" style={{ stroke: '#229ED9', color: '#229ED9', animationDelay: beamDelay(2) }} />
            <path d="M150,276 L24,150" pathLength={100} fill="none" strokeWidth="3.5" className="beam-seg" style={{ stroke: '#1877F2', color: '#1877F2', animationDelay: beamDelay(3) }} />
          </svg>

          {/* ikon di tiap sudut */}
          {PLATFORMS.map((p) => {
            const activeSel = platform === p.id;
            return (
              <button
                key={p.id}
                onClick={() => pickPlatform(p.id)}
                aria-label={p.name}
                className={`absolute flex h-14 w-14 items-center justify-center rounded-2xl border-2 bg-white shadow-lg transition-all hover:scale-110 active:scale-95 dark:bg-slate-900 ${CORNER_POS[p.corner]} ${activeSel ? 'scale-110' : ''}`}
                style={{ borderColor: p.color, boxShadow: activeSel ? `0 0 0 3px ${p.color}40, 0 0 18px ${p.color}80` : undefined }}
              >
                <img src={socialIconUrl(p.slug, p.color.replace('#', ''))} alt={p.name} className="h-7 w-7 object-contain" />
              </button>
            );
          })}

          {/* indikator loading di tengah saat beam */}
          {phase === 'beam' && (
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center">
              <LoaderCircle className="mx-auto h-6 w-6 animate-spin text-slate-400" />
              <p className="mt-1 text-[11px] font-semibold text-slate-400">Memuat paket…</p>
            </div>
          )}
          {phase === 'select' && (
            <p className="absolute left-1/2 top-1/2 w-40 -translate-x-1/2 -translate-y-1/2 text-center text-[11.5px] font-semibold text-slate-400">Ketuk salah satu ikon</p>
          )}
        </div>
      </Reveal>

      {/* ===== Paket / Form / Proses / Verifikasi ===== */}
      <div className="mt-10">
        {phase === 'packages' && platform === 'whatsapp' && (
          <PackageCarousel onPick={chooseTier} />
        )}
        {phase === 'packages' && platform !== 'whatsapp' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
            <Bot className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-3 text-[14px] font-bold text-slate-900 dark:text-white">Agen AI {platformName()} segera hadir</p>
            <p className="mt-1 text-[12.5px] text-slate-500 dark:text-slate-400">Saat ini baru paket WhatsApp yang tersedia. Pilih ikon WhatsApp untuk memesan.</p>
          </div>
        )}

        {phase === 'form' && tier && (
          <OrderForm
            tier={tier}
            values={form}
            setField={setField}
            durasi={durasi} setDurasi={setDurasi}
            total={total}
            notice={notice}
            onBack={() => { setPhase('packages'); setNotice(null); }}
            onSubmit={runProcessing}
          />
        )}

        {phase === 'processing' && (
          <ProcessingCard steps={PROCESS_STEPS} active={stepIdx} />
        )}

        {phase === 'pairing' && (
          <PairingCard
            email={user?.email || ''}
            phone={waPhone || form.ownerNumbers.split(',')[0]?.replace(/\D/g, '') || ''}
            status={waStatus}
            remainingSec={waRemaining}
            refundInfo={refundInfo}
            onNewOrder={() => { setRefundInfo(null); setWaRemaining(null); setPhase('form'); }}
            log={waLog}
            code={waCode}
            qr={waQr}
            pairingMethod={form.pairingMethod}
            onResend={resendCode}
            resending={resending}
            notice={notice}
          />
        )}

        {phase === 'done' && pendingOrder && (
          <DoneCard order={pendingOrder} onGo={() => navigate('/agen-ai-saya')} />
        )}
      </div>
      {/* ===== Daftar agen AI milik user (aktif & menunggu tautan) ===== */}
      {user && <MyActiveAgents refreshKey={phase} onOpen={() => navigate('/agen-ai-saya')} />}
    </div>
  );
}

/* ===================== Sub-komponen ===================== */

function PackageCarousel({ onPick }: { onPick: (i: number) => void }) {
  return (
    <Reveal>
      <p className="mb-3 text-center text-[12px] font-semibold text-slate-500 dark:text-slate-400">Geser untuk lihat paket lain →</p>
      <div className="swipe-row px-1 pb-2">
        {WA_TIERS.map((t, i) => (
          <div key={t.id} className="swipe-item w-[86%] max-w-[340px] sm:w-[340px]">
            <div className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_18px_44px_-26px_rgba(15,23,42,0.4)] dark:border-slate-700 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <img src={socialIconUrl('whatsapp', '25D366')} alt="WhatsApp" className="h-8 w-8" />
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">{t.badge}</span>
              </div>
              <h3 className="mt-3 font-display text-xl font-black tracking-tight text-slate-900 dark:text-white">{t.name}</h3>
              <p className="mt-1 text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400">{t.desc}</p>
              <p className="mt-3">
                <span className="font-display text-[26px] font-extrabold text-emerald-600 dark:text-emerald-400">{formatRupiah(Math.ceil(t.price * markupFactor('agent')))}</span>
                <span className="text-[12px] font-semibold text-slate-400"> /bulan</span>
              </p>
              <ul className="mt-4 flex-1 space-y-2">
                {WA_FEATURES.map((f, fi) => {
                  const on = fi < t.featureCount;
                  return (
                    <li key={f} className={`flex items-center gap-2 text-[12.5px] ${on ? 'text-slate-700 dark:text-slate-200' : 'text-slate-400 line-through dark:text-slate-500'}`}>
                      {on ? <Check className="h-4 w-4 shrink-0 text-emerald-500" strokeWidth={2.6} /> : <X className="h-4 w-4 shrink-0 text-slate-300 dark:text-slate-600" strokeWidth={2.6} />}
                      {f}
                    </li>
                  );
                })}
              </ul>
              {t.id === 'bisnis' ? (
                <a
                  href={BISNIS_SALES_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 inline-flex h-11 w-full items-center justify-center rounded-xl bg-emerald-600 text-[14px] font-bold text-white shadow-lg shadow-emerald-600/25 transition-colors hover:bg-emerald-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
                >
                  Contact Sales
                </a>
              ) : (
                <button type="button" onClick={() => onPick(i)} className="mt-5 h-11 w-full rounded-xl bg-emerald-600 text-[14px] font-bold text-white shadow-lg shadow-emerald-600/25 transition-colors hover:bg-emerald-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600">
                  Pilih {t.name}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </Reveal>
  );
}

const ta = 'min-h-[84px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13px] text-slate-800 outline-none transition-colors focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-700">
      <p className="mb-3 text-[12px] font-bold text-slate-700 dark:text-slate-200">{title}</p>
      <div className="space-y-3">{children}</div>
    </div>
  );
}

type SetForm = <K extends keyof AgentBotFormValues>(key: K, value: AgentBotFormValues[K]) => void;

function OrderForm(props: {
  tier: Tier;
  values: AgentBotFormValues; setField: SetForm;
  durasi: string; setDurasi: (v: string) => void;
  total: number;
  notice: { ok: boolean; msg: string } | null;
  onBack: () => void; onSubmit: () => void;
}) {
  const { tier, values: v, setField: set } = props;
  return (
    <Reveal>
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_18px_44px_-26px_rgba(15,23,42,0.4)] dark:border-slate-700 dark:bg-slate-900 sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-display text-[17px] font-extrabold text-slate-900 dark:text-white">Konfigurasi Agen AI · {tier.name}</h3>
          <button onClick={props.onBack} className="text-[12px] font-bold text-emerald-600 hover:underline dark:text-emerald-400">Ganti paket</button>
        </div>

        <div className="space-y-4">
          <Section title="Identitas Bot">
            <div className="grid gap-3 sm:grid-cols-3">
              <L label="botName">
                <input value={v.botName} onChange={(e) => set('botName', e.target.value)} className={inp} />
              </L>
              <L label="ownerName">
                <input value={v.ownerName} onChange={(e) => set('ownerName', e.target.value)} className={inp} />
              </L>
              <L label="botVersion">
                <input value={v.botVersion} onChange={(e) => set('botVersion', e.target.value)} className={inp} />
              </L>
            </div>
            <L label="ownerNumbers (nomor penerima kode pairing, pisah koma / baris)">
              <input value={v.ownerNumbers} onChange={(e) => set('ownerNumbers', e.target.value)} placeholder="628xxxxxxxxxx, 628xxxxxxxxxx" inputMode="numeric" className={inp} />
            </L>
            <L label="Metode pairing WhatsApp">
              <select value={v.pairingMethod} onChange={(e) => set('pairingMethod', e.target.value as 'code' | 'qr')} className={inp}>
                <option value="code">Pairing Code — kode dikirim ke nomor ownerNumbers pertama & email</option>
                <option value="qr">QR Code — scan QR dari WhatsApp (tanpa kode pairing)</option>
              </select>
            </L>
            <L label="channelID">
              <input value={v.channelID} onChange={(e) => set('channelID', e.target.value)} placeholder="120363...@newsletter" className={inp} />
            </L>
          </Section>

          <Section title="stickerData">
            <div className="grid gap-3 sm:grid-cols-2">
              <L label="packname">
                <input value={v.stickerPackname} onChange={(e) => set('stickerPackname', e.target.value)} className={inp} />
              </L>
              <L label="author">
                <input value={v.stickerAuthor} onChange={(e) => set('stickerAuthor', e.target.value)} className={inp} />
              </L>
            </div>
          </Section>

          <Section title="prefix">
            <label className="flex items-center gap-2 text-[12.5px] font-semibold text-slate-700 dark:text-slate-200">
              <input type="checkbox" checked={v.prefixMulti} onChange={(e) => set('prefixMulti', e.target.checked)} className="h-4 w-4 accent-emerald-600" />
              multi (aktifkan beberapa prefix)
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <L label="single">
                <input value={v.prefixSingle} onChange={(e) => set('prefixSingle', e.target.value)} className={inp} />
              </L>
              <L label="list (pisah koma)">
                <input value={v.prefixList} onChange={(e) => set('prefixList', e.target.value)} className={inp} />
              </L>
            </div>
          </Section>

          <Section title="kyyzz">
            <div className="grid gap-3 sm:grid-cols-2">
              <L label="apikey">
                <input type="password" value={v.kyyzzApikey} onChange={(e) => set('kyyzzApikey', e.target.value)} placeholder="Masukkan API key kamu" autoComplete="off" className={inp} />
              </L>
              <L label="base">
                <input value={v.kyyzzBase} onChange={(e) => set('kyyzzBase', e.target.value)} className={inp} />
              </L>
            </div>
          </Section>

          <Section title="messages.wait (satu pesan per baris)">
            <textarea value={v.waitMessages} onChange={(e) => set('waitMessages', e.target.value)} className={ta} />
          </Section>

          <Section title="messages.permission">
            <div className="grid gap-3 sm:grid-cols-2">
              {([
                ['owner', 'permOwner'],
                ['group', 'permGroup'],
                ['private', 'permPrivate'],
                ['admin', 'permAdmin'],
                ['botAdmin', 'permBotAdmin'],
                ['registered', 'permRegistered'],
              ] as const).map(([key, field]) => (
                <L key={key} label={key}>
                  <textarea value={v[field]} onChange={(e) => set(field, e.target.value)} className={ta} />
                </L>
              ))}
            </div>
          </Section>

          <L label="Durasi Sewa (bulan)">
            <input type="number" min={1} max={12} value={props.durasi} onChange={(e) => props.setDurasi(e.target.value)} className={inp} />
          </L>

          <div className="rounded-xl border-2 border-emerald-500 bg-emerald-50/60 p-3.5 dark:bg-emerald-950/30">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Total bayar</p>
            <p className="font-display text-[22px] font-extrabold text-emerald-600 dark:text-emerald-400">{formatRupiah(props.total)}</p>
          </div>

          {props.notice && (
            <div className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[12px] font-semibold ${props.notice.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40' : 'border-rose-200 bg-rose-50 text-rose-700 dark:bg-rose-950/40'}`}>
              {props.notice.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
              {props.notice.msg}
            </div>
          )}

          <TransactionButton onClick={props.onSubmit} className="w-full">
            Pesan Sekarang
          </TransactionButton>
        </div>
      </div>
    </Reveal>
  );
}

function ProcessingCard({ steps, active }: { steps: string[]; active: number }) {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_18px_44px_-26px_rgba(15,23,42,0.4)] dark:border-slate-700 dark:bg-slate-900">
      <p className="mb-4 font-display text-[16px] font-extrabold text-slate-900 dark:text-white">Memproses pesanan…</p>
      <ol className="space-y-3">
        {steps.map((s, i) => {
          const done = i < active;
          const now = i === active;
          return (
            <li key={s} className="flex items-center gap-3">
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${done ? 'bg-emerald-500 text-white' : now ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40' : 'bg-slate-100 text-slate-300 dark:bg-slate-800'}`}>
                {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : now ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
              </span>
              <span className={`text-[13px] ${done || now ? 'font-semibold text-slate-800 dark:text-slate-100' : 'text-slate-400'}`}>{s}</span>
            </li>
          );
        })}
      </ol>
      {/* garis loading */}
      <div className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${(active / steps.length) * 100}%` }} />
      </div>
    </div>
  );
}

function PairingCard(props: {
  email: string; phone: string;
  status: 'starting' | 'pairing' | 'linked' | 'closed' | 'expired' | 'stopped';
  remainingSec: number | null;
  refundInfo: string | null;
  onNewOrder: () => void;
  log: string[];
  code?: string | null;
  qr?: string | null;
  pairingMethod: 'code' | 'qr';
  onResend: () => void; resending: boolean;
  notice: { ok: boolean; msg: string } | null;
}) {
  const waiting = props.status !== 'linked';
  const expired = props.status === 'expired';
  const mmss = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
  if (expired) {
    return (
      <Reveal>
        <div role="alert" className="mx-auto max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-[0_18px_44px_-26px_rgba(15,23,42,0.4)] dark:border-rose-800/50 dark:bg-slate-900">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-600">
            <AlertCircle className="h-6 w-6" strokeWidth={2.2} />
          </span>
          <h3 className="mt-3 font-display text-[17px] font-extrabold text-slate-900 dark:text-white">Waktu tautan habis</h3>
          <p className="mt-1 text-[13px] text-slate-600 dark:text-slate-300">{props.refundInfo || 'Nomor tidak ditautkan dalam 10 menit. Bot dihentikan.'}</p>
          <button onClick={props.onNewOrder} className="mt-4 h-11 w-full rounded-xl bg-emerald-600 text-[14px] font-bold text-white hover:bg-emerald-700">
            Pesan ulang
          </button>
        </div>
      </Reveal>
    );
  }
  return (
    <Reveal>
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-[0_18px_44px_-26px_rgba(15,23,42,0.4)] dark:border-slate-700 dark:bg-slate-900">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
          <Smartphone className="h-6 w-6" strokeWidth={2.2} />
        </span>
        <h3 className="mt-3 font-display text-[17px] font-extrabold text-slate-900 dark:text-white">
          {props.pairingMethod === 'qr' ? 'Scan QR untuk menautkan WhatsApp' : 'Kode pairing dikirim ke email'}
        </h3>
        {props.pairingMethod === 'qr' ? (
          <>
            <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">
              Bot memakai metode <b>QR Code</b>. Buka WhatsApp di HP kamu untuk memindai QR di bawah ini.
            </p>
            <ol className="mx-auto mt-4 max-w-xs space-y-1.5 text-left text-[12.5px] text-slate-600 dark:text-slate-300">
              <li>1. Buka <b>WhatsApp</b> di HP kamu</li>
              <li>2. Menu <b>Perangkat tertaut → Tautkan perangkat</b></li>
              <li>3. Pilih <b>Scan kode QR</b> lalu arahkan ke QR di bawah</li>
            </ol>
          </>
        ) : (
          <>
            <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">
              Cek email <b className="text-slate-700 dark:text-slate-200">{props.email}</b>, lalu tautkan WhatsApp nomor <b className="text-slate-700 dark:text-slate-200">{props.phone}</b>.
            </p>
            <ol className="mx-auto mt-4 max-w-xs space-y-1.5 text-left text-[12.5px] text-slate-600 dark:text-slate-300">
              <li>1. Buka <b>WhatsApp</b> di HP kamu</li>
              <li>2. Menu <b>Perangkat tertaut → Tautkan perangkat</b></li>
              <li>3. Pilih <b>Tautkan dengan nomor telepon</b></li>
              <li>4. Masukkan <b>kode pairing</b> dari email</li>
            </ol>
          </>
        )}

        <div className={`mt-5 flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-[12.5px] font-bold ${waiting ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-700/50 dark:bg-amber-950/40 dark:text-amber-300' : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-700/50 dark:bg-emerald-950/40 dark:text-emerald-300'}`}>
          {waiting ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" /> Menunggu WhatsApp tertaut…
              {props.remainingSec !== null && <span className="tabular-nums">sisa {mmss(props.remainingSec)}</span>}
            </>
          ) : (
            <><CheckCircle2 className="h-4 w-4" /> WhatsApp tertaut!</>
          )}
        </div>

        {props.code && (
          <div className="mt-4 rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50/70 px-3 py-2.5 dark:border-emerald-700 dark:bg-emerald-950/30">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Kode pairing untuk {props.phone || 'nomor owner'} (juga dikirim ke email)</p>
            <p className="font-mono text-[18px] font-extrabold tracking-wider text-emerald-700 dark:text-emerald-300">{props.code}</p>
          </div>
        )}

        {props.pairingMethod === 'qr' && props.qr && (
          <div className="mt-4 overflow-x-auto rounded-xl bg-white p-3 text-left dark:bg-slate-100">
            <pre className="text-[6px] leading-[6px] tracking-normal text-slate-900 sm:text-[8px] sm:leading-[8px]">{props.qr}</pre>
          </div>
        )}
        {props.pairingMethod === 'qr' && !props.qr && (
          <p className="mt-4 text-[12px] font-semibold text-amber-600">Menunggu QR dari bot…</p>
        )}

        {/* Log dari bot di VPS (nomor yang dipakai + progres) */}
        {props.log.length > 0 && (
          <div className="mt-4 max-h-40 overflow-y-auto rounded-xl bg-slate-900 p-3 text-left font-mono text-[11px] leading-relaxed text-emerald-300 dark:bg-black">
            {props.log.map((l, i) => (
              <p key={i} className="whitespace-pre-wrap"><span className="text-slate-500">›</span> {l}</p>
            ))}
          </div>
        )}

        {props.notice && (
          <p className={`mt-3 text-[12px] font-semibold ${props.notice.ok ? 'text-emerald-600' : 'text-rose-600'}`}>{props.notice.msg}</p>
        )}

        <p className="mt-3 text-[11px] text-slate-400">Tautkan dalam 10 menit. Bila lewat, bot dihentikan dan saldo otomatis dikembalikan. Kedaluwarsa? Tekan kirim ulang — sesi lama dihapus &amp; dibuat kode/QR baru.</p>
        <button onClick={props.onResend} disabled={props.resending} className="mt-2 h-11 w-full rounded-xl border border-emerald-300 text-[13px] font-bold text-emerald-700 transition-colors hover:bg-emerald-50 disabled:opacity-60 dark:border-emerald-700 dark:text-emerald-400 dark:hover:bg-emerald-950/40">
          {props.resending ? 'Mengirim…' : props.pairingMethod === 'qr' ? 'Buat ulang QR' : 'Kirim ulang kode pairing'}
        </button>
      </div>
    </Reveal>
  );
}

function DoneCard({ order, onGo }: { order: { name: string; due: number }; onGo: () => void }) {
  const dueStr = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(order.due);
  return (
    <Reveal>
      <div className="mx-auto max-w-md rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-6 text-center shadow-sm dark:border-emerald-700/50 dark:from-emerald-950/30 dark:to-slate-900">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500 text-white shadow-lg shadow-emerald-500/30">
          <CheckCircle2 className="h-7 w-7" strokeWidth={2.4} />
        </span>
        <h3 className="mt-3 font-display text-[18px] font-extrabold text-emerald-800 dark:text-emerald-300">Pesanan selesai!</h3>
        <p className="mt-1 text-[13px] text-slate-600 dark:text-slate-300">{order.name} aktif. Jatuh tempo sewa: <b>{dueStr}</b>.</p>
        <button onClick={onGo} className="mt-4 h-11 w-full rounded-xl bg-emerald-600 text-[14px] font-bold text-white transition-all hover:bg-emerald-700 active:scale-[0.99]">
          Lihat Agen AI Saya
        </button>
      </div>
    </Reveal>
  );
}

const inp = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-[13.5px] text-slate-800 outline-none transition-colors focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white';

function L({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[12px] font-semibold text-slate-600 dark:text-slate-300">{label}</span>
      {children}
    </label>
  );
}

/** Daftar Agen AI milik user: aktif (tertaut) dan yang masih menunggu tautan. */
function MyActiveAgents({ refreshKey, onOpen }: { refreshKey: string; onOpen: () => void }) {
  const [agents, setAgents] = useState<MyAgent[] | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let alive = true;
    getMyAgents().then((r) => {
      if (!alive) return;
      setAgents(r.ok ? r.agents.filter((a) => a.state !== 'kedaluwarsa') : []);
      setLoadedAt(Date.now());
    });
    return () => {
      alive = false;
    };
  }, [refreshKey]);
  const hasWaiting = !!agents?.some((a) => a.state === 'menunggu');
  useEffect(() => {
    if (!hasWaiting) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [hasWaiting]);
  // Sisa waktu tautan dihitung mundur di browser; yang habis langsung hilang dari daftar.
  const leftOf = (a: MyAgent) => (a.state === 'menunggu' && a.sisa_tunggu != null ? a.sisa_tunggu - Math.floor((now - loadedAt) / 1000) : null);
  const visible = (agents || []).filter((a) => {
    const left = leftOf(a);
    return left === null || left > 0;
  });
  if (visible.length === 0) return null;
  const tgl = (ms: number | null) => (ms ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(ms) : '—');
  return (
    <Reveal>
      <section aria-labelledby="agen-aktif" className="mx-auto mt-12 max-w-3xl">
        <div className="mb-3 flex items-end justify-between gap-3">
          <h2 id="agen-aktif" className="font-display text-[18px] font-extrabold text-slate-900 dark:text-white">Agen AI kamu</h2>
          <button onClick={onOpen} className="text-[12.5px] font-bold text-emerald-600 hover:underline dark:text-emerald-400">Lihat semua</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {visible.slice(0, 6).map((a) => {
            const aktif = a.state === 'aktif';
            const left = leftOf(a);
            return (
              <button
                key={a.order_id}
                onClick={onOpen}
                className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-emerald-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-emerald-700"
              >
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${aktif ? 'bg-emerald-500/10' : 'bg-amber-500/10 text-amber-600'}`}>
                  {aktif ? (
                    /* Ikon agen aktif sama dengan ikon card AI (ai-agent.png). */
                    <img src={aiAgent} alt="AI Agent" className="h-8 w-8 select-none object-contain" draggable={false} />
                  ) : (
                    <Bot className="h-5 w-5" strokeWidth={2.2} />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-bold text-slate-900 dark:text-white">{a.botName || 'Agen AI WhatsApp'}</span>
                  <span className="block text-[11.5px] text-slate-500">Paket {a.paket || '-'} · {a.ownerNumbers?.join(', ') || a.nomor_bot || '-'}</span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${aktif ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' : 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'}`}>
                      {aktif ? 'Aktif' : 'Menunggu tautan'}
                    </span>
                    {aktif && <span className="text-[11px] text-slate-400">Jatuh tempo {tgl(a.jatuh_tempo)}</span>}
                    {left !== null && (
                      <span className="text-[11px] tabular-nums text-amber-600">
                        Sisa waktu tautan {String(Math.floor(left / 60)).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}
                      </span>
                    )}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </Reveal>
  );
}
