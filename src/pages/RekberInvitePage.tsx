import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, LoaderCircle, LogIn } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { rekberApi } from '../services/rekberApi';

export const PENDING_REKBER_INVITE_KEY = 'rekber.pending.invite';
const PENDING_KEY = PENDING_REKBER_INVITE_KEY;

/** Tautan undangan sesi sementara: user yang diundang otomatis masuk ke room. */
export default function RekberInvitePage() {
  const { token = '' } = useParams();
  const [params] = useSearchParams();
  const peran = params.get('peran') === 'penjual' ? 'penjual' : 'pembeli';
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const joined = useRef('');

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      try { sessionStorage.setItem(PENDING_KEY, JSON.stringify({ token, peran })); } catch { /* abaikan */ }
      return;
    }
    const key = `${token}:${user.id}`;
    if (joined.current === key) return;
    joined.current = key;
    let alive = true;
    (async () => {
      const res = await rekberApi.join(token, peran);
      if (!alive) return;
      if (res.ok && res.room) {
        try { sessionStorage.removeItem(PENDING_KEY); } catch { /* abaikan */ }
        navigate(`/rekber/room/${encodeURIComponent(res.room.id)}`, { replace: true });
      } else {
        setError(res.message || 'Gagal bergabung ke room Rekber.');
      }
    })();
    return () => { alive = false; };
  }, [authLoading, user, token, peran, navigate]);

  if (authLoading || (!error && user)) {
    return (
      <div className="flex min-h-[55vh] flex-col items-center justify-center gap-3 px-4 text-center">
        <LoaderCircle className="h-7 w-7 animate-spin text-cyan-500" />
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">Memasukkan Anda ke Room Jasa Rekber…</p>
      </div>
    );
  }
  if (error) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <AlertCircle className="mx-auto h-9 w-9 text-rose-500" />
        <p className="mt-3 text-sm font-bold text-slate-800 dark:text-slate-100">{error}</p>
        <Link to="/jasa-rekber" className="mt-4 inline-block text-sm font-bold text-cyan-600">Kembali ke Jasa Rekber</Link>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-lg px-4 py-16 text-center">
      <CheckCircle2 className="mx-auto h-9 w-9 text-cyan-500" />
      <h1 className="mt-3 text-[18px] font-extrabold text-slate-800 dark:text-slate-100">Undangan Room Jasa Rekber</h1>
      <p className="mt-1.5 text-[13px] text-slate-500 dark:text-slate-400">Silakan login terlebih dahulu. Setelah login Anda akan otomatis masuk ke room sebagai {peran === 'penjual' ? 'Penjual' : 'Pembeli'}.</p>
      <Link to="/" className="mt-5 inline-flex items-center gap-2 rounded-xl bg-cyan-600 px-5 py-2.5 text-[13px] font-bold text-white hover:bg-cyan-500">
        <LogIn className="h-4 w-4" /> Login / Daftar
      </Link>
    </div>
  );
}
