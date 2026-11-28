import type { Clip, MediaAsset } from './types';
import { projectEnd } from './store';

/**
 * Ekspor nyata Editor Studio (canvas + MediaRecorder).
 *
 * Prinsip:
 *  1. Rendering memakai media OFF-DOM (elemen <video>/<img>/<audio> yang dibuat di sini),
 *     bukan elemen preview. Jadi (a) ekspor tetap jalan walau preview sedang menampilkan
 *     media lain / playhead di luar clip, (b) audio preview tidak "dicuri" oleh
 *     MediaElementSource (bug lama: setelah sekali export, suara preview hilang), dan
 *     (c) beberapa clip video/gambar + audio bisa digabung benar.
 *  2. SEMUA track ikut direkam: clip gambar/video di track atas DAN clip audio di track
 *     bawah dicampur ke satu tujuan audio (Web Audio) lalu masuk ke MediaRecorder.
 *  3. Tidak boleh macet: ada progres (0-100%), tombol batal, watchdog waktu, dan setiap
 *     kegagalan dibalas pesan yang jelas (bukan "Exporting…" selamanya).
 */

export interface ExportSettings {
  resolution: string;
  fps: number;
  /** MP4 | MOV | WEBM | PNG (PNG = foto frame pada playhead). */
  format: string;
  bitrate: number; // kbps
  filename: string;
}

export const RES_HEIGHT: Record<string, number> = { '480p': 480, '720p': 720, '1080p': 1080, '2K': 1440, '4K': 2160 };

/** Gaya tampilan yang diekspor persis seperti preview Player. */
export interface ExportStyle {
  adjust: Record<string, number>;
  filterCss: string;
  filterStrength: number;
  zoomPct: number;
  posX: number;
  posY: number;
  opacity: number;
  /** Volume master (0-200) — sama dengan slider Volume di Player/Inspector. */
  volume: number;
  /** Kecepatan playback preview (dipakai sebagai playbackRate media saat merekam). */
  speed: number;
}

export interface ExportProgress {
  phase: 'menyiapkan' | 'merekam' | 'menyimpan';
  /** 0..100 */
  pct: number;
  detik: number;
  total: number;
  pesan?: string;
}

/** Dibagikan dengan tombol Cancel di modal export. */
export interface ExportSignal {
  aborted: boolean;
}

/** Gabungkan filter CSS jadi properti canvas (kecerahan/kontras/saturasi + filter preset). */
function cssToCanvas(adjust: Record<string, number>, filterCss: string, strength: number) {
  const a = { Brightness: 0, Contrast: 0, Saturation: 0, ...adjust };
  const parts = [
    `brightness(${(100 + a.Brightness) / 100})`,
    `contrast(${(100 + a.Contrast) / 100})`,
    `saturate(${(100 + a.Saturation) / 100})`,
  ];
  if (strength > 0 && filterCss) parts.push(filterCss);
  return parts.join(' ');
}

/** Nama file aman (tanpa karakter path), fallback bila kosong. */
export function namaFileAman(nama: string) {
  const bersih = String(nama || '').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
  return bersih || 'Boosteryuk-export';
}

/** Codec/container yang benar-benar didukung browser ini (MP4 bila bisa, selain itu WebM). */
export function pilihMime(format: string) {
  const cek = (m: string) => {
    try {
      return typeof MediaRecorder !== 'undefined' && !!MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m);
    } catch {
      return false;
    }
  };
  const kandidat =
    format === 'WEBM'
      ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
      : // MP4/MOV: container QuickTime tidak bisa ditulis MediaRecorder → coba MP4, lalu WebM.
        ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
  for (const m of kandidat) if (cek(m)) return m;
  return '';
}

interface DrawArgs {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  time: number;
  assets: MediaAsset[];
  clips: Clip[];
  /** Elemen video off-DOM per asset id. */
  videos: Map<string, HTMLVideoElement>;
  /** Elemen gambar off-DOM per asset id. */
  images: Map<string, HTMLImageElement>;
  style: ExportStyle;
  /** Ukuran panggung preview (px) — Position X/Y preview diskalakan ke canvas. */
  stageW?: number;
  stageH?: number;
}

