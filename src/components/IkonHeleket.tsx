/**
 * =============================================================
 *  IkonHeleket — logo resmi Heleket (public/images/payment/heleket.png)
 * -------------------------------------------------------------
 *  Dipakai sebagai ikon merek metode deposit kripto, pola yang sama
 *  dengan IkonPaypal/PaypalBadge: grid channel, badge konfirmasi, dan
 *  kartu invoice. File PNG 180x180 berlatar transparan, jadi aman
 *  ditaruh di chip putih pada mode terang maupun gelap.
 *
 *  Catatan alur: ikon ini hanya penanda merek di UI kita. Seluruh
 *  komunikasi API dengan Heleket terjadi server-ke-server (PHP ->
 *  api.heleket.hk); browser pengunjung tidak pernah memanggil API
 *  Heleket dan tidak pernah menyumbang IP ke allowlist merchant.
 * ============================================================= */

/** Path gambar logo (folder public ikut terbawa ke dist/). */
export const HELEKET_ICON_SRC = '/images/payment/heleket.png';

export default function IkonHeleket({ className = 'h-full w-full' }: { className?: string }) {
  return (
    <img
      src={HELEKET_ICON_SRC}
      alt=""
      aria-hidden="true"
      width={180}
      height={180}
      loading="lazy"
      className={`object-contain ${className}`}
      data-ikon-heleket-gambar="true"
    />
  );
}

/**
 * Chip kotak putih berisi logo — pengganti gradien amber sebelumnya.
 * Penanda `data-ikon-heleket` dipertahankan supaya test/otomasi yang
 * mencari ikon kripto tetap menemukan elemennya.
 */
export function HeleketBadge({ className = 'h-full w-full' }: { className?: string }) {
  return (
    <span
      className={`flex items-center justify-center overflow-hidden rounded-[10px] bg-white p-[16%] ring-1 ring-slate-200 dark:ring-slate-700 ${className}`}
      data-ikon-heleket="true"
    >
      <IkonHeleket />
    </span>
  );
}
