import { useEffect, useState } from 'react';
import EmptyStateModel from './EmptyStateModel';

/**
 * =============================================================
 *  GabutModelStage — karakter 3D "gabut" di halaman Layanan/SMM
 * -------------------------------------------------------------
 *  Model GLB lokal /models/gabut.glb (karakter beranimasi Mixamo,
 *  terkompresi meshopt + tekstur WebP 2048) ditampilkan KHUSUS desktop
 *  (>= 1024px): di SEBELAH slider gambar halaman Layanan, tanpa card
 *  pembungkus — panggung transparan menyatu dengan latar halaman.
 *
 *  • Di bawah 1024px wadah tetap ada di DOM (marker untuk test) tetapi
 *    `hidden` dan panggung 3D TIDAK dimount, jadi HP tidak mengunduh GLB
 *    maupun membuat konteks WebGL.
 *  • matchMedia dipantau live: memperlebar/mempersempit jendela mounts /
 *    unmounts panggung tanpa reload halaman.
 *  • Ukuran karakter disesuaikan otomatis oleh computeStageFit
 *    (fitBy 'height'): tinggi karakter mengikuti tinggi panggung yang
 *    disamakan dengan tinggi slider di sebelahnya.
 * =============================================================
 */
export const GABUT_MODEL_URL = '/models/gabut.glb';

export default function GabutModelStage() {
  const [desktop, setDesktop] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setDesktop(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  return (
    /* Slot desktop di sebelah slider: lebar tetap, tinggi mengikuti isi
       panggung (250px) sehingga sejajar optik dengan slider 21:7. */
    <div
      data-model-gabut="desktop"
      aria-hidden="true"
      className="hidden w-[240px] shrink-0 self-center lg:block xl:w-[300px]"
    >
      {desktop ? (
        <EmptyStateModel
          modelUrl={GABUT_MODEL_URL}
          height={250}
          zoom={1.1}
          fitBy="height"
          fitMargin={1.15}
          motion
          dense
          stageClassName="max-w-none w-full"
        />
      ) : null}
    </div>
  );
}
