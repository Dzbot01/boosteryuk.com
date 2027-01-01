import { brandForCategory } from '../constants';
import type { SmmPlatform } from '../components/SmmPlatformFilter';
import { WA_REACTION_PROMO_ID } from '../data/waReactionPromo';

/** Contoh input target mengikuti kategori/platform yang dipilih (bukan selalu Instagram). */
const PLACEHOLDER_BY_SLUG: Record<string, string> = {
  tiktok: 'https://www.tiktok.com/@username/video/...',
  instagram: 'https://instagram.com/username',
  youtube: 'https://www.youtube.com/watch?v=...',
  whatsapp: 'https://whatsapp.com/channel/...',
  facebook: 'https://www.facebook.com/username',
  telegram: 'https://t.me/namachannel/...',
  threads: 'https://www.threads.net/@username',
  x: 'https://x.com/username/status/...',
  spotify: 'https://open.spotify.com/track/...',
  shopee: 'https://shopee.co.id/...',
  tokopedia: 'https://www.tokopedia.com/...',
  linkedin: 'https://www.linkedin.com/in/username',
  roblox: 'https://www.roblox.com/users/.../profile',
  'mobile-legends': 'ID User atau Nickname Mobile Legends',
  snackvideo: 'https://snackvideo.com/@username',
  twitch: 'https://www.twitch.tv/username',
  googlemaps: 'https://maps.google.com/?cid=...',
};

const PLATFORM_LABEL: Record<SmmPlatform, string> = {
  all: '',
  'mobile-legends': 'Mobile Legend',
  roblox: 'Roblox',
  tiktok: 'TikTok',
  instagram: 'Instagram',
  whatsapp: 'WhatsApp',
  facebook: 'Facebook',
  youtube: 'YouTube',
  googlemaps: 'Google Maps',
  telegram: 'Telegram',
  linkedin: 'LinkedIn',
  shopee: 'Shopee',
  snackvideo: 'Snack Video',
  spotify: 'Spotify',
  threads: 'Threads',
  x: 'Twitter',
  tokopedia: 'Tokopedia',
  twitch: 'Twitch',
};

export function targetPlaceholderFor(
  categoryName?: string | null,
  platform?: SmmPlatform,
  serviceId?: string | null,
): string {
  if (serviceId === WA_REACTION_PROMO_ID) return 'https://whatsapp.com/channel/...';
  const slug = (categoryName ? brandForCategory(categoryName)?.slug : '') || '';
  if (slug && PLACEHOLDER_BY_SLUG[slug]) return PLACEHOLDER_BY_SLUG[slug];
  // Kategori belum dikenali mereknya → pakai platform yang dipilih sebagai petunjuk.
  const label = platform ? PLATFORM_LABEL[platform] : '';
  for (const [key, placeholder] of Object.entries(PLACEHOLDER_BY_SLUG)) {
    const brand: SmmPlatform = key === 'googlemaps' ? 'googlemaps' : key as SmmPlatform;
    if (label && PLATFORM_LABEL[brand] === label) return placeholder;
  }
  return 'https://instagram.com/username';
}
