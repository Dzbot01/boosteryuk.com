import './HomePage.hero-desktop.css';
import Seo from '../components/Seo';
import { SITE_URL } from '../seo/config';
import { useLocation, useNavigate, useOutletContext } from 'react-router-dom';
// FIX: hapus import ikon yang tidak dipakai (ShieldCheck, Rocket, Gauge) agar lolos typecheck.
import {
  Star,
  UserRound,
  Shield,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import Reveal from '../components/Reveal';
import AuthModal from '../components/AuthModal';
import AppDownloadBanner from '../components/AppDownloadBanner';
import GoogleMapsReviewColumns, { OPEN_LOGIN_EVENT, PENDING_ORDER_PATH_KEY } from '../components/GoogleMapsReviewColumns';
import TopServiceShowcaseImages from '../components/TopServiceShowcaseImages';

import {
  SECONDARY_SOCIAL_BRANDS,
  SOCIAL_BRANDS,
  socialIconUrl,
} from '../constants';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { useAuth } from '../context/AuthContext';
import ReviewsSection from '../components/ReviewsSection';
import BrandAmbassadorBanner from '../components/BrandAmbassadorBanner';
import { DEFAULT_BA_DASHBOARD_BANNER } from '../services/brandAmbassadorApi';



const HOME_JSONLD = [
  { '@context': 'https://schema.org', '@type': 'Organization', name: 'Boosteryuk', url: SITE_URL, logo: SITE_URL + '/favicon.png' },
  {
    '@context': 'https://schema.org', '@type': 'WebSite', name: 'Boosteryuk', url: SITE_URL,
    potentialAction: { '@type': 'SearchAction', target: SITE_URL + '/cek-status?q={search_term_string}', 'query-input': 'required name=search_term_string' },
  },
];

export default function HomePage() {
  const banner = useOutletContext<{ showAppDownloadBanner: boolean; closeAppDownloadBanner: () => void } | null>();
  // Logo mengikuti pengaturan (child panel / admin), bukan logo Boosteryuk bawaan.
  const logoUrl = useSiteSettings().settings.logoUrl;
  const { heroImageSrc, dashboardVideo } = useSiteSettings();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [authOpen, setAuthOpen] = useState(false);
  const location = useLocation();

  // Navigasi masuk dari halaman lain (mis. teks "login" di navbar Generate 3D Model)
  // membawa state openLogin atau flag sessionStorage -> langsung buka modal login.
  useEffect(() => {
    const viaState = Boolean((location.state as { openLogin?: boolean } | null)?.openLogin);
    let viaFlag = false;
    try {
      viaFlag = sessionStorage.getItem('by-open-login-on-home') === '1';
      sessionStorage.removeItem('by-open-login-on-home');
    } catch { /* mode privat */ }
    if (viaState || viaFlag) {
      setAuthMode('login');
      setAuthOpen(true);
      if (viaState) window.history.replaceState({}, '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tombol keranjang Google Maps Review (tamu) meminta modal login dibuka.
  useEffect(() => {
    const openLogin = () => setAuthOpen(true);
    window.addEventListener(OPEN_LOGIN_EVENT, openLogin);
    return () => window.removeEventListener(OPEN_LOGIN_EVENT, openLogin);
  }, []);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  const marquee = [...SOCIAL_BRANDS,...SOCIAL_BRANDS];
  const reverseMarquee = [...SECONDARY_SOCIAL_BRANDS,...SECONDARY_SOCIAL_BRANDS];

  return (
    <>
      <Seo bareOnHome jsonLd={HOME_JSONLD} />
      {/* ================= HERO LAYER ================= */}
      <section className="relative isolate -mt-[68px] overflow-hidden">
        {/* Hero background — tema abu-abu + art peta dunia. Gambar DITANAM sebagai data-URI
            di CSS (.hero-map) sehingga TIDAK MUNGKIN 404 walau aset tak ikut ter-upload.
            Base grey sebagai jaring pengaman; overlay hanya menggelapkan sisi kiri (teks). */}
        <div className="absolute inset-0 -z-10 overflow-hidden">
          {/* base abu-abu gelap (charcoal) */}
          <div className="absolute inset-0 bg-gradient-to-br from-[#1b1c20] via-[#141519] to-[#0e0f12]" />
          {/* peta dunia (data-URI di CSS .hero-map) */}
          {/* Gambar bisa diganti admin (Tema). Hanya background-image yang ditimpa; opacity/filter tetap dari .hero-map */}
          <div className="hero-map absolute inset-0" style={heroImageSrc ? { backgroundImage: `url("${heroImageSrc}")` } : undefined} />
          {/* overlay menggelapkan sisi kiri agar teks kontras */}
          <div className="absolute inset-0 bg-gradient-to-r from-[#0e0f12]/85 via-[#0e0f12]/40 to-transparent" />
          <div className="absolute inset-0 bg-[radial-gradient(55%_45%_at_50%_-8%,rgba(255,255,255,0.05),transparent_70%)]" />
          {/* lebur ke body */}
          <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-b from-transparent to-[#eef1f5] dark:to-[#0a0a0b]" />
        </div>

        {banner?.showAppDownloadBanner && (
          <div className="pt-[68px]">
            <AppDownloadBanner onClose={banner.closeAppDownloadBanner} />
          </div>
        )}
        <div className={`home-hero-container mx-auto max-w-6xl px-4 pb-16 pt-24 sm:px-6 lg:pb-24 lg:pt-32 ${banner?.showAppDownloadBanner ? '!pt-6' : ''}`}>
          <div className="home-hero-stage grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
          <Reveal className="home-hero-copy">
            <h1 className="home-hero-tagline mt-5 max-w-md font-display text-[19px] font-bold leading-snug tracking-tight text-white/90 sm:text-[22px]">
              Turbo Speed,
              <br />
              <span className="text-cyan-300">Fort Knox Security.</span>
            </h1>

            <p className="home-hero-description mt-4 max-w-md text-[14.5px] leading-relaxed text-neutral-300/85">
              Platform booster media sosial terpercaya — followers, likes, views, dan engagement
              untuk semua platform favorit Anda.
            </p>

            {/* Trust & stats — baris rating di atas, dua metrik angka sejajar di bawah.
                Tata letak konsisten & tidak meng-wrap/terpotong di mobile maupun desktop. */}
            <div className="home-hero-trust mt-7 max-w-md">
              {/* rating */}
              <div className="home-hero-rating flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className="flex -space-x-2">
                  {SOCIAL_BRANDS.slice(0, 5).map((b) => (
                    <span
                      key={b.slug}
                      title={b.name}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/95 shadow-sm ring-2 ring-white/10"
                    >
                      <img
                        src={socialIconUrl(b.slug, b.color)}
                        alt={b.name}
                        className="h-4 w-4 object-contain"
                        loading="lazy"
                      />
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-0.5 text-amber-400">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star key={i} className="h-3.5 w-3.5 fill-current" />
                    ))}
                  </div>
                  <p className="text-[11.5px] font-semibold text-neutral-300/80">
                    4,9 · dipercaya seller SMM
                  </p>
                </div>
              </div>

              {/* metrik: dua kolom sejajar + pemisah */}
              <div className="home-hero-stats mt-5 flex items-center gap-7">
                <div>
                  <p className="font-display text-[26px] font-extrabold leading-none text-white">698+</p>
                  <p className="mt-1.5 text-[11.5px] font-semibold text-neutral-400">Layanan Tersedia</p>
                </div>
                <span className="h-9 w-px bg-white/15" />
                <div>
                  <p className="font-display text-[26px] font-extrabold leading-none text-white">24/7</p>
                  <p className="mt-1.5 text-[11.5px] font-semibold text-neutral-400">Suport Center</p>
                </div>
              </div>
            </div>
            
            <div className="home-hero-actions contents">
            {/* CTA — cek status (tombol bubble animasi, tanpa ikon kaca pembesar) */}
            <div className="home-hero-primary mt-7">
              <button onClick={() => navigate('/cek-status')} className="by-bubble-button" aria-label="Cek Status Pesanan">
                <span className="by-bubble-layer by-bubble-1" />
                <span className="by-bubble-layer by-bubble-2" />
                <span className="by-bubble-layer by-bubble-3" />
                <span className="by-bubble-layer by-bubble-4" />
                <span className="by-bubble-layer by-bubble-5" />
                <span className="by-bubble-layer by-bubble-6" />
                <span className="by-bubble-layer by-bubble-7" />
                <span className="by-bubble-label">Cek Status Pesanan</span>
              </button>
            </div>

            {/* Auth buttons — compact, shown until a user signs in */}
            {/* FIX: tambah `flex` — tanpa ini flex-wrap/items-center/gap tidak berlaku,
                tombol Masuk & Daftar jadi menumpuk ke bawah. */}
            {!user && (
              <div className="home-hero-auth mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthOpen(true);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-cyan-600 px-4 text-[12px] font-bold text-white shadow-md shadow-cyan-600/20 transition-all hover:bg-cyan-700 active:scale-95"
                >
                  <UserRound className="h-3.5 w-3.5" strokeWidth={2.4} />
                  Masuk
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setAuthOpen(true);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 text-[12px] font-bold text-slate-700 transition-all hover:border-cyan-300 hover:bg-cyan-50 hover:text-cyan-700 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-cyan-950/60"
                >
                  <Shield className="h-3.5 w-3.5" strokeWidth={2.4} />
                  Daftar
                </button>
              </div>
            )}
            </div>
          </Reveal>

          <Reveal delay={140} className="home-hero-mascot">
            {/* Visual kanan — logo beranimasi dengan beberapa lingkaran di belakangnya
                (tanpa card/orb), mengikuti versi awal. Warna ring netral agar pas di tema abu-abu. */}
            <div className="relative mx-auto flex aspect-square w-full max-w-[20rem] items-center justify-center sm:max-w-sm lg:max-w-md">
              <div className="absolute h-3/4 w-3/4 rounded-full bg-white/[0.06] blur-3xl" />
              <span className="absolute h-[88%] w-[88%] rounded-full border border-white/12" />
              <span className="absolute h-[64%] w-[64%] rounded-full border border-white/10" />
              <span className="absolute h-[42%] w-[42%] rounded-full border border-white/[0.07]" />
              <img
                src={logoUrl}
                alt="Boosteryuk"
                className="relative h-2/5 w-2/5 max-h-[200px] min-h-[120px] animate-float-slow object-contain drop-shadow-[0_18px_34px_rgba(0,0,0,0.5)]"
              />
            </div>
          </Reveal>
          </div>
        </div>
      </section>

      <div className="mx-auto mt-1 w-full max-w-6xl px-3 sm:mt-2 sm:px-6 empty:hidden">
        <BrandAmbassadorBanner
          slot="dashboard_after_hero"
          defaultBanner={DEFAULT_BA_DASHBOARD_BANNER}
          frameless
        />
      </div>

      <section aria-labelledby="top-service-title" className="mx-auto mt-4 w-full max-w-6xl px-4 sm:mt-5 sm:px-6">
        <h2 id="top-service-title" className="text-center font-display text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white">Top Service</h2>
        <div aria-hidden className="mx-auto mt-4 h-px w-full max-w-xl bg-slate-200/90 dark:bg-slate-700/70" />
        <p className="mx-auto mt-3 w-full max-w-xl text-left text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
          Layanan review Google Maps membantu meningkatkan kepercayaan pelanggan terhadap outlet atau lokasi bisnis Anda. Ulasan yang masuk membuat profil bisnis terlihat aktif, ramai, dan terpercaya di mata calon pelanggan. Seluruh review dikerjakan secara organik, sehingga reputasi bisnis tumbuh alami dan menonjol di hasil pencarian Maps.
        </p>
        <img src="/images/top-service-google-maps.png" alt="Top Service Google Maps — ilustrasi tampilan lokasi dan ulasan bisnis" className="mx-auto mt-4 h-auto w-full max-w-xl rounded-2xl object-contain" loading="lazy" width={1377} height={1223} />
        <GoogleMapsReviewColumns />
        <TopServiceShowcaseImages />
        <div aria-hidden className="mt-10 h-px w-full bg-slate-200/90 dark:bg-slate-700/70" />
      </section>

      {/* ================= VIDEO PLAYER (antara hero & body) =================
          Web utama: video Boosteryuk (Supabase Storage). Child panel: video milik panel bila ada.
          Tidak dapat diunduh: controlsList=nodownload + klik-kanan dinonaktifkan. */}
      {dashboardVideo && (
        <section className="home-dashboard-video mx-auto mt-12 max-w-xl px-4 sm:px-6 lg:max-w-6xl">
          <div className="overflow-hidden rounded-[20px] border border-slate-200 bg-black shadow-[0_26px_60px_-30px_rgba(15,23,42,0.6)] dark:border-slate-700/60">
            <video
              key={dashboardVideo.src}
              src={dashboardVideo.src}
              poster={dashboardVideo.poster || undefined}
              className="aspect-video w-full"
              controls
              autoPlay
              muted
              loop
              playsInline
              preload="metadata"
              controlsList="nodownload noplaybackrate noremoteplayback"
              disablePictureInPicture
              onContextMenu={(e) => e.preventDefault()}
            />
          </div>
        </section>
      )}

        {/* ================= BODY LAYER ================= */}
      <main className="mx-auto max-w-6xl px-4 pb-32 sm:px-6">
        <BrandAmbassadorBanner slot="dashboard_before_reviews" className="mt-8" />
        {/* ================= WHY ================= */}
        <ReviewsSection />

        {/* social marquees */}
        <Reveal>
          <section className="mt-14">
            <p className="text-center text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">
              Platform booster yang didukung
            </p>
            <div className="relative mt-5 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]">
              <div className="animate-marquee flex w-max items-center gap-12 px-6">
                {marquee.map((brand, i) => (
                  <img
                    key={`${brand.slug}-${i}`}
                    src={socialIconUrl(brand.slug, brand.color)}
                    alt={brand.name}
                    title={brand.name}
                    className="h-9 w-9 shrink-0 object-contain opacity-60 transition-all duration-200 hover:scale-110 hover:opacity-100"
                    loading="lazy"
                  />
                ))}
              </div>
            </div>

            {/* Reverse marquee */}
            <div className="relative mt-7 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]">
              <div className="animate-marquee-reverse flex w-max items-center gap-14 px-7">
                {reverseMarquee.map((brand, i) => (
                  <img
                    key={`${brand.name}-${i}`}
                    src={brand.url}
                    alt={brand.name}
                    title={brand.name}
                    className="h-10 w-10 shrink-0 object-contain opacity-65 transition-all duration-200 hover:scale-110 hover:opacity-100"
                    loading="lazy"
                  />
                ))}
              </div>
            </div>
          </section>
        </Reveal>
      </main>


      <AuthModal
        open={authOpen}
        onClose={() => {
          setAuthOpen(false);
          try { sessionStorage.removeItem(PENDING_ORDER_PATH_KEY); } catch { /* abaikan */ }
        }}
        initialMode={authMode}
      />
    </>
  );
}