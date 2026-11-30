/**
 * Pembaca file transkrip .srt (subtitle) — dipakai untuk subtitle suara AI Guri.
 * -------------------------------------------------------------
 * Sumber teks ucapan adalah file .srt hasil ElevenLabs yang diunggah ke folder
 * public (mis. /guri-sapaan.srt), BUKAN teks yang diketik ulang di kode, supaya
 * subtitle selalu persis sama dengan audio yang dipasang.
 *
 * Format yang dibaca:
 *   1
 *   00:00:00,160 --> 00:00:04,080
 *   Halo, Kak! Selamat datang di
 *   website boosteryuk.com. Lagi
 *
 * Aturan baca dibuat toleran: BOM, CRLF, nomor urut hilang, pemisah waktu pakai
 * titik (00:00:01.500), teks multi-baris digabung jadi satu kalimat, dan tag
 * subtitle ({\an8}, <i>, \N) dibuang.
 */

/** Satu baris teks ucapan beserta rentang waktunya (detik). */
export interface SrtCue {
  /** Waktu mulai (detik). */
  start: number;
  /** Waktu selesai (detik). */
  end: number;
  /** Teks yang diucapkan. */
  text: string;
}

/** "00:01:02,340" atau "00:01:02.340" → 62.34 detik. NaN bila tidak sah. */
export function waktuSrt(marca: string): number {
  const m = marca.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})[.,](\d{1,3})$/);
  if (!m) return Number.NaN;
  const [, jam, menit, detik, mili] = m;
  return Number(jam) * 3600 + Number(menit) * 60 + Number(detik) + Number(mili.padEnd(3, '0')) / 1000;
}

/** Buang tag subtitle dan rapikan spasi; baris teks digabung jadi satu kalimat. */
export function bersihTeksSrt(baris: string[]): string {
  return baris
    .join(' ')
    .replace(/\{[^}]*\}/g, ' ')   // {\an8} dsb
    .replace(/<[^>]+>/g, ' ')     // <i>, <b>
    .replace(/\\N/gi, ' ')        // pemisah baris SRT
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Ubah isi file .srt menjadi daftar cue terurut.
 * Blok yang tidak punya baris waktu dilewati (mis. catatan di akhir file).
 */
export function parseSrt(teks: string): SrtCue[] {
  const isi = teks.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const cues: SrtCue[] = [];
  for (const blok of isi.split(/\n{2,}/)) {
    const baris = blok.split('\n').filter((l) => l.trim().length > 0);
    const iWaktu = baris.findIndex((l) => l.includes('-->'));
    if (iWaktu < 0) continue;
    const [kiri, kanan] = baris[iWaktu].split('-->');
    const start = waktuSrt(kiri);
    const end = waktuSrt(kanan);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const text = bersihTeksSrt(baris.slice(iWaktu + 1));
    if (!text) continue;
    cues.push({ start, end, text });
  }
  return cues.sort((a, b) => a.start - b.start);
}

/**
 * Gabungkan cue yang sangat pendek ke cue sebelumnya.
 * ElevenLabs kadang memotong satu kata jadi cue 0,1-0,3 detik sehingga subtitle
 * hanya berkedip. Contoh nyata: cue "ya." sepanjang 0,18 detik digabung ke
 * kalimat "Kalau butuh bantuan, hubungi aku via WhatsApp atau email".
 * @param maksDetik cue dengan durasi ≤ nilai ini digabung ke sebelumnya.
 */
export function gabungCuePendek(cues: SrtCue[], maksDetik = 0.45): SrtCue[] {
  const hasil: SrtCue[] = [];
  for (const cue of cues) {
    const terakhir = hasil[hasil.length - 1];
    const pendek = cue.end - cue.start <= maksDetik;
    // Hanya digabung bila memang menyambung langsung (jeda ≤ 0,2 detik).
    if (terakhir && pendek && cue.start - terakhir.end <= 0.2) {
      terakhir.end = cue.end;
      terakhir.text = `${terakhir.text} ${cue.text}`.replace(/\s+/g, ' ').trim();
      continue;
    }
    hasil.push({ ...cue });
  }
  return hasil;
}
