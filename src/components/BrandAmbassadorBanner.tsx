import { useEffect, useState } from 'react';
import { IS_CHILD_PANEL } from '../lib/apiBase';
import {
  brandAmbassadorApi,
  resolveBaBannerUrl,
  type BaBanner,
  type BaBannerSlot,
} from '../services/brandAmbassadorApi';

let cachePromise: Promise<BaBanner[]> | null = null;
let cacheTime = 0;
const CACHE_TTL_MS = 30_000;

export function invalidateBaBannerCache() {
  cachePromise = null;
  cacheTime = 0;
}

function loadPublicBanners(): Promise<BaBanner[]> {
  const now = Date.now();
  if (!cachePromise || now - cacheTime > CACHE_TTL_MS) {
    cacheTime = now;
    cachePromise = brandAmbassadorApi.publicBanners().catch(() => []);
  }
  return cachePromise;
}

const safeExternalHref = (raw: string | null | undefined) => {
  const s = (raw || '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
};

/**
 * Menampilkan gambar promo Brand Ambassador pada slot halaman Dashboard atau Overview.
 * Otomatis tidak tampil di child panel dan selalu menyesuaikan lebar layar (mobile mengikuti desktop).
 * Bila `frameless` aktif (gambar transparan tanpa background), tampil tanpa kotak border/background.
 */
export default function BrandAmbassadorBanner({
  slot,
  className = '',
  defaultBanner = null,
  frameless = false,
}: {
  slot: BaBannerSlot;
  className?: string;
  defaultBanner?: BaBanner | null;
  frameless?: boolean;
}) {
  const [banner, setBanner] = useState<BaBanner | null>(defaultBanner);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (IS_CHILD_PANEL) return;
    let alive = true;
    loadPublicBanners().then((list) => {
      if (!alive) return;
      const found = list.find((b) => b.slot === slot && b.installed && b.active && b.image_url);
      setBanner(found || defaultBanner || null);
      setFailed(false);
    });
    return () => {
      alive = false;
    };
  }, [slot, defaultBanner]);

  if (IS_CHILD_PANEL || !banner || failed) return null;
  const imgSrc = resolveBaBannerUrl(banner.image_url);
  if (!imgSrc) return null;

  const href = safeExternalHref(banner.link_url);
  const alt =
    banner.alt_text?.trim() ||
    `Promo Brand Ambassador${banner.ambassador_name ? ` — ${banner.ambassador_name}` : ''}`;

  const content = frameless ? (
    <div data-ba-banner-slot={slot} className={className}>
      <img
        src={imgSrc}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className="mx-auto block h-auto w-full max-w-full object-contain sm:max-w-2xl lg:max-w-3xl"
      />
    </div>
  ) : (
    <div
      data-ba-banner-slot={slot}
      className={`overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      <img
        src={imgSrc}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className="block h-auto w-full max-w-full object-cover"
      />
    </div>
  );

  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={alt}
        className="block rounded-2xl transition hover:opacity-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
      >
        {content}
      </a>
    );
  }

  return content;
}
