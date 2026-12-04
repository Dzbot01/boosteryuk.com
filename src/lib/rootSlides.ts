import { SERVICE_SLIDES } from '../constants';

export const MAX_ROOT_SLIDES = 6;

/** Tiga gambar bawaan selalu ada; slot tambahan hanya ditampilkan bila tersimpan. */
export function rootSlides(refs: string[], api: string) {
  return Array.from({ length: MAX_ROOT_SLIDES }, (_, index) => {
    const ref = refs[index] || '';
    const match = /^asset:slide:([0-5]):([a-f0-9]+)$/.exec(ref);
    const image = match && Number(match[1]) === index ? `${api}?asset=slide&index=${index}&v=${match[2]}` : '';
    const fallback = SERVICE_SLIDES[index];
    if (!image && !fallback) return null;
    return { index, image: image || fallback.url, title: fallback?.title || `Slide ${index + 1}`, subtitle: fallback?.subtitle || '' };
  }).filter((slide): slide is NonNullable<typeof slide> => slide !== null);
}