/** Gambar satu frame timeline ke canvas (dipakai untuk PNG maupun rekaman video). */
export function drawFrame({ ctx, w, h, time, assets, clips, videos, images, style, stageW, stageH }: DrawArgs) {
  ctx.save();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  const filter = cssToCanvas(style.adjust, style.filterCss, style.filterStrength);
  try {
    ctx.filter = filter;
  } catch {
    /* browser tanpa ctx.filter: frame tetap digambar apa adanya */
  }
  ctx.globalAlpha = Math.max(0, Math.min(1, (style.opacity ?? 100) / 100));

  // Clip media (gambar ATAU video) yang berada di bawah waktu ini; gambar hidup di
  // track 'video' sama seperti video, jadi keduanya ikut ter-render.
  const clip = clips.find((c) => c.track === 'video' && time >= c.start && time <= c.start + c.duration);
  const asset = clip?.assetId ? assets.find((a) => a.id === clip.assetId) : undefined;
  // Skala mengikuti preview Player: 100% = ukuran asli 1:1.
  const scale = Math.max(0.05, (style.zoomPct ?? 100) / 100);
  const kx = stageW && stageW > 0 ? w / stageW : 1;
  const ky = stageH && stageH > 0 ? h / stageH : 1;

  const draw = (src: CanvasImageSource, sw: number, sh: number) => {
    if (!(sw > 0) || !(sh > 0)) return;
    const ratio = Math.min(w / sw, h / sh);
    const dw = sw * ratio * scale;
    const dh = sh * ratio * scale;
    ctx.drawImage(src, (w - dw) / 2 + (style.posX || 0) * kx, (h - dh) / 2 + (style.posY || 0) * ky, dw, dh);
  };

  if (asset?.kind === 'video') {
    const v = videos.get(asset.id);
    if (v && v.readyState >= 2) draw(v, v.videoWidth || 16, v.videoHeight || 9);
  } else if (asset?.kind === 'image') {
    const im = images.get(asset.id);
    if (im && im.naturalWidth > 0) draw(im, im.naturalWidth, im.naturalHeight);
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ *
 *  Media off-DOM                                                       *
 * ------------------------------------------------------------------ */

export interface MediaSiap {
  videos: Map<string, HTMLVideoElement>;
  images: Map<string, HTMLImageElement>;
  /** Satu elemen audio per CLIP audio (asset sama boleh dipakai beberapa clip). */
  audios: Map<string, HTMLAudioElement>;
  /** Nama media yang gagal dimuat. */
  gagal: string[];
  lepas: () => void;
}

function tungguMuat(el: HTMLMediaElement | HTMLImageElement, eventSukses: string, siap: () => boolean, timeoutMs: number) {
  return new Promise<boolean>((resolve) => {
    if (siap()) return resolve(true);
    let kelar = false;
    const selesai = (ok: boolean) => {
      if (kelar) return;
      kelar = true;
      window.clearTimeout(to);
      el.removeEventListener(eventSukses, onOk);
      el.removeEventListener('error', onErr);
      resolve(ok);
    };
    const onOk = () => selesai(true);
    const onErr = () => selesai(false);
    const to = window.setTimeout(() => selesai(siap()), timeoutMs);
    el.addEventListener(eventSukses, onOk, { once: true });
    el.addEventListener('error', onErr, { once: true });
  });
}

/**
 * Muat semua media yang dipakai timeline sebagai elemen off-DOM. Blob URL file lokal
 * termuat instan; tiap media punya batas waktu (tidak menunggu selamanya).
 */
export async function siapkanMedia({
  assets,
  clips,
  timeoutMs = 20000,
}: {
  assets: MediaAsset[];
  clips: Clip[];
  timeoutMs?: number;
}): Promise<MediaSiap> {
  const videos = new Map<string, HTMLVideoElement>();
  const images = new Map<string, HTMLImageElement>();
  const audios = new Map<string, HTMLAudioElement>();
  const gagal: string[] = [];
  const dipakai = new Set<string>();
  for (const c of clips) if (c.assetId) dipakai.add(c.assetId);

  for (const a of assets) {
    if (!dipakai.has(a.id) || !a.url) continue;
    if (a.kind === 'video') {
      const v = document.createElement('video');
      v.preload = 'auto';
      v.playsInline = true;
      v.muted = false;
      v.src = a.url;
      videos.set(a.id, v);
      if (!(await tungguMuat(v, 'loadeddata', () => v.readyState >= 2, timeoutMs))) gagal.push(a.name);
    } else if (a.kind === 'image') {
      const im = document.createElement('img');
      im.decoding = 'async';
      im.src = a.url;
      images.set(a.id, im);
      if (!(await tungguMuat(im, 'load', () => im.complete && im.naturalWidth > 0, timeoutMs))) gagal.push(a.name);
    }
  }

  for (const c of clips) {
    if (c.track !== 'audio' || !c.assetId) continue;
    const a = assets.find((x) => x.id === c.assetId);
    if (!a?.url || a.kind !== 'audio') continue;
    const el = new Audio(a.url);
    el.preload = 'auto';
    audios.set(c.id, el);
    if (!(await tungguMuat(el, 'loadeddata', () => el.readyState >= 2, timeoutMs))) gagal.push(a.name);
  }

  const lepas = () => {
    for (const v of videos.values()) {
      try {
        v.pause();
        v.removeAttribute('src');
        v.load();
      } catch {
        /* abaikan */
      }
    }
    for (const el of audios.values()) {
      try {
        el.pause();
        el.removeAttribute('src');
        el.load();
      } catch {
        /* abaikan */
      }
    }
    videos.clear();
    images.clear();
    audios.clear();
  };

  return { videos, images, audios, gagal, lepas };
}

/** Ukuran canvas export: tinggi dari resolusi, rasio dari media pertama di timeline. */
function ukuranCanvas(
  tinggi: number,
  rasioMedia: (videos: Map<string, HTMLVideoElement>, images: Map<string, HTMLImageElement>) => number,
  videos: Map<string, HTMLVideoElement>,
  images: Map<string, HTMLImageElement>,
) {
  const genap = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  const h = genap(Math.max(240, Math.min(2160, tinggi)));
  const r = rasioMedia(videos, images) || 16 / 9;
  const w = genap(Math.max(240, Math.min(4096, h * r)));
  return { w, h };
}

function rasioDariMedia(clips: Clip[], assets: MediaAsset[]) {
  return (videos: Map<string, HTMLVideoElement>, images: Map<string, HTMLImageElement>) => {
    for (const c of clips.filter((x) => x.track === 'video').sort((a, b) => a.start - b.start)) {
      const a = c.assetId ? assets.find((x) => x.id === c.assetId) : null;
      if (!a) continue;
      const v = videos.get(a.id);
      const im = images.get(a.id);
      const sw = v?.videoWidth || im?.naturalWidth || 0;
      const sh = v?.videoHeight || im?.naturalHeight || 0;
      if (sw > 0 && sh > 0) return sw / sh;
    }
    return 16 / 9;
  };
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 8000);
}

function putarAman(el: HTMLMediaElement, onBlokir: () => void) {
  try {
    const p = el.play() as unknown as Promise<void> | undefined;
    if (p && typeof p.catch === 'function')
      p.catch((e: unknown) => {
        // AbortError = play() digantikan seek/pause (wajar). NotAllowedError = autoplay
        // diblokir browser → ekspor tidak mungkin benar, laporkan ke user.
        if ((e as { name?: string })?.name === 'NotAllowedError') onBlokir();
      });
  } catch {
    /* abaikan */
  }
}

/* ------------------------------------------------------------------ *
 *  Export video                                                        *
 * ------------------------------------------------------------------ */

export interface ExportVideoArgs {
  assets: MediaAsset[];
  clips: Clip[];
  style: ExportStyle;
  settings: ExportSettings;
  onProgress?: (p: ExportProgress) => void;
  signal?: ExportSignal;
  stageW?: number;
  stageH?: number;
  /** Batas detik yang direkam (default: ujung timeline). */
  duration?: number;
}

export interface ExportVideoResult {
  blob: Blob;
  ext: string;
  mime: string;
  duration: number;
  w: number;
  h: number;
  /** True bila format yang diminta tidak didukung sehingga container diganti. */
  fallbackContainer: boolean;
}

/**
 * Rekam seluruh timeline (media track atas + audio track bawah) jadi satu file video.
 * Berjalan real-time (MediaRecorder merekam stream canvas), tetapi dengan progres,
 * watchdog, dan tombol batal sehingga tidak pernah menggantung tanpa kabar.
 */
export async function exportVideo(args: ExportVideoArgs): Promise<ExportVideoResult> {
  const { assets, clips, style, settings, onProgress, signal, stageW, stageH } = args;
  const duration = args.duration && args.duration > 0 ? args.duration : projectEnd(clips);
  if (!(duration > 0)) throw new Error('Timeline masih kosong. Tambahkan media (gambar/video) atau audio terlebih dahulu.');
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Browser ini tidak punya MediaRecorder, jadi video tidak bisa direkam. Pakai Chrome/Edge/Firefox terbaru atau pilih format PNG.');
  }

  onProgress?.({ phase: 'menyiapkan', pct: 2, detik: 0, total: duration, pesan: 'Memuat media…' });
  const media = await siapkanMedia({ assets, clips });
  if (media.gagal.length) {
    media.lepas();
    throw new Error(`Media tidak dapat dibaca: ${media.gagal.join(', ')}. Muat ulang filenya lalu coba ekspor lagi.`);
  }

  const canvas = document.createElement('canvas');
  const { w, h } = ukuranCanvas(RES_HEIGHT[settings.resolution] || 1080, rasioDariMedia(clips, assets), media.videos, media.images);
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    media.lepas();
    throw new Error('Canvas 2D tidak tersedia di browser ini.');
  }
  if (typeof canvas.captureStream !== 'function') {
    media.lepas();
    throw new Error('Browser ini tidak mendukung canvas.captureStream, jadi video tidak bisa direkam. Coba Chrome/Edge/Firefox terbaru atau ekspor PNG.');
  }

  const mime = pilihMime(settings.format);
  if (!mime) {
    media.lepas();
    throw new Error('Browser ini tidak mendukung perekaman video (tidak ada codec yang cocok). Coba format WEBM atau ekspor PNG.');
  }
  const ext = mime.includes('mp4') ? 'mp4' : 'webm';
  const fallbackContainer = settings.format !== 'WEBM' && ext !== 'mp4';

  /* ---- Audio: campur suara video asli + semua clip audio ke satu tujuan ---- */
  const AudioCtor: typeof AudioContext | undefined =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  const stream = canvas.captureStream(settings.fps);
  let audioCtx: AudioContext | null = null;
  const punyaAudio = media.videos.size > 0 || media.audios.size > 0;
  if (AudioCtor && punyaAudio) {
    try {
      audioCtx = new AudioCtor();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      const dest = audioCtx.createMediaStreamDestination();
      const master = audioCtx.createGain();
      master.gain.value = Math.max(0, Math.min(2, (style.volume ?? 100) / 100));
      master.connect(dest);
      // Elemen off-DOM: audionya HANYA masuk rekaman (tidak keluar lewat speaker),
      // dan elemen preview tidak disentuh sama sekali.
      for (const t of stream.getAudioTracks()) stream.removeTrack(t);
      for (const t of dest.stream.getAudioTracks()) stream.addTrack(t);
      for (const v of media.videos.values()) {
        try {
          audioCtx.createMediaElementSource(v).connect(master);
        } catch {
          /* sumber sudah pernah dibuat */
        }
      }
      for (const el of media.audios.values()) {
        try {
          audioCtx.createMediaElementSource(el).connect(master);
        } catch {
          /* sumber sudah pernah dibuat */
        }
      }
    } catch {
      audioCtx = null; // tanpa audio: video tetap diekspor (lebih baik daripada gagal total)
    }
  }

  let rec: MediaRecorder | null = null;
  let raf = 0;
  let pengaman = 0;
  let watchdog = 0;
  let blokirAutoplay = false;
  const bersih = () => {
    if (raf) cancelAnimationFrame(raf);
    if (pengaman) window.clearInterval(pengaman);
    if (watchdog) window.clearTimeout(watchdog);
    raf = 0;
    pengaman = 0;
    watchdog = 0;
    for (const v of media.videos.values()) {
      try {
        v.pause();
      } catch {
        /* abaikan */
      }
    }
    for (const el of media.audios.values()) {
      try {
        el.pause();
      } catch {
        /* abaikan */
      }
    }
  };

  try {
    rec = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: Math.max(500_000, Math.round((settings.bitrate || 8000) * 1000)),
      audioBitsPerSecond: 192_000,
    });
  } catch (e) {
    bersih();
    media.lepas();
    if (audioCtx) audioCtx.close().catch(() => undefined);
    throw new Error(`MediaRecorder menolak pengaturan ini (${e instanceof Error ? e.message : 'unknown'}). Coba resolusi/bitrate lebih rendah atau format WEBM.`);
  }

  const chunks: BlobPart[] = [];
  rec.ondataavailable = (e) => {
    if (e.data && e.data.size) chunks.push(e.data);
  };
  const blobSelesai = new Promise<Blob | null>((resolve) => {
    rec!.onstop = () => resolve(new Blob(chunks, { type: mime.split(';')[0] }));
    rec!.addEventListener('error', () => resolve(null));
  });

  const videoClips = clips.filter((c) => c.track === 'video').sort((a, b) => a.start - b.start);
  const audioClips = clips.filter((c) => c.track === 'audio');
  const rate = Math.max(0.1, style.speed || 1);

  /** Putar/jeda tiap media sesuai waktu rekaman + koreksi drift (sama seperti Player). */
  const sinkron = (t: number) => {
    for (const c of videoClips) {
      const a = c.assetId ? assets.find((x) => x.id === c.assetId) : null;
      const v = a ? media.videos.get(a.id) : undefined;
      if (!v) continue;
      const aktif = t >= c.start && t <= c.start + c.duration;
      const want = Math.max(0, (c.inPoint || 0) + (t - c.start));
      try {
        v.playbackRate = rate;
      } catch {
        /* abaikan */
      }
      if (aktif) {
        if (Math.abs(v.currentTime - want) > 0.35) {
          try {
            v.currentTime = want;
          } catch {
            /* abaikan */
          }
        }
        if (v.paused) putarAman(v, () => { blokirAutoplay = true; });
      } else if (!v.paused) v.pause();
    }
    for (const c of audioClips) {
      const el = media.audios.get(c.id);
      if (!el) continue;
      const aktif = t >= c.start && t <= c.start + c.duration;
      const want = Math.max(0, (c.inPoint || 0) + (t - c.start));
      try {
        el.playbackRate = rate;
      } catch {
        /* abaikan */
      }
      if (aktif) {
        if (Math.abs(el.currentTime - want) > 0.35) {
          try {
            el.currentTime = want;
          } catch {
            /* abaikan */
          }
        }
        if (el.paused) putarAman(el, () => { blokirAutoplay = true; });
      } else if (!el.paused) el.pause();
    }
  };

  onProgress?.({ phase: 'merekam', pct: 4, detik: 0, total: duration, pesan: 'Merekam…' });
  let mulai = 0;
  try {
    rec.start(250); // timeslice: data mengalir bertahap, tidak menunggu stop saja
    mulai = performance.now();
    await new Promise<void>((resolve, reject) => {
      let kelar = false;
      const akhiri = (err: Error | null) => {
        if (kelar) return;
        kelar = true;
        if (raf) cancelAnimationFrame(raf);
        if (pengaman) window.clearInterval(pengaman);
        if (watchdog) window.clearTimeout(watchdog);
        raf = 0;
        pengaman = 0;
        watchdog = 0;
        if (err) reject(err);
        else resolve();
      };
      // Watchdog: rekaman real-time tidak boleh menggantung tanpa batas.
      watchdog = window.setTimeout(
        () => akhiri(new Error('Perekaman melewati batas waktu (browser menahan tab ini). Tutup tab lain / jangan minimize layar lalu ulangi ekspor.')),
        (duration + 25) * 1000,
      );
      const langkah = () => {
        if (kelar) return;
        if (signal?.aborted) return akhiri(new Error('Export dibatalkan.'));
        if (blokirAutoplay) {
          return akhiri(new Error('Browser memblokir pemutaran media. Klik sekali di halaman ini, lalu jalankan Export lagi.'));
        }
        const t = Math.min((performance.now() - mulai) / 1000, duration);
        sinkron(t);
        drawFrame({ ctx, w, h, time: t, assets, clips, videos: media.videos, images: media.images, style, stageW, stageH });
        onProgress?.({ phase: 'merekam', pct: Math.min(99, 4 + (t / duration) * 95), detik: t, total: duration });
        if (t >= duration) akhiri(null);
      };
      const loop = () => {
        if (kelar) return;
        langkah();
        if (!kelar) raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      // rAF berhenti saat tab tersembunyi; interval ini menjaga rekaman tetap selesai.
      pengaman = window.setInterval(langkah, 400);
    });
  } catch (err) {
    bersih();
    try {
      if (rec.state !== 'inactive') rec.stop();
    } catch {
      /* abaikan */
    }
    media.lepas();
    if (audioCtx) audioCtx.close().catch(() => undefined);
    throw err;
  }

  try {
    if (rec.state !== 'inactive') rec.stop();
  } catch {
    /* abaikan */
  }
  // Blob dirakit saat onstop; beri batas waktu supaya tidak menunggu selamanya.
  const blob = await Promise.race([
    blobSelesai,
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 20000)),
  ]);
  bersih();
  media.lepas();
  if (audioCtx) audioCtx.close().catch(() => undefined);

  if (!blob || blob.size < 1024) {
    throw new Error('Hasil rekaman kosong. Browser kemungkinan memblokir perekaman di tab ini — coba lagi tanpa meminimize layar, atau turunkan resolusi.');
  }
  onProgress?.({ phase: 'menyimpan', pct: 100, detik: duration, total: duration, pesan: 'Menyimpan file…' });
  download(blob, `${namaFileAman(settings.filename)}.${ext}`);
  return { blob, ext, mime, duration, w, h, fallbackContainer };
}

