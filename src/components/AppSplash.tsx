import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';

export default function AppSplash() {
  const [visible, setVisible] = useState(() => Capacitor.isNativePlatform());
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    if (!visible) return;
    const finish = (event: MessageEvent) => {
      if (event.origin === window.location.origin && event.source === frame.current?.contentWindow && event.data === 'logo-selesai') setVisible(false);
    };
    window.addEventListener('message', finish);
    const timeout = window.setTimeout(() => setVisible(false), 7000);
    return () => { window.removeEventListener('message', finish); window.clearTimeout(timeout); };
  }, [visible]);
  if (!visible) return null;
  return <div className="fixed inset-0 z-[100] bg-white" role="status" aria-label="Memuat Boosteryuk"><iframe ref={frame} title="Animasi logo Boosteryuk" src="/app-splash.html?splash" className="h-full w-full border-0" /></div>;
}
