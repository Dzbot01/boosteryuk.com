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

/**
 * Gabungkan filter CSS jadi properti canvas (kecerahan/kontras/saturasi + preset).
 * String KOSONG bila tidak ada yang diubah: ctx.filter lalu tidak disentuh sama
 * sekali. Ini penting — sebagian browser/GPU mengembalikan frame hitam bila
 * drawImage(video) dijalankan dengan ctx.filter terpasang, walau nilainya netral.
 */
export function cssToCanvas(adjust: Record<string, number>, filterCss: string, strength: number) {
  const a = { Brightness: 0, Contrast: 0, Saturation: 0, ...adjust };
  const diubah = (v: number) => Math.abs(Number(v) || 0) > 0.5;
  const parts: string[] = [];
  if (diubah(a.Brightness)) parts.push(`brightness(${(100 + a.Brightness) / 100})`);
  if (diubah(a.Contrast)) parts.push(`contrast(${(100 + a.Contrast) / 100})`);
  if (diubah(a.Saturation)) parts.push(`saturate(${(100 + a.Saturation) / 100})`);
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

/** Hasil satu percobaan menggambar frame. */
export type HasilFrame =
  /** Media benar-benar digambar ke canvas. */
  | 'media'
  /** Tidak ada clip media pada waktu ini → canvas diisi hitam (jeda antar clip). */
  | 'kosong'
  /** Clip ADA tetapi medianya belum bisa didekode (sedang seek / buffering) →
   *  canvas DIBIARKAN apa adanya. Frame terakhir tetap terekam, jadi hasilnya
   *  video yang menahan gambar sebentar — BUKAN kedipan layar hitam. */
  | 'tunggu';

/**
 * Gambar satu frame timeline ke canvas (dipakai untuk PNG maupun rekaman video).
 *
 * Aturan utamanya: canvas hanya dihapus/ditimpa bila memang ada yang mau
 * digambar. Versi lama selalu mengisi hitam lebih dulu lalu menggambar "bila
 * media siap"; akibatnya setiap kali elemen video sedang seek (koreksi drift)
 * atau belum selesai buffering, frame yang terekam adalah layar hitam — itulah
 * penyebab ekspor berisi video hitam/kosong walau preview normal.
 */
export function drawFrame({ ctx, w, h, time, assets, clips, videos, images, style, stageW, stageH }: DrawArgs): HasilFrame {
  /** Jeda antar clip / media tanpa berkas: hitam memang isi frame yang benar. */
  const frameHitam = (): HasilFrame => {
    ctx.save();
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    return 'kosong';
  };

  // Clip media (gambar ATAU video) yang berada di bawah waktu ini; gambar hidup di
  // track 'video' sama seperti video, jadi keduanya ikut ter-render.
  const clip = clips.find((c) => c.track === 'video' && time >= c.start && time <= c.start + c.duration);
  const asset = clip?.assetId ? assets.find((a) => a.id === clip.assetId) : undefined;

  let sumber: CanvasImageSource | null = null;
  let sw = 0;
  let sh = 0;
  if (asset?.kind === 'video') {
    const v = videos.get(asset.id);
    if (!v) return frameHitam();
    // Sedang seek / belum punya frame terdecode → tunggu, jangan hitamkan canvas.
    if (v.seeking || v.readyState < 2 || !(v.videoWidth > 0)) return 'tunggu';
    sumber = v;
    sw = v.videoWidth || 16;
    sh = v.videoHeight || 9;
  } else if (asset?.kind === 'image') {
    const im = images.get(asset.id);
    if (!im) return frameHitam();
    if (!im.complete || !(im.naturalWidth > 0)) return 'tunggu';
    sumber = im;
    sw = im.naturalWidth;
    sh = im.naturalHeight;
  } else {
    return frameHitam();
  }

  ctx.save();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  const filter = cssToCanvas(style.adjust, style.filterCss, style.filterStrength);
  if (filter) {
    try {
      ctx.filter = filter;
    } catch {
      /* browser tanpa ctx.filter: frame tetap digambar apa adanya */
    }
  }
  ctx.globalAlpha = Math.max(0, Math.min(1, (style.opacity ?? 100) / 100));

  // Skala mengikuti preview Player: 100% = ukuran asli 1:1.
  const scale = Math.max(0.05, (style.zoomPct ?? 100) / 100);
  const kx = stageW && stageW > 0 ? w / stageW : 1;
  const ky = stageH && stageH > 0 ? h / stageH : 1;

  if (sumber && sw > 0 && sh > 0) {
    const ratio = Math.min(w / sw, h / sh);
    const dw = sw * ratio * scale;
    const dh = sh * ratio * scale;
    ctx.drawImage(sumber, (w - dw) / 2 + (style.posX || 0) * kx, (h - dh) / 2 + (style.posY || 0) * ky, dw, dh);
  }
  ctx.restore();
  return 'media';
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

/** Tunggu sebentar (dipakai pra-gulung ekspor; tidak bergantung requestAnimationFrame). */
const tidur = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/**
 * Tunggu sampai elemen video punya frame yang bisa digambar: tidak sedang seek dan
 * readyState minimal HAVE_CURRENT_DATA. Tanpa ini, rekaman dimulai sebelum decoder
 * siap dan awal file berisi layar hitam.
 */
async function tungguSiap(el: HTMLVideoElement, timeoutMs = 8000, signal?: ExportSignal): Promise<boolean> {
  const batas = Date.now() + timeoutMs;
  while (Date.now() < batas) {
    if (signal?.aborted) return false;
    if (!el.seeking && el.readyState >= 2 && el.videoWidth > 0) return true;
    await tidur(50);
  }
  return !el.seeking && el.readyState >= 2 && el.videoWidth > 0;
}

/**
 * Durasi clip yang masih PLACEHOLDER diperbaiki dari durasi media yang benar-benar
 * terbaca saat ekspor. Ketika metadata video belum sempat masuk store, clip dibuat
 * dengan durasi 0.1 detik; bila itu ikut diekspor, hasilnya file super pendek yang
 * tampak "kosong" (atau layar hitam sepanjang audio yang lebih panjang).
 * Catatan: trim manual tidak bisa menghasilkan clip 0.1 detik (batas minimum trim 1
 * detik), jadi nilai <= 0.1 selalu berarti placeholder.
 */
export function perbaikiClip(clips: Clip[], assets: MediaAsset[], media: MediaSiap): Clip[] {
  return clips.map((c) => {
    if (!c.assetId) return c;
    const a = assets.find((x) => x.id === c.assetId);
    if (!a) return c;
    const elemen = c.track === 'audio' ? media.audios.get(c.id) : a.kind === 'video' ? media.videos.get(a.id) : undefined;
    const asli = Number(elemen?.duration || a.duration || 0);
    if (!isFinite(asli) || asli <= 0) return c;
    const placeholder = c.pending === true || c.duration <= 0.1;
    if (!placeholder) return c;
    return { ...c, duration: Math.max(0.1, asli - Math.max(0, c.inPoint || 0)), pending: false };
  });
}

/** Elemen yang janji play()-nya masih berjalan — jangan dipanggil ulang. */
const janjiPlay = new WeakSet<HTMLMediaElement>();

/**
 * putar() defensif + anti-bentrok.
 *  - Elemen yang janjinya belum selesai TIDAK dipanggil lagi: pemanggilan berulang
 *    membuat play() saling membatalkan (AbortError) sehingga video tidak pernah
 *    benar-benar berjalan, currentTime diam, koreksi drift lalu men-seek tiap frame
 *    → seluruh hasil rekaman jadi layar hitam.
 *  - NotAllowedError (autoplay ditolak) dicoba sekali lagi dalam keadaan bisu,
 *    karena pemutaran tanpa suara selalu diizinkan browser. Lebih baik video
 *    terbentuk tanpa suara daripada tidak terbentuk sama sekali.
 */
function putarAman(el: HTMLMediaElement, onBlokir: () => void) {
  if (janjiPlay.has(el) || !el.paused) return;
  janjiPlay.add(el);
  const coba = (bisukan: boolean) => {
    try {
      if (bisukan) el.muted = true;
      const p = el.play() as unknown as Promise<void> | undefined;
      if (!p || typeof p.then !== 'function') {
        janjiPlay.delete(el);
        return;
      }
      p.then(
        () => janjiPlay.delete(el),
        (e: unknown) => {
          // AbortError = play() digantikan seek/pause (wajar). NotAllowedError = autoplay
          // diblokir browser → coba bisu; bila masih ditolak, laporkan ke user.
          if ((e as { name?: string })?.name === 'NotAllowedError') {
            if (!bisukan) {
              coba(true);
              return;
            }
            onBlokir();
          }
          janjiPlay.delete(el);
        },
      );
    } catch {
      janjiPlay.delete(el);
    }
  };
  coba(false);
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
  /** True bila browser menahan AudioContext sehingga file tidak berisi suara. */
  tanpaAudio: boolean;
  /** Jumlah frame yang benar-benar berisi media (0 berarti hasil pasti hitam). */
  frameMedia: number;
  /** Jumlah frame yang ditahan karena media belum siap didekode. */
  frameTunggu: number;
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

  /* AudioContext dibuat SEBELUM await apa pun: di titik ini klik Export masih
     dihitung browser sebagai gestur user, jadi context diizinkan berjalan. Kalau
     baru dibuat setelah media selesai dimuat, context bisa tertahan (suspended);
     elemen video yang suaranya dirutekan ke graph suspended ikut MACET sehingga
     currentTime tidak maju, koreksi drift men-seek tanpa henti, dan hasil rekaman
     berubah jadi layar hitam. */
  const AudioCtor: typeof AudioContext | undefined =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  let audioCtx: AudioContext | null = null;
  if (AudioCtor) {
    try {
      audioCtx = new AudioCtor();
      if (audioCtx.state !== 'running') await Promise.race([audioCtx.resume(), tidur(3000)]);
    } catch {
      audioCtx = null;
    }
  }
  if (audioCtx && audioCtx.state !== 'running') {
    // Context tidak bisa dijalankan: tutup, dan ekspor lanjut tanpa audio (elemen
    // akan dibisukan supaya pemutarannya tidak mungkin ditahan browser).
    try {
      await audioCtx.close();
    } catch {
      /* abaikan */
    }
    audioCtx = null;
  }
  const tutupAudio = () => {
    if (audioCtx) audioCtx.close().catch(() => undefined);
  };

  onProgress?.({ phase: 'menyiapkan', pct: 2, detik: 0, total: duration, pesan: 'Memuat media…' });
  const media = await siapkanMedia({ assets, clips });
  if (media.gagal.length) {
    media.lepas();
    tutupAudio();
    throw new Error(`Media tidak dapat dibaca: ${media.gagal.join(', ')}. Muat ulang filenya lalu coba ekspor lagi.`);
  }

  /* Durasi clip placeholder (0.1 detik / pending) diperbaiki dari media asli, lalu
     SEMUA langkah berikut memakai daftar yang sudah rapi: rasio canvas, panjang
     rekaman, sinkronisasi, dan penggambaran frame. */
  const clipSiap = perbaikiClip(clips, assets, media);
  const durasi = args.duration && args.duration > 0 ? args.duration : Math.max(duration, projectEnd(clipSiap));

  const canvas = document.createElement('canvas');
  const { w, h } = ukuranCanvas(RES_HEIGHT[settings.resolution] || 1080, rasioDariMedia(clipSiap, assets), media.videos, media.images);
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    media.lepas();
    tutupAudio();
    throw new Error('Canvas 2D tidak tersedia di browser ini.');
  }
  if (typeof canvas.captureStream !== 'function') {
    media.lepas();
    tutupAudio();
    throw new Error('Browser ini tidak mendukung canvas.captureStream, jadi video tidak bisa direkam. Coba Chrome/Edge/Firefox terbaru atau ekspor PNG.');
  }

  const mime = pilihMime(settings.format);
  if (!mime) {
    media.lepas();
    tutupAudio();
    throw new Error('Browser ini tidak mendukung perekaman video (tidak ada codec yang cocok). Coba format WEBM atau ekspor PNG.');
  }
  const ext = mime.includes('mp4') ? 'mp4' : 'webm';
  const fallbackContainer = settings.format !== 'WEBM' && ext !== 'mp4';

  /* ---- Audio: campur suara video asli + semua clip audio ke satu tujuan ---- */
  const stream = canvas.captureStream(settings.fps);
  const punyaAudio = media.videos.size > 0 || media.audios.size > 0;
  if (audioCtx && punyaAudio) {
    try {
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
  /** True bila timeline punya suara tetapi tidak bisa ikut direkam. */
  const tanpaAudio = punyaAudio && !audioCtx;
  if (!audioCtx) {
    // Tanpa graph audio, semua elemen off-DOM dibisukan: pemutaran bisu SELALU
    // diizinkan browser, jadi frame video pasti berjalan walau tanpa suara.
    for (const v of media.videos.values()) {
      try {
        v.muted = true;
      } catch {
        /* abaikan */
      }
    }
    for (const el of media.audios.values()) {
      try {
        el.muted = true;
      } catch {
        /* abaikan */
      }
    }
    if (tanpaAudio)
      onProgress?.({ phase: 'menyiapkan', pct: 3, detik: 0, total: durasi, pesan: 'Browser menahan audio — video tetap diekspor tanpa suara.' });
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

  const videoClips = clipSiap.filter((c) => c.track === 'video').sort((a, b) => a.start - b.start);
  const audioClips = clipSiap.filter((c) => c.track === 'audio');
  const rate = Math.max(0.1, style.speed || 1);
  /** Frame yang benar-benar berisi media, dan yang ditahan karena media belum siap. */
  let frameMedia = 0;
  let frameTunggu = 0;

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
        // Seek HANYA bila elemen tidak sedang seek: men-seek tiap frame membuat
        // decoder terus membatalkan pekerjaannya dan frame tidak pernah tergambar.
        if (!v.seeking && Math.abs(v.currentTime - want) > 0.35) {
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

  /* ---- Pra-gulung: frame pertama HARUS sudah berisi media sebelum recorder
     dinyalakan. Tiap video di-seek ke titik masuk clipnya lalu ditunggu sampai
     punya frame terdecode; tanpa langkah ini awal file selalu hitam (dan bila
     media tidak pernah siap, seluruh file jadi hitam). ---- */
  onProgress?.({ phase: 'menyiapkan', pct: 3, detik: 0, total: durasi, pesan: 'Menyiapkan frame pertama…' });
  for (const c of videoClips) {
    const a = c.assetId ? assets.find((x) => x.id === c.assetId) : null;
    const v = a ? media.videos.get(a.id) : undefined;
    if (!v) continue;
    const titik = Math.max(0, c.inPoint || 0);
    if (!v.seeking && Math.abs(v.currentTime - titik) > 0.05) {
      try {
        v.currentTime = titik;
      } catch {
        /* abaikan */
      }
    }
    await tungguSiap(v, 8000, signal);
  }
  const gambarFrame = (time: number) =>
    drawFrame({ ctx, w, h, time, assets, clips: clipSiap, videos: media.videos, images: media.images, style, stageW, stageH });
  let hasilAwal = gambarFrame(0);
  const batasAwal = Date.now() + 10000;
  while (hasilAwal === 'tunggu' && Date.now() < batasAwal && !signal?.aborted) {
    await tidur(80);
    hasilAwal = gambarFrame(0);
  }
  if (signal?.aborted) {
    bersih();
    media.lepas();
    tutupAudio();
    throw new Error('Export dibatalkan.');
  }
  if (hasilAwal === 'media') frameMedia++;

  onProgress?.({ phase: 'merekam', pct: 4, detik: 0, total: durasi, pesan: 'Merekam…' });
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
        (durasi + 25) * 1000,
      );
      const langkah = () => {
        if (kelar) return;
        if (signal?.aborted) return akhiri(new Error('Export dibatalkan.'));
        if (blokirAutoplay) {
          return akhiri(new Error('Browser memblokir pemutaran media. Klik sekali di halaman ini, lalu jalankan Export lagi.'));
        }
        const t = Math.min((performance.now() - mulai) / 1000, durasi);
        sinkron(t);
        // Canvas HANYA ditimpa bila memang ada yang bisa digambar. Saat media sedang
        // seek/buffering, frame terakhir dibiarkan tertahan — hasilnya video yang
        // menahan gambar sejenak, bukan kedipan layar hitam.
        const hasil = gambarFrame(t);
        if (hasil === 'media') frameMedia++;
        else if (hasil === 'tunggu') frameTunggu++;
        onProgress?.({ phase: 'merekam', pct: Math.min(99, 4 + (t / durasi) * 95), detik: t, total: durasi });
        if (t >= durasi) akhiri(null);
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
  /* Penjaga terakhir: file hitam tidak boleh sampai ke tangan user. Bila timeline
     punya clip media tetapi tidak satu frame pun berhasil digambar, ekspor dibalas
     pesan yang bisa ditindaklanjuti (bukan file rusak yang membingungkan). */
  const adaClipMedia = videoClips.some((c) => {
    const a = c.assetId ? assets.find((x) => x.id === c.assetId) : null;
    return !!a && !!a.url && (a.kind === 'video' || a.kind === 'image');
  });
  if (adaClipMedia && frameMedia === 0) {
    throw new Error(
      'Hasil rekaman tidak memuat gambar media sama sekali (browser menahan decode video di tab ini). Tutup tab lain, jangan minimize layar, atau turunkan resolusi lalu ulangi ekspor.',
    );
  }
  onProgress?.({ phase: 'menyimpan', pct: 100, detik: durasi, total: durasi, pesan: 'Menyimpan file…' });
  download(blob, `${namaFileAman(settings.filename)}.${ext}`);
  return { blob, ext, mime, duration: durasi, w, h, fallbackContainer, tanpaAudio, frameMedia, frameTunggu };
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
    // Durasi placeholder diperbaiki dulu: playhead yang berada di luar durasi 0.1
    // detik (metadata belum masuk store) akan membuat PNG hitam.
    const clipSiap = perbaikiClip(clips, assets, media);
    const canvas = document.createElement('canvas');
    const { w, h } = ukuranCanvas(RES_HEIGHT[resolution] || 1080, rasioDariMedia(clipSiap, assets), media.videos, media.images);
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D tidak tersedia di browser ini.');
    // Video perlu di-seek ke waktu frame supaya PNG-nya bukan frame pertama.
    for (const c of clipSiap.filter((x) => x.track === 'video')) {
      const a = c.assetId ? assets.find((x) => x.id === c.assetId) : null;
      const v = a ? media.videos.get(a.id) : undefined;
      if (!v || !(time >= c.start && time <= c.start + c.duration)) continue;
      try {
        v.currentTime = Math.max(0, (c.inPoint || 0) + (time - c.start));
      } catch {
        /* abaikan */
      }
      await tungguMuat(v, 'seeked', () => Math.abs(v.currentTime - ((c.inPoint || 0) + (time - c.start))) < 0.5, 5000);
      // Tunggu sampai frame-nya benar-benar bisa digambar (seek selesai + terdecode).
      await tungguSiap(v, 5000);
    }
    const hasil = drawFrame({ ctx, w, h, time, assets, clips: clipSiap, videos: media.videos, images: media.images, style, stageW, stageH });
    if (hasil === 'tunggu')
      throw new Error('Frame video belum siap digambar (browser masih men-decode media ini). Tunggu sebentar lalu ulangi, atau geser playhead ke bagian yang sudah tampil di preview.');
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) throw new Error('Gagal membuat PNG dari canvas.');
    download(blob, `${namaFileAman(filename)}.png`);
  } finally {
    media.lepas();
  }
}
