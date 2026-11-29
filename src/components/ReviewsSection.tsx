import { Star, BadgeCheck } from 'lucide-react';
import Reveal from './Reveal';

interface Review {
  id: string;
  initials: string;
  username: string;
  rating: number;
  date: string;
  text: string;
  size: 'large' | 'small';
}

const AVATAR_TONES = [
  'from-cyan-500 to-blue-600',
  'from-emerald-500 to-teal-600',
  'from-violet-500 to-fuchsia-600',
  'from-amber-500 to-orange-600',
];

const INITIAL_REVIEWS: Review[] = [
  {
    id: 'r1',
    initials: 'AR',
    username: 'andini_r',
    rating: 5,
    date: '22 Sept 2026',
    text: 'Followers TikTok saya naik persis sesuai jumlah yang dipesan. Prosesnya cepat, tidak sampai 2 jam sudah mulai masuk. Pelayanan admin juga ramah banget saat saya konfirmasi pembayaran.',
    size: 'large',
  },
  {
    id: 'r2',
    initials: 'DP',
    username: 'dimaspratama',
    rating: 5,
    date: '18 Sept 2026',
    text: 'Sudah coba beberapa seller SMM, Boosteryuk yang paling transparan. Harga jelas di awal, ada estimasi waktu, dan status pesanan bisa dipantau real-time. Nggak ada drama sama sekali.',
    size: 'large',
  },
  {
    id: 'r3',
    initials: 'SN',
    username: 'sinta.nabila',
    rating: 4,
    date: '12 Sept 2026',
    text: 'Order views YouTube 5 ribu, datangnya stabil dan natural. Sempat refill juga karena turun sedikit, tapi proses klaim garansinya gampang.',
    size: 'small',
  },
  {
    id: 'r4',
    initials: 'FA',
    username: 'fajaradit',
    rating: 5,
    date: '5 Sept 2026',
    text: 'Akun jualan saya di Shopee naik engagement-nya setelah pakai layanan ini. Sangat direkomendasikan untuk yang baru mulai jualan online.',
    size: 'small',
  },
];

function Stars({
  value,
  interactive = false,
  onSelect,
}: {
  value: number;
  interactive?: boolean;
  onSelect?: (n: number) => void;
}) {
  return (
    <div className="flex items-center gap-1" aria-label={`Rating ${value} dari 5 bintang`}>
      {Array.from({ length: 5 }).map((_, i) => {
        const n = i + 1;
        const star = (
          <Star
            className={`h-3 w-3 ${n <= value ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-600'}`}
          />
        );
        return interactive ? (
          <button
            key={n}
            type="button"
            aria-label={`Beri rating ${n} bintang`}
            onClick={() => onSelect?.(n)}
            className="transition-transform hover:scale-125 active:scale-95"
          >
            {star}
          </button>
        ) : (
          <span key={n}>{star}</span>
        );
      })}
    </div>
  );
}

function ReviewCard({ review, tone, delay = 0 }: { review: Review; tone: string; delay?: number }) {
  const large = review.size === 'large';
  return (
    <Reveal delay={delay}>
      <article
        className={`flex h-full flex-col rounded-[22px] border border-slate-200 bg-white shadow-[0_16px_40px_-24px_rgba(15,23,42,0.25)] transition-all duration-300 hover:-translate-y-1 hover:shadow-xl dark:border-slate-700/60 dark:bg-slate-800/80 ${large ? 'p-6 sm:p-7' : 'p-5'}`}
      >
        <div className="flex items-center gap-3">
          <span
            className={`flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${tone} font-display font-extrabold text-white ${large ? 'h-12 w-12 text-[15px]' : 'h-10 w-10 text-[13px]'}`}
          >
            {review.initials}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className={`truncate font-display font-extrabold tracking-tight text-slate-900 dark:text-white ${large ? 'text-[15px]' : 'text-[13.5px]'}`}>
                @{review.username}
              </p>
              <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-cyan-600 dark:text-cyan-400" strokeWidth={2.4} />
            </div>
            <p className="mt-0.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              {review.date}
            </p>
          </div>
        </div>

        <div className="mt-3">
          <Stars value={review.rating} />
        </div>

        <p className={`mt-2.5 leading-relaxed text-slate-600 dark:text-slate-400 ${large ? 'text-[14px]' : 'text-[13px]'}`}>
          &ldquo;{review.text}&rdquo;
        </p>
      </article>
    </Reveal>
  );
}

/**
 * Seksi ulasan di beranda (dashboard). Permintaan pemilik 29 Nov 2026: tombol
 * "Tulis ulasan" beserta modal penulisannya DIHAPUS — seksi ini kini murni
 * menampilkan ulasan pengguna saja.
 */
export default function ReviewsSection() {
  const reviews = INITIAL_REVIEWS;

  const top = reviews.filter((review, index) => review.size === 'large' && index < 2);
  const bottom = reviews.filter((review) => review.size === 'small');

  return (
    <section className="mt-6" aria-label="Ulasan pengguna">
      <Reveal>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-blue-600 dark:text-blue-400">
              Kenapa Boosteryuk
            </span>
            <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-[38px]">
              Apa kata mereka.
            </h2>
          </div>
          <p className="max-w-sm text-[14px] leading-relaxed text-slate-600 dark:text-slate-400">
            Ulasan dari pengguna yang sudah merasakan layanan booster kami.
          </p>
        </div>
      </Reveal>

      {/* First pair of wider user reviews */}
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {top.map((review, index) => (
          <ReviewCard
            key={review.id}
            review={review}
            tone={AVATAR_TONES[index % AVATAR_TONES.length]}
            delay={index * 80}
          />
        ))}
      </div>

      {/* Second pair and new user reviews */}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {bottom.map((review, index) => (
          <ReviewCard
            key={review.id}
            review={review}
            tone={AVATAR_TONES[(index + 2) % AVATAR_TONES.length]}
            delay={120 + index * 80}
          />
        ))}
      </div>

    </section>
  );
}