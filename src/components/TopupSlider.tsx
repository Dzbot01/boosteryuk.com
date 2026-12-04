import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useSlides } from '../lib/useSlides';

const SLIDE_INTERVAL = 4500;

/** Slider Topup memakai data dan perilaku yang sama seperti halaman SMM. */
export default function TopupSlider() {
  const SLIDES = useSlides();

  const [index, setIndex] = useState(0);
  const paused = useRef(false);
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const activeIndex = index % SLIDES.length;

  const next = useCallback(() => {
    setIndex((i) => (i + 1) % SLIDES.length);
  }, [SLIDES.length]);

  // Auto-advance the slider, pausing while the pointer is over it.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!paused.current) next();
    }, SLIDE_INTERVAL);
    return () => window.clearInterval(timer);
  }, [next]);

  return (
        <div
          className="relative mx-auto aspect-[16/9] w-full overflow-hidden rounded-[22px] border border-slate-200 shadow-[0_18px_44px_-28px_rgba(15,23,42,0.5)] dark:border-slate-700/60 sm:aspect-[21/8] lg:![aspect-ratio:var(--slide-aspect)]"
          style={{ '--slide-aspect': ratios[SLIDES[activeIndex].url] || 3 } as CSSProperties}
          data-slider-topup="true"
          onMouseEnter={() => (paused.current = true)}
          onMouseLeave={() => (paused.current = false)}
        >
          {/* horizontal track containing all slides side by side */}
          <div
            className="flex h-full transition-transform duration-500 ease-out"
            style={{
              width: `${SLIDES.length * 100}%`,
              transform: `translateX(-${activeIndex * (100 / SLIDES.length)}%)`,
            }}
          >
            {SLIDES.map((slide) => (
              <div
                key={slide.url}
                className="h-full"
                style={{ width: `${100 / SLIDES.length}%` }}
              >
                <img
                  src={slide.url}
                  alt={slide.title}
                  className="h-full w-full object-cover lg:object-contain"
                  onLoad={(event) => {
                    const { naturalWidth, naturalHeight } = event.currentTarget;
                    if (naturalWidth && naturalHeight) setRatios((old) => old[slide.url] === naturalWidth / naturalHeight ? old : { ...old, [slide.url]: naturalWidth / naturalHeight });
                  }}
                  loading={slide.url === SLIDES[0].url ? 'eager' : 'lazy'}
                />
              </div>
            ))}
          </div>

          {/* dots */}
          <div className="absolute bottom-4 right-5 flex items-center gap-1.5 sm:bottom-6 sm:right-8">
            {SLIDES.map((s, i) => (
              <button
                key={s.url}
                onClick={() => setIndex(i)}
                aria-label={`Slide ${i + 1}`}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  i === activeIndex ? 'w-6 bg-white dark:bg-slate-900' : 'w-1.5 bg-white/50 hover:bg-white/80 dark:bg-slate-900/50'
                }`}
              />
            ))}
          </div>
        </div>
  );
}
