import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { brandForCategory, brandIconUrl } from '../constants';
import Server2ServiceBadge from './Server2ServiceBadge';

const COLOR = { primary: 'var(--by-primary)', dark: 'var(--by-ink)', secondary: 'var(--by-ink-2)', border: 'var(--by-line)' };
interface Option { value: string; label: string; iconHint?: string; badge?: string }

/** Small round brand badge shown in front of a dropdown result. */
function BrandBadge({ name }: { name: string }) {
  const brand = useMemo(() => brandForCategory(name), [name]);
  const [failed, setFailed] = useState(false);

  const initials = name.trim().slice(0, 2).toUpperCase();

  // Tanpa merek resmi yang cocok: badge netral berisi inisial nama kategori
  // agar setiap baris kategori tetap memiliki ikon yang merujuk namanya.
  if (!brand) {
    return (
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-500/90 ring-1 ring-black/5 dark:bg-slate-600" aria-hidden>
        <span className="font-display text-[8px] font-extrabold text-white">{initials}</span>
      </span>
    );
  }
  const full = Boolean(brand.fullColor);
  const wide = brand.slug === 'mobile-legends';

  return (
    <span
      className={`flex h-5 ${wide ? 'w-8' : 'w-5'} shrink-0 items-center justify-center overflow-hidden ${full ? '' : 'rounded-full ring-1 ring-black/5'}`}
      style={full ? undefined : { background: `#${brand.color}` }}
      aria-hidden
    >
      {failed ? (
        <span className="font-display text-[8px] font-extrabold text-white">{initials}</span>
      ) : (
        <img
          src={brandIconUrl(brand, 'ffffff')}
          alt=""
          className={wide ? 'h-5 w-8 object-contain' : full ? 'h-4 w-4 object-contain' : 'h-3 w-3 object-contain'}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}


export function CustomSelect({
  id,
  ariaLabel,
  value,
  options,
  onChange,
  placeholder = 'Pilih...',
  disabled = false,
  searchable = false,
  searchPlaceholder = 'Cari...',
  showBrand = false,
  server2Icons = false,
  widePanel = false,
  wrapText = false,
}: {
  id: string;
  ariaLabel?: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  /** Render a round social-media brand badge before each option label. */
  showBrand?: boolean;
  server2Icons?: boolean;
  /** Let the panel grow wider than the trigger so long labels fit on one line. */
  widePanel?: boolean;
  /** Wrap text onto lines below rather than truncating or scrolling horizontally. */
  wrapText?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) return;
    const outside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((option) => option.label.toLowerCase().includes(q)) : options;
  }, [options, query]);


  return (
    <div ref={rootRef} className="relative" onKeyDown={(event) => { if (open && event.key === 'Escape') { event.stopPropagation(); setOpen(false); setQuery(''); } }}>
      <button
        id={id}
        aria-label={ariaLabel}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={`flex ${wrapText && selected ? 'min-h-[44px] py-2' : 'h-11'} w-full items-center justify-between gap-2 rounded-xl border bg-white pl-3.5 pr-3 text-left text-[13.5px] outline-none transition-colors focus-visible:ring-4 focus-visible:ring-cyan-500/10 dark:bg-slate-800 ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
        style={{ borderColor: COLOR.border }}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {showBrand && selected && (server2Icons ? <Server2ServiceBadge name={selected.iconHint || selected.label} /> : <BrandBadge name={selected.label} />)}
          <span
            className={`min-w-0 flex-1 ${wrapText && selected ? 'whitespace-normal break-words text-[13px] leading-snug' : 'truncate'}`}
            style={{ color: selected ? COLOR.dark : 'var(--by-placeholder)' }}
          >
            {selected?.label || placeholder}
          </span>
          {selected?.badge && (
            <span className="shrink-0 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wide text-white">
              {selected.badge}
            </span>
          )}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} style={{ color: COLOR.secondary }} strokeWidth={2.2} />
      </button>

      {open && (
        <div
          className={`absolute left-0 top-full z-40 mt-1 overflow-hidden rounded-xl border bg-white shadow-[0_8px_24px_-8px_rgba(23,32,51,0.18)] dark:border-slate-700 dark:bg-slate-900 ${
            widePanel ? 'w-max min-w-full max-w-[min(560px,88vw)]' : 'right-0 w-full'
          }`}
          style={{ borderColor: COLOR.border }}
          role="listbox"
        >
          {searchable && (
            <div className="border-b p-2 dark:border-slate-700" style={{ borderColor: COLOR.border }}>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2" style={{ color: COLOR.secondary }} />
                <input
                  autoFocus
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={searchPlaceholder}
                  className="h-9 w-full rounded-lg border bg-white pl-8 pr-3 text-[13px] outline-none focus:border-cyan-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  style={{ borderColor: COLOR.border }}
                />
              </div>
            </div>
          )}
          <div
            className={`max-h-[320px] overflow-y-auto overscroll-contain ${
              widePanel ? 'overflow-x-auto' : 'overflow-x-hidden'
            }`}
          >
            {visible.length === 0 ? (
              <p className="px-3.5 py-6 text-center text-[12.5px]" style={{ color: 'var(--by-placeholder)' }}>Tidak ada hasil</p>
            ) : visible.map((option) => {
              const active = option.value === value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => { onChange(option.value); setOpen(false); setQuery(''); }}
                  className={`flex w-full ${wrapText ? 'min-h-[44px] py-2.5 sm:py-3 items-start' : 'h-11 items-center'} gap-2.5 border-b px-3.5 text-left last:border-b-0 hover:bg-cyan-50 dark:border-slate-700 dark:hover:bg-slate-800 transition-colors ${
                    widePanel ? 'w-max min-w-full whitespace-nowrap' : ''
                  }`}
                  style={{ borderColor: COLOR.border, background: active ? 'var(--by-active)' : undefined }}
                >
                  {showBrand && (server2Icons ? <Server2ServiceBadge name={option.iconHint || option.label} /> : <BrandBadge name={option.label} />)}
                  <span
                    className={`min-w-0 flex-1 dark:text-slate-200 ${
                      wrapText
                        ? 'whitespace-normal break-words text-[13px] leading-snug'
                        : widePanel
                          ? 'whitespace-nowrap text-[13.5px]'
                          : 'truncate text-[13.5px]'
                    }`}
                    style={{ color: active ? COLOR.primary : COLOR.dark }}
                    title={option.label}
                  >
                    {option.label}
                  </span>
                  {option.badge && (
                    <span className="shrink-0 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wide text-white">
                      {option.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
