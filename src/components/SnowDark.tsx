import type { ReactNode } from 'react';
import { useTheme } from '../context/ThemeContext';
import SnowCap, { type SnowCapProps } from './SnowCap';

/** Efek salju SnowCap HANYA pada tema gelap; pada tema terang merender children apa adanya. */
export default function SnowDark({ enabled = true, children, ...props }: Omit<SnowCapProps, 'theme'> & { enabled?: boolean; children: ReactNode }) {
  const { isDark } = useTheme();
  if (!enabled || !isDark) return <>{children}</>;
  return <SnowCap theme="dark" {...props}>{children}</SnowCap>;
}
