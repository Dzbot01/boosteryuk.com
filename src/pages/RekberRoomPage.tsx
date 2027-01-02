import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle, CheckCircle2, Copy, Download, ExternalLink, FileText, LoaderCircle, Send,
  ShieldCheck, Stamp, Trash2, UserPlus, Users, Wallet, XCircle,
} from 'lucide-react';
import Seo from '../components/Seo';
import { useAuth } from '../context/AuthContext';
import { rekberApi, rupiah, type RekberRoom } from '../services/rekberApi';

const COLOR = {
  primary: 'var(--by-primary)',
  dark: 'var(--by-ink)',
  secondary: 'var(--by-ink-2)',
  border: 'var(--by-line)',
  surface: 'var(--by-surface)',
};

const ROLE_LABEL: Record<string, string> = {
  creator: 'Pembuat Room',
  penjual: 'Penjual',
  pembeli: 'Pembeli',
  admin: 'Admin Rekber',
};

export default function RekberRoomPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [room, setRoom] = useState<RekberRoom | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [noticeError, setNoticeError] = useState(false);
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const inviteUrl = room ? `${window.location.origin}${room.invite_path}` : '';
  const inviteLabel = room?.invite_label || (room?.invite_role === 'penjual' ? 'Undang Penjual' : 'Undang Pembeli');

  const load = useCallback(async () => {
    if (!id) return;
    const res = await rekberApi.room(id);
    if (res.ok && res.room) { setRoom(res.room); setError(''); }
    else if (res.message) setError(res.message);
  }, [id]);

  useEffect(() => {
    if (authLoading) return;
    void load();
    const timer = window.setInterval(() => { void load(); }, 3000);
    return () => window.clearInterval(timer);
  }, [authLoading, load]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [room?.messages.length]);

  const act = async (name: string, fn: () => Promise<{ ok: boolean; message?: string; room?: RekberRoom; email_sent?: boolean }>, success?: string) => {
    setBusy(name); setNotice(''); setNoticeError(false);
    const res = await fn();
    if (res.ok && res.room) setRoom(res.room);
    setNoticeError(!res.ok);
    setNotice(res.ok ? (success || '') : (res.message || 'Aksi gagal.'));
    setBusy('');
  };

  const sendChat = async () => {
    const text = body.trim();
    if (!text || sending || !room) return;
    setSending(true);
    const res = await rekberApi.send(room.id, text);
    if (res.ok && res.room) { setRoom(res.room); setBody(''); }
    else { setNoticeError(true); setNotice(res.message || 'Gagal mengirim pesan.'); }
    setSending(false);
  };

  const copyInvite = async () => {
    try { await navigator.clipboard.writeText(inviteUrl); setNotice(`URL undangan sementara (${inviteLabel}) disalin.`); }
    catch { setNoticeError(true); setNotice('Salin URL undangan dari kolom yang tersedia.'); }
  };

  const decide = async (keputusan: 'done' | 'batal') => {
    if (!room || busy) return;
    setBusy(keputusan); setNotice(''); setNoticeError(false);
    const res = await rekberApi.buyerDecision(room.id, keputusan);
    if (res.ok && res.room) setRoom(res.room);
    setNoticeError(!res.ok);
    setNotice(res.ok ? (keputusan === 'done' ? 'Done terkirim. Admin dapat membuat dokumen resmi.' : 'Transaksi dibatalkan.') : (res.message || 'Gagal mengirim keputusan.'));
    setBusy('');
  };

  const downloadPdf = (base64: string, filename: string) => {
    try {
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch {
      setNoticeError(true); setNotice('Gagal membuka berkas PDF. Coba unduh lagi.');
    }
  };

  const createDocument = async () => {
    if (!room || busy) return;
    setBusy('dokumen'); setNotice(''); setNoticeError(false);
    const res = await rekberApi.createDocument(room.id);
    if (res.ok && res.room) setRoom(res.room);
    if (res.ok && res.pdf_base64) downloadPdf(res.pdf_base64, res.filename || `Dokumen-Resmi-Rekber-${room.id}.pdf`);
    setNoticeError(!res.ok);
    setNotice(
      res.ok
        ? (res.emeterai_serial_number
          ? `Dokumen resmi bermeterai dibuat & diunduh. Nomor seri e-Meterai: ${res.emeterai_serial_number}.`
          : res.emeterai_error
            ? `Dokumen resmi PDF dibuat & diunduh, namun e-Meterai gagal: ${res.emeterai_error}`
            : 'Dokumen resmi PDF dibuat & diunduh.')
        : (res.message || 'Gagal membuat dokumen resmi.'),
    );
    setBusy('');
  };

  const bubarkan = async () => {
    setBusy('bubarkan'); setNotice(''); setNoticeError(false);
    const res = await rekberApi.bubarkan(room!.id);
    if (res.ok) { navigate('/admin/rekber', { replace: true }); return; }
    setNoticeError(true); setNotice(res.message || 'Gagal membubarkan room.'); setBusy('');
  };

  if (error) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <AlertCircle className="mx-auto h-8 w-8 text-rose-500" />
        <p className="mt-3 text-sm font-semibold" style={{ color: COLOR.dark }}>{error}</p>
        <Link to="/jasa-rekber" className="mt-4 inline-block text-sm font-bold" style={{ color: COLOR.primary }}>Kembali ke Jasa Rekber</Link>
      </div>
    );
  }
  if (!room) {
    return <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm" style={{ color: COLOR.secondary }}><LoaderCircle className="h-4 w-4 animate-spin" /> Memuat room chat…</div>;
  }

  return (
    <div className="min-h-screen pb-6 pt-5" data-rekber-room="true">
      <Seo title={`Room Jasa Rekber ${room.id} | Boosteryuk`} description="Room chat transaksi Jasa Rekber Boosteryuk." />
      <div className="mx-auto flex w-full max-w-4xl flex-col px-4">
        {/* Header room + tombol Ready di pojok kanan atas */}
        <header className="rounded-2xl border p-4 shadow-sm sm:p-5" style={{ borderColor: COLOR.border, background: COLOR.surface }}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5" style={{ color: COLOR.primary }} />
                <h1 className="text-[16px] font-extrabold" style={{ color: COLOR.dark }}>Room Jasa Rekber · {room.id}</h1>
                <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10.5px] font-bold uppercase" style={{ color: COLOR.primary }}>
                  {room.payment_status === 'paid' ? 'Dibayar' : room.ready_pending ? 'Ready · menunggu admin' : room.status.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="mt-1 text-[12px]" style={{ color: COLOR.secondary }}>
                Penjual: <b style={{ color: COLOR.dark }}>{room.seller_name}</b> · Pembeli: <b style={{ color: COLOR.dark }}>{room.buyer_name}</b>
              </p>
              <p className="text-[12px]" style={{ color: COLOR.secondary }}>
                Item: <b style={{ color: COLOR.dark }}>{room.item_name}</b> · Harga: <b style={{ color: COLOR.dark }}>{rupiah(room.item_price)}</b> · Biaya jasa: <b>{rupiah(room.total_fee)}</b> · Harga total (barang + biaya jasa): <b style={{ color: COLOR.primary }} data-rekber-total-room="true">{rupiah(room.total_amount || (room.item_price + room.total_fee))}</b>
                {room.with_meterai && <span className="ml-1 inline-flex items-center gap-1 text-[11px]"><Stamp className="h-3 w-3" /> e-Meterai Peruri</span>}
              </p>
            </div>
            {room.is_admin_user && (
              <button type="button" data-rekber-bubarkan="true" disabled={busy === 'bubarkan'}
                onClick={() => void bubarkan()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/60 px-3.5 py-2 text-[12.5px] font-bold text-rose-600 transition hover:bg-rose-50 disabled:opacity-60 dark:hover:bg-rose-950/40">
                {busy === 'bubarkan' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                Bubarkan
              </button>
            )}
            {room.can_ready && (
              <button type="button" data-rekber-ready="true" disabled={busy === 'ready'}
                onClick={() => void act('ready', () => rekberApi.ready(room.id), 'Admin Rekber dipanggil via email Resend. Segera bergabung!')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-[13px] font-extrabold text-white shadow-md shadow-rose-600/20 transition hover:bg-rose-500 active:scale-[0.98] disabled:opacity-60">
                {busy === 'ready' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                Ready
              </button>
            )}
          </div>

          {/* Status peserta: penjual, pembeli, admin */}
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3 text-[11.5px]" style={{ borderColor: COLOR.border }}>
            <Users className="h-3.5 w-3.5" style={{ color: COLOR.secondary }} />
            <span style={{ color: COLOR.secondary }}>Peserta ({room.member_count}/3):</span>
            {room.members.map((m) => (
              <span key={m.user_id} className="rounded-full border px-2 py-0.5 font-semibold" style={{ borderColor: COLOR.border, color: COLOR.dark }}>
                {ROLE_LABEL[m.role] || m.role}: {m.name}{user?.id === m.user_id ? ' (Anda)' : ''}
              </span>
            ))}
            {!room.all_joined && <span className="text-amber-500">· Menunggu Penjual, Pembeli &amp; Admin Rekber bergabung</span>}
          </div>
        </header>

        {/* Daftar pesan */}
        <div className="mt-4 min-h-[320px] space-y-3 rounded-2xl border p-4 sm:p-5" style={{ borderColor: COLOR.border, background: COLOR.surface }} data-rekber-messages="true">
          {room.messages.map((m) => {
            if (m.kind === 'system' || m.kind === 'payment') {
              const isInvite = m.meta?.type === 'invite' && room.invite_valid;
              const isPaymentLink = m.meta?.type === 'payment_link' || m.meta?.type === 'payment_success';
              return (
                <div key={m.id} className={`mx-auto max-w-xl rounded-xl border px-3.5 py-3 text-center text-[12.5px] ${m.kind === 'payment' ? 'border-emerald-400/50 bg-emerald-500/10' : 'border-dashed'}`}
                  style={m.kind === 'system' ? { borderColor: COLOR.border, color: COLOR.secondary } : undefined}
                  data-rekber-system-message={m.id}>
                  <div className="flex items-center justify-center gap-1.5 font-bold" style={{ color: m.kind === 'payment' ? '#10b981' : COLOR.primary }}>
                    {m.kind === 'payment' && <CheckCircle2 className="h-4 w-4" />} {m.sender_name}
                  </div>
                  <p className="mt-1 leading-relaxed" style={{ color: m.kind === 'payment' ? '#10b981' : COLOR.dark }}>{m.body}</p>
                  {isInvite && (
                    <div className="mt-3 rounded-lg border p-2.5 text-left" style={{ borderColor: COLOR.border }}>
                      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 font-bold" style={{ color: COLOR.primary }} data-rekber-invite-role="true">{inviteLabel}</span>
                        <span style={{ color: COLOR.secondary }}>Peran sebaliknya dari peran pembuat room ({room.creator_role === 'penjual' ? 'Penjual' : 'Pembeli'})</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="button" data-rekber-undang="true" onClick={() => void copyInvite()} title="Klik untuk menyalin URL undangan"
                          className="inline-flex min-w-0 flex-1 items-center gap-1.5 truncate rounded-lg bg-cyan-600 px-3 py-2 text-left text-[11.5px] font-semibold text-white hover:bg-cyan-500">
                          <UserPlus className="h-3.5 w-3.5 shrink-0" /> {inviteLabel} · <span className="truncate">{inviteUrl}</span>
                        </button>
                        <button type="button" onClick={() => void copyInvite()} aria-label="Salin URL undangan"
                          className="rounded-lg border p-2" style={{ borderColor: COLOR.border, color: COLOR.secondary }}><Copy className="h-3.5 w-3.5" /></button>
                        <a href={inviteUrl} target="_blank" rel="noreferrer" aria-label="Buka tautan undangan"
                          className="rounded-lg border p-2" style={{ borderColor: COLOR.border, color: COLOR.secondary }}><ExternalLink className="h-3.5 w-3.5" /></a>
                      </div>
                      <p className="mt-1.5 text-[10.5px]" style={{ color: COLOR.secondary }}>URL undangan sesi sementara berlaku sampai {room.invite_expires_at ? new Date(room.invite_expires_at.replace(' ', 'T') + 'Z').toLocaleString('id-ID') : '24 jam'} · Pengguna yang diundang otomatis masuk ke room ini.</p>
                    </div>
                  )}
                  {m.meta?.type === 'document_ready' && (
                    <div className="mt-2 flex justify-center">
                      <button type="button" data-rekber-unduh-dokumen="true" disabled={busy === 'dokumen'}
                        onClick={() => void createDocument()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1.5 text-[12px] font-bold text-white hover:bg-cyan-500 disabled:opacity-60">
                        <Download className="h-3.5 w-3.5" /> Unduh Dokumen Resmi (PDF)
                      </button>
                    </div>
                  )}
                  {isPaymentLink && room.payment_checkout_url && room.payment_status !== 'paid' && (
                    <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                      <a href={room.payment_checkout_url} target="_blank" rel="noreferrer" data-rekber-checkout="true"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[12px] font-bold text-white hover:bg-emerald-500">
                        <Wallet className="h-3.5 w-3.5" /> Bayar {rupiah(room.payment_amount || room.total_amount || (room.item_price + room.total_fee))}
                      </a>
                      <button type="button" disabled={busy === 'cek'}
                        onClick={() => void act('cek', () => rekberApi.paymentStatus(room.id))}
                        className="rounded-lg border px-3 py-1.5 text-[11.5px] font-semibold" style={{ borderColor: COLOR.border, color: COLOR.dark }}>
                        {busy === 'cek' ? 'Mengecek…' : 'Cek status pembayaran'}
                      </button>
                    </div>
                  )}
                </div>
              );
            }
            const own = user?.id === m.user_id;
            return (
              <div key={m.id} className={`flex ${own ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[12.5px] shadow-sm ${own ? 'rounded-br-sm bg-cyan-600 text-white' : 'rounded-bl-sm border'}`}
                  style={own ? undefined : { borderColor: COLOR.border, background: 'color-mix(in srgb, var(--by-surface) 80%, var(--by-primary) 5%)', color: COLOR.dark }}>
                  <div className={`mb-0.5 text-[10.5px] font-bold ${own ? 'text-cyan-100' : ''}`} style={own ? undefined : { color: COLOR.secondary }}>{m.sender_name}</div>
                  <p className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</p>
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        {/* Prompt bar: input chat + tombol payment khusus admin Rekber */}
        <div className="mt-3 rounded-2xl border p-3" style={{ borderColor: COLOR.border, background: COLOR.surface }}>
          <div className="flex items-center gap-2">
            <input value={body} onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void sendChat(); } }}
              placeholder="Tulis pesan ke room chat…" maxLength={2000} data-rekber-chat-input="true"
              className="min-w-0 flex-1 rounded-xl border px-3 py-2.5 text-[13px] outline-none"
              style={{ borderColor: COLOR.border, background: 'transparent', color: COLOR.dark }} />
            {room.can_buyer_decision && (
              <>
                <button type="button" data-rekber-done="true" disabled={busy === 'done' || busy === 'batal'}
                  onClick={() => void decide('done')}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-[12.5px] font-extrabold text-white hover:bg-emerald-500 disabled:opacity-60">
                  <CheckCircle2 className="h-4 w-4" /> Done
                </button>
                <button type="button" data-rekber-batal="true" disabled={busy === 'done' || busy === 'batal'}
                  onClick={() => void decide('batal')}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2.5 text-[12.5px] font-extrabold text-white hover:bg-rose-500 disabled:opacity-60">
                  <XCircle className="h-4 w-4" /> Batal
                </button>
              </>
            )}
            {room.can_create_document && (
              <button type="button" data-rekber-buat-dokumen="true" disabled={busy === 'dokumen'}
                onClick={() => void createDocument()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-cyan-700 px-3.5 py-2.5 text-[12.5px] font-extrabold text-white hover:bg-cyan-600 disabled:opacity-60">
                {busy === 'dokumen' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
                Buat dokumen resmi
              </button>
            )}
            {room.can_payment && (
              <button type="button" data-rekber-payment="true" disabled={busy === 'payment'}
                onClick={() => void act('payment', () => rekberApi.payment(room.id), 'Link payment berhasil dibuat.')}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-[12.5px] font-extrabold text-white shadow hover:bg-emerald-500 disabled:opacity-60">
                {busy === 'payment' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Wallet className="h-4 w-4" />}
                payment
              </button>
            )}
            <button type="button" disabled={sending || !body.trim()} onClick={() => void sendChat()} aria-label="Kirim pesan"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-[12.5px] font-bold text-white disabled:opacity-50"
              style={{ background: COLOR.primary }}>
              <Send className="h-4 w-4" /> <span className="hidden sm:inline">Kirim</span>
            </button>
          </div>
          {notice && <p role="status" className={`mt-2 flex items-center gap-1.5 text-[11.5px] font-semibold ${noticeError ? 'text-rose-500' : ''}`} style={noticeError ? undefined : { color: COLOR.primary }}>{noticeError ? <AlertCircle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />} {notice}</p>}
        </div>
      </div>
    </div>
  );
}
