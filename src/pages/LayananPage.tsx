import Seo from '../components/Seo';
import { faqJsonLd, staticSeo } from '../seo/content';
import SmmPanelInfo from '../components/SmmPanelInfo';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';

import Reveal from '../components/Reveal';
import BuatPesananCard from '../components/BuatPesananCard';
import WaReactionPromoToast from '../components/WaReactionPromoToast';
import { useSlides } from '../lib/useSlides';

const SLIDE_INTERVAL = 4500;

export default function LayananPage() {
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
    /* DESKTOP: konten halaman Buat Pesanan rata KIRI (menempel rail side menu),
       bukan di tengah layar — sisi kanan layar dipakai card vertikal panduan. */
    <div
      className="mx-auto max-w-6xl px-4 pb-32 pt-8 sm:px-6 lg:mx-0 lg:max-w-[1680px]"
      data-halaman-buat-pesanan="rata-kiri"
    >
      <Seo
        title={staticSeo('/layanan')?.title}
        fullTitle={staticSeo('/layanan')?.fullTitle}
        description={staticSeo('/layanan')?.description}
        jsonLd={faqJsonLd(staticSeo('/layanan')?.faq || [])}
      />
      <header className="mx-auto mb-6 max-w-2xl text-center lg:mx-0 lg:max-w-3xl lg:text-left">
        <h1 className="font-display text-[22px] font-extrabold leading-tight tracking-tight text-slate-900 sm:text-[26px] dark:text-white">
          {staticSeo('/layanan')?.h1}
        </h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-slate-500 dark:text-slate-400">
          Followers, likes, views, dan engagement untuk TikTok, Instagram, YouTube, hingga marketplace — harga per 1.000 tampil sebelum memesan.
        </p>
      </header>

      {/* Slider hanya ditampilkan pada tablet. */}
      <Reveal delay={40} className="hidden sm:block lg:hidden">
        <div
          className="relative mx-auto aspect-[16/9] w-full max-w-2xl overflow-hidden rounded-[22px] border border-slate-200 shadow-[0_18px_44px_-28px_rgba(15,23,42,0.5)] dark:border-slate-700/60 sm:aspect-[21/8] lg:![aspect-ratio:var(--slide-aspect)]"
          style={{ '--slide-aspect': ratios[SLIDES[activeIndex].url] || 3 } as CSSProperties}
          data-slider-layanan="true"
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
      </Reveal>

      {/* ================= BUAT PESANAN CARD ================= */}
      <Reveal delay={120} className="mt-8 lg:mt-0">
        <BuatPesananCard />
      </Reveal>

      <div className="lg:max-w-6xl">
        <SmmPanelInfo />
      </div>
      <WaReactionPromoToast />
    </div>
  );
}