/* ------------------------------------------------------------------ *
 *  Export foto (PNG) — frame pada playhead                             *
 * ------------------------------------------------------------------ */

export interface ExportPngArgs {
  assets: MediaAsset[];
  clips: Clip[];
  style: ExportStyle;
  /** Waktu frame yang diambil (detik) — biasanya posisi playhead. */
  time: number;
  filename: string;
  resolution?: string;
  stageW?: number;
  stageH?: number;
}

/** Ekspor satu frame timeline sebagai PNG (media off-DOM, sama persis dengan preview). */
export async function exportPng({ assets, clips, style, time, filename, resolution = '1080p', stageW, stageH }: ExportPngArgs) {
  if (!clips.length) throw new Error('Timeline masih kosong. Tambahkan media terlebih dahulu.');
  const media = await siapkanMedia({ assets, clips });
  try {
    if (media.gagal.length) throw new Error(`Media tidak dapat dibaca: ${media.gagal.join(', ')}.`);
    const canvas = document.createElement('canvas');
    const { w, h } = ukuranCanvas(RES_HEIGHT[resolution] || 1080, rasioDariMedia(clips, assets), media.videos, media.images);
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D tidak tersedia di browser ini.');
    // Video perlu di-seek ke waktu frame supaya PNG-nya bukan frame pertama.
    for (const c of clips.filter((x) => x.track === 'video')) {
      const a = c.assetId ? assets.find((x) => x.id === c.assetId) : null;
      const v = a ? media.videos.get(a.id) : undefined;
      if (!v || !(time >= c.start && time <= c.start + c.duration)) continue;
      try {
        v.currentTime = Math.max(0, (c.inPoint || 0) + (time - c.start));
      } catch {
        /* abaikan */
      }
      await tungguMuat(v, 'seeked', () => Math.abs(v.currentTime - ((c.inPoint || 0) + (time - c.start))) < 0.5, 5000);
    }
    drawFrame({ ctx, w, h, time, assets, clips, videos: media.videos, images: media.images, style, stageW, stageH });
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) throw new Error('Gagal membuat PNG dari canvas.');
    download(blob, `${namaFileAman(filename)}.png`);
  } finally {
    media.lepas();
  }
}
