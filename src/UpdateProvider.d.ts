import type { ReactNode } from 'react';
export interface AppUpdateState {
  updateAvailable: boolean;
  forced: boolean;
  versionName: string;
  versionCode: number;
  notes: string;
  apkUrl: string;
  installedVersionName: string;
  installedVersionCode: number;
  checking: boolean;
  downloading: boolean;
  progress: number;
  error: string | null;
  openUpdate: () => Promise<void>;
  openUpdateInBrowser: () => Promise<void>;
  dismiss: () => void;
  recheck: () => Promise<void>;
}
export function UpdateProvider(props: { children: ReactNode }): ReactNode;
export function useAppUpdate(): AppUpdateState;
