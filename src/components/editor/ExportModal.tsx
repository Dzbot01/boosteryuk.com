import { useState } from 'react';
import { LoaderCircle, X } from 'lucide-react';
import { useEditor } from './store';
import { C } from './ui';
import { tcShort } from './types';
import type { ExportProgress, ExportSettings } from './exporter';

const RESOLUTIONS = ['480p', '720p', '1080p', '2K', '4K'];
const FRAME_RATES = [24, 30, 60];
/** MP4/MOV = video, WEBM = video (container yang pasti bisa ditulis browser), PNG = foto frame playhead. */
const FORMATS = ['MP4', 'MOV', 'WEBM', 'PNG'];
const LABEL_FORMAT: Record<string, string> = { MP4: 'MP4', MOV: 'MOV', WEBM: 'WEBM', PNG: 'PNG (foto)' };
const BITRATES = [2000, 4000, 8000, 12000, 20000];

export default function ExportModal({
  onExport,
  busy,
  progress,
  onCancel,
}: {
  onExport: (s: ExportSettings) => Promise<void>;
  busy: boolean;
  progress?: ExportProgress | null;
  onCancel?: () => void;
}) {
  const { modal, setModal, title } = useEditor();
  const [settings, setSettings] = useState<ExportSettings>({ resolution: '1080p', fps: 30, format: 'MP4', bitrate: 8000, filename: title || 'Boosteryuk-export' });
  const [err, setErr] = useState('');

  if (modal !== 'export') return null;
  const pct = Math.max(0, Math.min(100, Math.round(progress?.pct ?? 0)));

  const chip = (active: boolean): React.CSSProperties => ({
    background: active ? C.raised : 'transparent',
    color: active ? C.accent : C.text2,
    boxShadow: active ? `inset 0 0 0 1px ${C.accent}` : `inset 0 0 0 1px ${C.border}`,
  });

  const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="flex items-center gap-3 py-2">
      <span className="w-[86px] shrink-0 text-[12px]" style={{ color: C.text2 }}>{label}</span>
      <span className="flex flex-wrap items-center gap-1.5">{children}</span>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Export">
      <div className="w-full max-w-[420px] max-h-[90vh] overflow-y-auto ed-scroll rounded-[6px] border shadow-2xl" style={{ background: C.panel, borderColor: C.border }}>
        <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: C.border }}>
          <h3 className="text-[13px] font-bold" style={{ color: C.text }}>Export</h3>
          <button type="button" aria-label="Tutup dialog export" disabled={busy} onClick={() => { setModal(''); setErr(''); }} className="text-[16px] disabled:opacity-50" style={{ color: C.text2 }}>
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>
        <div className="px-4 py-2">
          <Row label="Resolution">
            {RESOLUTIONS.map((r) => (
              <button key={r} type="button" onClick={() => setSettings((s) => ({ ...s, resolution: r }))} className="rounded-[4px] px-2.5 py-1 text-[11px] font-semibold transition-colors duration-[120ms]" style={chip(settings.resolution === r)}>
                {r}
              </button>
            ))}
          </Row>
          <Row label="Frame rate">
            {FRAME_RATES.map((f) => (
              <button key={f} type="button" onClick={() => setSettings((s) => ({ ...s, fps: f }))} className="rounded-[4px] px-2.5 py-1 text-[11px] font-semibold transition-colors duration-[120ms]" style={chip(settings.fps === f)}>
                {f} fps
              </button>
            ))}
          </Row>
          <Row label="Format">
            {FORMATS.map((f) => (
              <button key={f} type="button" disabled={busy} onClick={() => setSettings((s) => ({ ...s, format: f }))} className="rounded-[4px] px-2.5 py-1 text-[11px] font-semibold transition-colors duration-[120ms] disabled:opacity-50" style={chip(settings.format === f)}>
                {LABEL_FORMAT[f] || f}
              </button>
            ))}
          </Row>
          <Row label="Bitrate">
            {BITRATES.map((b) => (
              <button key={b} type="button" onClick={() => setSettings((s) => ({ ...s, bitrate: b }))} className="rounded-[4px] px-2.5 py-1 text-[11px] font-semibold transition-colors duration-[120ms]" style={chip(settings.bitrate === b)}>
                {b} kbps
              </button>
            ))}
          </Row>
          <Row label="Filename">
            <input
              value={settings.filename}
              onChange={(e) => setSettings((s) => ({ ...s, filename: e.target.value }))}
              aria-label="Nama file"
              className="h-8 w-full rounded-[4px] border px-2 text-[12px] outline-none"
              style={{ background: C.raised, borderColor: C.border, color: C.text }}
            />
          </Row>
          {busy ? (
            <div className="pt-2" data-export-progress>
              <div className="flex items-center justify-between text-[11px] font-bold" style={{ color: C.text }}>
                <span className="flex items-center gap-1.5">
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" style={{ color: C.accent }} />
                  {progress?.phase === 'menyiapkan' ? 'Menyiapkan media…' : progress?.phase === 'menyimpan' ? 'Menyimpan file…' : 'Merekam timeline…'}
                </span>
                <span style={{ color: C.accent }}>
                  {pct}%
                  {!!progress?.total ? ` · ${tcShort(progress.detik)}/${tcShort(progress.total)}` : ''}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full" style={{ background: C.raised }}>
                <div className="h-full rounded-full transition-[width] duration-200" style={{ width: `${Math.max(3, pct)}%`, background: C.accent }} />
              </div>
              {progress?.pesan ? (
                <p className="pt-1 text-[10.5px]" style={{ color: C.text2 }}>{progress.pesan}</p>
              ) : null}
            </div>
          ) : null}
          {err && <p className="pt-1 text-[11px]" style={{ color: '#ff6b6b' }}>{err}</p>}
          <p className="pt-1 text-[10.5px]" style={{ color: C.text3 }}>
            Video direkam real-time oleh browser (MediaRecorder): seluruh timeline ikut terekam — media di track atas
            (gambar/video) dan audio di track bawah. Jangan minimize/tutup tab selama ekspor. Bila browser tidak
            mendukung MP4/MOV, file disimpan sebagai .webm; PNG menyimpan satu foto frame pada posisi playhead.
          </p>
        </div>
        <div className="flex items-center justify-end gap-2 border-t px-4 py-3" style={{ borderColor: C.border }}>
          <button
            type="button"
            onClick={() => {
              // Saat ekspor berjalan, Cancel MEMBATALKAN (bukan menutup modal diam-diam).
              if (busy) { onCancel?.(); return; }
              setModal('');
              setErr('');
            }}
            className="rounded-[4px] px-3 py-1.5 text-[12px] font-semibold"
            style={{ background: C.raised, color: busy ? '#ff6b6b' : C.text }}
          >
            {busy ? 'Cancel ekspor' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setErr('');
              try {
                await onExport(settings);
                setModal('');
              } catch (e) {
                const pesan = e instanceof Error ? e.message : 'Export gagal';
                // Dibatalkan user bukan kesalahan: tutup modal tanpa pesan merah.
                if (/dibatalkan/i.test(pesan)) { setModal(''); return; }
                setErr(pesan);
              }
            }}
            className="rounded-[4px] px-4 py-1.5 text-[12px] font-bold disabled:opacity-60"
            style={{ background: C.accent, color: '#06282c' }}
          >
            {busy ? 'Exporting…' : 'Export'}
          </button>
        </div>
      </div>
    </div>
  );
}
