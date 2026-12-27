import { useEffect, useRef } from 'react';
import PaperConfetti, { type PaperConfettiHandle } from './PaperConfetti';

/** Animasi kertas konfeti saat upgrade ke PLUS / EXTRA berhasil (auto-hide setelah selesai). */
export default function UpgradeCelebration({ onDone }: { onDone?: () => void }) {
  const ref = useRef<PaperConfettiHandle>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const t1 = window.setTimeout(() => {
      ref.current?.cannons();
      ref.current?.rain(2.2);
    }, 80);
    const t2 = window.setTimeout(() => onDoneRef.current?.(), 5200);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 z-[100] overflow-hidden" aria-hidden="true" data-confetti-ignore>
      <PaperConfetti ref={ref} intro={false} fireOnClick={false} count={220} />
    </div>
  );
}
