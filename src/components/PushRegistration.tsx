import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { IS_CHILD_PANEL } from '../lib/apiBase';
import { refreshPushRegistration } from '../firebase';

export default function PushRegistration() {
  const { user } = useAuth();
  useEffect(() => {
    if (!user || IS_CHILD_PANEL) return;
    const refresh = () => { if (document.visibilityState === 'visible') void refreshPushRegistration(); };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [user?.id, user?.token]);
  return null;
}
