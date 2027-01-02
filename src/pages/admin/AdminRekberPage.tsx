import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, LoaderCircle, ShieldCheck, Trash2, Users } from 'lucide-react';
import AdminShell, { adminCard } from './AdminShell';
import { rekberApi, rupiah, type RekberRoom } from '../../services/rekberApi';

const ROLE_LABEL: Record<string, string> = {
  creator: 'Pembuat Room',
  penjual: 'Penjual',
  pembeli: 'Pembeli',
  admin: 'Admin Rekber',
};

/** Admin Jasa Rekber — daftar room aktif yang tersedia, dengan peringatan merah saat Ready. */
export default function AdminRekberPage() {
  const navigate = useNavigate();
  const [rooms, setRooms] = useState<RekberRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [joining, setJoining] = useState('');
  const [bubarking, setBubarking] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const res = await rekberApi.adminList();
    if (res.ok) { setRooms(res.rooms || []); setError(''); }
    else { setRooms([]); setError(res.message || 'Gagal memuat room aktif.'); }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { void load(); }, 4000);
    return () => window.clearInterval(timer);
  }, [load]);

  const bubarkan = async (room: RekberRoom) => {
    setBubarking(room.id); setError('');
    const res = await rekberApi.bubarkan(room.id);
    if (res.ok) setRooms((prev) => prev.filter((r) => r.id !== room.id));
    else setError(res.message || 'Gagal membubarkan room.');
    setBubarking('');
  };

  const join = async (room: RekberRoom) => {
    setJoining(room.id); setError('');
    const res = await rekberApi.adminJoin(room.id);
    if (res.ok && res.room) navigate(`/rekber/room/${encodeURIComponent(res.room.id)}`);
    else setError(res.message || 'Gagal bergabung ke room.');
    setJoining('');
  };

  return (
    <AdminShell
      wide
      title="Jasa Rekber"
      desc="Room aktif yang tersedia untuk transaksi Jasa Rekening Bersama. Saat pembuat room menekan Ready, card berkedip merah bertuliskan “segera bergabung”."
      loading={loading}
      onRefresh={() => void load()}
    >
      <style>{`
        @keyframes rkAlertPulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(225,29,72,.55); border-color: #f43f5e; }
          50% { box-shadow: 0 0 0 9px rgba(225,29,72,0); border-color: #fb7185; }
        }
        .rk-alert-card { animation: rkAlertPulse 1.15s ease-in-out infinite; border-color: #f43f5e !important; }
        .rk-tooltip { opacity: 0; transform: translateY(4px); transition: opacity .18s, transform .18s; pointer-events: none; }
        .rk-alert-card:hover .rk-tooltip, .rk-alert-card:focus-within .rk-tooltip { opacity: 1; transform: translateY(0); }
      `}</style>
      {error && <p role="alert" className="mt-4 text-sm font-medium text-rose-600">{error}</p>}
      <div className={`${adminCard} mt-5 p-4`} data-admin-rekber="true">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[15px] font-bold text-slate-800 dark:text-white">
            <ShieldCheck className="h-4 w-4 text-rose-500" /> Room aktif yang tersedia
          </h2>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11.5px] font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
            {rooms.length} room
          </span>
        </div>

        {!loading && rooms.length === 0 && (
          <p className="py-10 text-center text-[13px] text-slate-500 dark:text-slate-400">Belum ada room aktif Jasa Rekber.</p>
        )}

        <div className="grid gap-3 md:grid-cols-2">
          {rooms.map((room) => {
            const alert = Boolean(room.segera_bergabung || room.ready_pending);
            return (
              <div key={room.id}
                title={alert ? 'segera bergabung' : undefined}
                data-rekber-room-card={room.id}
                data-segera-bergabung={alert ? 'true' : 'false'}
                className={`relative rounded-xl border p-4 transition-colors ${alert ? 'rk-alert-card bg-rose-50/70 dark:bg-rose-950/30' : 'border-slate-200 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-900/40'}`}>
                {alert && (
                  <div className="rk-tooltip absolute -top-3 right-3 z-10 rounded-full bg-rose-600 px-2.5 py-0.5 text-[10.5px] font-extrabold text-white shadow-lg"
                    data-rekber-tooltip="true">
                    segera bergabung
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[12px] font-bold text-slate-800 dark:text-white">{room.id}</span>
                  {alert ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10.5px] font-extrabold text-white">
                      <AlertTriangle className="h-3 w-3" /> segera bergabung
                    </span>
                  ) : (
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10.5px] font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                      {room.payment_status === 'paid' ? 'Dibayar' : room.status.replace(/_/g, ' ')}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-[12.5px] font-semibold text-slate-800 dark:text-slate-100">{room.item_name}</p>
                <p className="mt-0.5 text-[11.5px] text-slate-500 dark:text-slate-400">
                  Penjual: <b>{room.seller_name}</b> · Pembeli: <b>{room.buyer_name}</b>
                </p>
                <p className="mt-1 text-[11.5px] text-slate-500 dark:text-slate-400">
                  Harga barang: <b>{rupiah(room.item_price)}</b> · Biaya jasa: <b>{rupiah(room.total_fee)}</b> · Harga total: <b className="text-rose-600 dark:text-rose-400">{rupiah(room.total_amount)}</b>
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10.5px]">
                  <Users className="h-3.5 w-3.5 text-slate-400" />
                  {room.members.length ? room.members.map((m) => (
                    <span key={m.user_id} className="rounded-full border border-slate-200 px-2 py-0.5 text-slate-600 dark:border-slate-600 dark:text-slate-300">
                      {ROLE_LABEL[m.role] || m.role}: {m.name}
                    </span>
                  )) : <span className="text-slate-400">Belum ada peserta</span>}
                </div>
                <button type="button" data-rekber-bubarkan={room.id} disabled={bubarking === room.id}
                  onClick={() => void bubarkan(room)}
                  className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-300 px-3 py-1.5 text-[11.5px] font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-60 dark:border-rose-800 dark:hover:bg-rose-950/40">
                  {bubarking === room.id ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  Bubarkan
                </button>
                <button type="button" data-rekber-admin-join={room.id} disabled={joining === room.id}
                  onClick={() => void join(room)}
                  className={`mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[12.5px] font-bold text-white transition disabled:opacity-60 ${alert ? 'bg-rose-600 hover:bg-rose-500' : 'bg-cyan-600 hover:bg-cyan-500'}`}>
                  {joining === room.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                  {room.admin_user_id ? 'Buka Room Chat' : 'Gabung ke Room'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </AdminShell>
  );
}
