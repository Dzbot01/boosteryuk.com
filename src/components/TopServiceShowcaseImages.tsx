/** Dua ilustrasi transparan (tanpa background/kotak) di bawah CTA order Top Service. */
export const TOP_SERVICE_SHOWCASE = [
  {
    src: '/images/top-service-influencer.png',
    alt: 'Ilustrasi kolaborasi influencer untuk membangun kepercayaan brand',
    description:
      'Kolaborasi bersama influencer membantu meningkatkan kepercayaan terhadap brand, memperkuat nilai suatu produk atau merk di mata audiens, serta membuatnya lebih mudah dilirik oleh calon pelanggan.',
  },
  {
    src: '/images/top-service-visibility.png',
    alt: 'Ilustrasi peluang dan jangkauan brand yang lebih luas',
    description: 'Dapatkan peluang lebih besar untuk dilirik.',
  },
] as const;

export default function TopServiceShowcaseImages() {
  return (
    <section aria-label="Keunggulan layanan Top Service" className="mt-10">
      <div className="mx-auto grid max-w-4xl grid-cols-1 items-start gap-8 md:grid-cols-2 md:gap-10">
        {TOP_SERVICE_SHOWCASE.map((item) => (
          <figure key={item.src} data-top-service-showcase="true" className="flex flex-col items-center text-center">
            <img
              src={item.src}
              alt={item.alt}
              loading="lazy"
              decoding="async"
              width={2000}
              height={2000}
              className="h-auto w-full max-w-md object-contain"
            />
            <figcaption className="mt-2 max-w-sm text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
              {item.description}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
