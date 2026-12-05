import { LayoutGrid } from 'lucide-react';
import { brandForCategory, brandIconUrl } from '../constants';

const PLATFORMS = [
  ['all', 'Semua', ''],
  ['mobile-legends', 'Mobile Legend', 'Mobile Legend'],
  ['roblox', 'Roblox', 'Roblox'],
  ['tiktok', 'TikTok', 'TikTok'],
  ['instagram', 'Instagram', 'Instagram'],
  ['whatsapp', 'WhatsApp', 'WhatsApp'],
  ['facebook', 'Facebook', 'Facebook'],
  ['youtube', 'YouTube', 'YouTube'],
  ['googlemaps', 'Maps', 'Google Maps'],
  ['telegram', 'Telegram', 'Telegram'],
  ['linkedin', 'LinkedIn', 'LinkedIn'],
  ['shopee', 'Shopee', 'Shopee'],
  ['snackvideo', 'Snack Video', 'Snack Video'],
  ['spotify', 'Spotify', 'Spotify'],
  ['threads', 'Threads', 'Threads'],
  ['x', 'Twitter', 'Twitter'],
  ['tokopedia', 'Tokopedia', 'Tokopedia'],
  ['twitch', 'Twitch', 'Twitch'],
] as const;
export type SmmPlatform = typeof PLATFORMS[number][0];

export function matchesSmmPlatform(category: string, platform: SmmPlatform): boolean {
  if (platform === 'all') return true;
  const slug = brandForCategory(category)?.slug;
  return slug === platform || (platform === 'youtube' && slug === 'youtubemusic');
}

export default function SmmPlatformFilter({ value, onChange, disabled }: { value: SmmPlatform; onChange: (value: SmmPlatform) => void; disabled?: boolean }) {
  return (
    <div className="mb-5" role="group" aria-label="Filter kategori berdasarkan platform">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,122px),1fr))] gap-2">
        {PLATFORMS.map(([id, label, name]) => {
          const brand = name ? brandForCategory(name) : null;
          return (
            <button key={id} type="button" disabled={disabled} onClick={() => onChange(id)} aria-pressed={value === id}
              className={`flex min-h-11 min-w-0 items-center gap-1 rounded-lg border px-1 py-1.5 text-left text-[10px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600 disabled:opacity-50 ${value === id ? 'border-cyan-500 bg-cyan-50 text-cyan-800 dark:border-cyan-400 dark:bg-cyan-950 dark:text-cyan-200' : 'border-slate-200 bg-white text-slate-600 hover:border-cyan-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
              {brand ? <span className="flex h-6 w-6 shrink-0 items-center justify-center" aria-hidden="true"><img src={id === 'instagram' ? '/brands/instagram-filter.png' : brandIconUrl(brand)} alt="" className={`object-contain ${brand.slug === 'mobile-legends' ? 'h-6 w-6' : id === 'instagram' ? 'h-6 w-6' : brand.fullColor ? 'h-6 w-6' : 'h-6 w-6 rounded-full p-1'}`} style={brand.fullColor || id === 'instagram' ? undefined : { backgroundColor: `#${brand.color}` }} /></span> : <LayoutGrid className="h-6 w-6 shrink-0" aria-hidden="true" />}
              <span className="whitespace-nowrap leading-tight">{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
