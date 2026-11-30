/**
 * =============================================================
 *  IkonPaypal — monogram resmi PayPal (simple-icons, CC0)
 * -------------------------------------------------------------
 *  Dipakai sebagai ikon channel PayPal pada halaman Deposit dan
 *  pada kartu invoice PayPal, supaya metode PayPal punya ikon
 *  merek sendiri (bukan fallback 4 huruf dari kode channel).
 *  Path di bawah adalah bentuk "PP" dari logo PayPal.
 * ============================================================= */

const PAYPAL_PATH =
  'M15.607 4.653H8.941L6.645 19.251H1.82L4.862 0h7.995c3.754 0 6.375 2.294 6.473 5.513-.648-.478-2.105-.86-3.722-.86m6.57 5.546c0 3.41-3.01 6.853-6.958 6.853h-2.493L11.595 24H6.74l1.845-11.538h3.592c4.208 0 7.346-3.634 7.153-6.949a5.24 5.24 0 0 1 2.848 4.686M9.653 5.546h6.408c.907 0 1.942.222 2.363.541-.195 2.741-2.655 5.483-6.441 5.483H8.714Z';

/** Warna merek PayPal (dipakai untuk latar badge ikon). */
export const PAYPAL_BRAND = { navy: '#003087', blue: '#009cde' };

export default function IkonPaypal({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true" focusable="false">
      <path d={PAYPAL_PATH} />
    </svg>
  );
}

/** Badge kotak bergaya merek: dipakai pada grid channel (ikon + nama saja). */
export function PaypalBadge({ className = 'h-full w-full' }: { className?: string }) {
  return (
    <span
      className={`flex items-center justify-center rounded-[10px] ${className}`}
      style={{ background: `linear-gradient(135deg, ${PAYPAL_BRAND.navy} 0%, ${PAYPAL_BRAND.blue} 130%)` }}
      data-ikon-paypal="true"
    >
      <IkonPaypal className="h-[62%] w-[62%] text-white" />
    </span>
  );
}
