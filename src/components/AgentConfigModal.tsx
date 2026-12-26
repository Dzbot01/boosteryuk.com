import { useEffect, useState } from 'react';
import { X, AlertCircle, Loader2, Save } from 'lucide-react';
import {
  DEFAULT_AGENT_BOT_FORM, buildAgentBotConfig, configToFormValues,
  type AgentBotFormValues,
} from '../data/agentBotConfig';
import { getAgentConfig, saveAgentConfig } from '../services/agentApi';

const inp = 'h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[12.5px] text-slate-800 outline-none transition-colors focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white';
const ta = 'min-h-[72px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12.5px] text-slate-800 outline-none transition-colors focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      <p className="mb-2.5 text-[12px] font-bold text-slate-700 dark:text-slate-200">{title}</p>
      <div className="space-y-2.5">{children}</div>
    </div>
  );
}
function L({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400">{label}</span>
      {children}
    </label>
  );
}

/** Edit config.json milik satu agen aktif, diisi dari data yang sebelumnya diisi saat order. */
export default function AgentConfigModal({ orderId, botName, onClose, onSaved }: {
  orderId: string; botName: string; onClose: () => void; onSaved: (msg: string) => void;
}) {
  const [values, setValues] = useState<AgentBotFormValues>(DEFAULT_AGENT_BOT_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [error, setError] = useState('');
  const set = <K extends keyof AgentBotFormValues>(k: K, v: AgentBotFormValues[K]) =>
    setValues((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    let alive = true;
    getAgentConfig(orderId).then((r) => {
      if (!alive) return;
      if (r.ok && r.config) {
        setValues(configToFormValues(r.config));
        setHasApiKey(!!r.hasApiKey);
      } else setError(r.message || 'Gagal memuat config.json agen.');
      setLoading(false);
    });
    return () => { alive = false; };
  }, [orderId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = async () => {
    setSaving(true);
    setError('');
    const r = await saveAgentConfig(orderId, buildAgentBotConfig(values));
    setSaving(false);
    if (r?.ok) onSaved('config.json berhasil diperbarui. Klik Restart Bot agar perubahan aktif.');
    else setError(r?.message || 'Gagal menyimpan config.json.');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-label={`Edit config.json ${botName}`} className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900 sm:rounded-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <div className="min-w-0">
            <h3 className="truncate font-display text-[15px] font-extrabold text-slate-900 dark:text-white">Edit config.json · {botName}</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Diisi dari konfigurasi saat order. Kunci API tidak ditampilkan demi keamanan.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Memuat config.json…
            </div>
          ) : (
            <>
              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] font-semibold text-rose-700 dark:border-rose-900/40 dark:bg-rose-900/20 dark:text-rose-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
                </div>
              )}

              <Section title="Identitas Bot">
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <L label="botName"><input value={values.botName} onChange={(e) => set('botName', e.target.value)} className={inp} /></L>
                  <L label="ownerName"><input value={values.ownerName} onChange={(e) => set('ownerName', e.target.value)} className={inp} /></L>
                  <L label="botVersion"><input value={values.botVersion} onChange={(e) => set('botVersion', e.target.value)} className={inp} /></L>
                </div>
                <L label="ownerNumbers (pisah koma / baris)">
                  <input value={values.ownerNumbers} onChange={(e) => set('ownerNumbers', e.target.value)} className={inp} />
                </L>
                <L label="channelID">
                  <input value={values.channelID} onChange={(e) => set('channelID', e.target.value)} className={inp} />
                </L>
              </Section>

              <Section title="stickerData">
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <L label="packname"><input value={values.stickerPackname} onChange={(e) => set('stickerPackname', e.target.value)} className={inp} /></L>
                  <L label="author"><input value={values.stickerAuthor} onChange={(e) => set('stickerAuthor', e.target.value)} className={inp} /></L>
                </div>
              </Section>

              <Section title="prefix">
                <label className="flex items-center gap-2 text-[12px] font-semibold text-slate-700 dark:text-slate-200">
                  <input type="checkbox" checked={values.prefixMulti} onChange={(e) => set('prefixMulti', e.target.checked)} className="h-4 w-4 accent-emerald-600" />
                  multi (aktifkan beberapa prefix)
                </label>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <L label="single"><input value={values.prefixSingle} onChange={(e) => set('prefixSingle', e.target.value)} className={inp} /></L>
                  <L label="list (pisah koma)"><input value={values.prefixList} onChange={(e) => set('prefixList', e.target.value)} className={inp} /></L>
                </div>
              </Section>

              <Section title="kyyzz">
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <L label={hasApiKey ? 'apikey (kosongkan = tetap memakai kunci tersimpan)' : 'apikey'}>
                    <input type="password" value={values.kyyzzApikey} onChange={(e) => set('kyyzzApikey', e.target.value)}
                      placeholder={hasApiKey ? 'Kunci tersimpan di VPS' : 'Masukkan API key'} autoComplete="off" className={inp} />
                  </L>
                  <L label="base"><input value={values.kyyzzBase} onChange={(e) => set('kyyzzBase', e.target.value)} className={inp} /></L>
                </div>
              </Section>

              <Section title="messages.wait (satu pesan per baris)">
                <textarea value={values.waitMessages} onChange={(e) => set('waitMessages', e.target.value)} className={ta} />
              </Section>

              <Section title="messages.permission">
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {([
                    ['owner', 'permOwner'], ['group', 'permGroup'], ['private', 'permPrivate'],
                    ['admin', 'permAdmin'], ['botAdmin', 'permBotAdmin'], ['registered', 'permRegistered'],
                  ] as const).map(([key, field]) => (
                    <L key={key} label={key}>
                      <textarea value={values[field]} onChange={(e) => set(field, e.target.value)} className={ta} />
                    </L>
                  ))}
                </div>
              </Section>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3 dark:border-slate-800">
          <button type="button" onClick={onClose} className="h-10 rounded-xl border border-slate-200 px-4 text-[12.5px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
            Batal
          </button>
          <button type="button" disabled={loading || saving} onClick={() => void submit()}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-[12.5px] font-bold text-white hover:bg-emerald-700 disabled:opacity-60">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Simpan config.json
          </button>
        </div>
      </div>
    </div>
  );
}
