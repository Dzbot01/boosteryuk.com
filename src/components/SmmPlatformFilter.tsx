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
      <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
        {PLATFORMS.map(([id, label, name]) => {
          const brand = name ? brandForCategory(name) : null;
          return (
            <button key={id} type="button" disabled={disabled} onClick={() => onChange(id)} aria-pressed={value === id}
              className={`flex min-h-[68px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-[10px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600 disabled:opacity-50 ${value === id ? 'border-cyan-500 bg-cyan-50 text-cyan-800 dark:border-cyan-400 dark:bg-cyan-950 dark:text-cyan-200' : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
              {brand ? <span className="flex h-7 w-9 items-center justify-center" aria-hidden="true"><img src={brandIconUrl(brand)} alt="" className={`object-contain ${brand.slug === 'mobile-legends' ? 'h-7 w-9' : brand.fullColor ? 'h-6 w-6' : 'h-6 w-6 rounded-full p-1'}`} style={brand.fullColor ? undefined : { backgroundColor: `#${brand.color}` }} /></span> : <LayoutGrid className="h-7 w-7" aria-hidden="true" />}
              <span className="max-w-full break-words leading-tight">{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
