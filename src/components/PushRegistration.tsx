import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { IS_CHILD_PANEL } from '../lib/apiBase';
import { refreshOtpNotifications, refreshPushRegistration } from '../firebase';

export default function PushRegistration() {
  const { user } = useAuth();
  useEffect(() => {
    if (!user) return;
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      if (!IS_CHILD_PANEL) void refreshPushRegistration();
      void refreshOtpNotifications();
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [user?.id, user?.token]);
  return null;
}
