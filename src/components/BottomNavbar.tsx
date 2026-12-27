import UserAvatar from './UserAvatar';
import SnowDark from './SnowDark';
import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Settings, HelpCircle, Music, Pause } from 'lucide-react';
import FAQModal from './FAQModal';
import SettingsModal from './SettingsModal';
import SettingsMenu from './SettingsMenu';
import { useAuth } from '../context/AuthContext';
import { useMusic } from '../context/MusicContext';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { IS_CHILD_PANEL } from '../lib/apiBase';

export default function BottomNavbar({ placement = 'bottom', onDark = false }: { placement?: 'bottom' | 'header'; onDark?: boolean }) {
  const inHeader = placement === 'header';
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const pathname = location?.pathname || "/";
  const { playing, toggle, showTooltip } = useMusic();
  // Child panel: tombol musik bawaan TIDAK tampil; diaktifkan admin utama (Child Panel → Atur → Tombol musik).
  const { tenant } = useSiteSettings();
  const showMusic = !IS_CHILD_PANEL || !!tenant?.config?.showMusic;
  const [showFAQ, setShowFAQ] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  /**
   * DESKTOP (ikon di header): klik Pengaturan menjatuhkan menu bar kecil vertikal
   * (Bahasa + Tema) tepat di bawah ikon — bukan modal besar.
   * MOBILE (bottom navbar): tetap membuka SettingsModal seperti sebelumnya.
   */
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const profileActive = (pathname === '/profil' || pathname === '/pengaturan-akun');

  // Pindah halaman menutup menu pengaturan desktop (menu menempel pada header).
  useEffect(() => { setShowSettingsMenu(false); setShowSettings(false); setShowFAQ(false); }, [pathname]);

  const items = [
    {
      key: 'settings',
      icon: Settings,
      label: 'Pengaturan',
      open: () => {
        if (inHeader) { setShowSettingsMenu((v) => !v); return; }
        setShowSettings(true);
      },
      on: inHeader ? showSettingsMenu : showSettings,
    },
    {
      key: 'faq',
      icon: HelpCircle,
      label: 'FAQ',
      open: () => setShowFAQ(true),
      on: showFAQ,
    },
  ];

  return (
    <>
      <div data-navigation-controls={placement} className={inHeader ? 'hidden lg:block' : 'fixed bottom-5 left-1/2 z-30 -translate-x-1/2 lg:hidden'}>
        <SnowDark enabled={!inHeader} block depth={9} radius={999} className="w-auto">
        <div className={inHeader ? 'relative flex flex-row-reverse items-center gap-1' : 'relative flex items-center gap-1 rounded-full border border-slate-200 bg-white/95 p-1.5 shadow-[0_12px_30px_-8px_rgba(15,23,42,0.28)] backdrop-blur-xl dark:border-slate-700/60 dark:bg-black/95 dark:shadow-black/40'}>
          {items.map(({ key, icon: Icon, label, open, on }) => (
            <div
              key={key}
              className="relative"
              style={inHeader ? { order: key === 'settings' ? 0 : 3 } : undefined}
            >
            <button
              data-settings-toggle={key === 'settings' ? 'true' : undefined}
              aria-expanded={key === 'settings' && inHeader ? showSettingsMenu : undefined}
              aria-haspopup={key === 'settings' && inHeader ? 'menu' : undefined}
              onClick={open}
              aria-label={label}
              title={label}
              className={`group relative flex h-10 w-10 items-center justify-center rounded-full transition-all duration-250 active:scale-90 ${
                on
                ? 'bg-cyan-600 text-white shadow-md shadow-cyan-600/30'
                  : inHeader && onDark ? 'text-white/90 hover:bg-white/10 hover:text-white' : 'text-slate-500 hover:bg-slate-100 hover:text-cyan-700 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-cyan-400'
              }`}
            >
              <Icon
                className={`h-[18px] w-[18px] transition-transform duration-500 ${
                  key === 'settings'? 'group-hover:rotate-90' : ''
                }`}
                strokeWidth={2}
              />
            </button>
            {/* Menu bar vertikal kecil di bawah ikon pengaturan (khusus desktop). */}
            {key === 'settings' && inHeader && (
              <SettingsMenu open={showSettingsMenu} onClose={() => setShowSettingsMenu(false)} />
            )}
            </div>
          ))}

          {showMusic && (
          <div className="relative" style={inHeader ? { order: 2 } : undefined}>
            {showTooltip && !inHeader && (
              <div className="absolute bottom-full left-1/2 z-10 mb-3 w-max max-w-[220px] -translate-x-1/2 animate-fade-in rounded-xl bg-slate-900 px-3.5 py-2.5 text-center shadow-xl dark:bg-slate-100">
                <p className="text-[11.5px] font-bold leading-snug text-white dark:text-slate-900">
                  Gunakan Musik
                </p>
                <span className="absolute -bottom-1 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 bg-slate-900 dark:bg-slate-100" />
              </div>
            )}

            <button
              onClick={toggle}
              aria-label={playing? 'Hentikan musik' : 'Putar musik'}
              aria-pressed={playing}
              title={playing? 'Hentikan musik' : 'Putar musik'}
              className={`group relative flex h-10 w-10 items-center justify-center rounded-full transition-all duration-250 active:scale-90 ${
                playing
                ? 'bg-cyan-600 text-white shadow-md shadow-cyan-600/30'
                  : inHeader && onDark ? 'text-white/90 hover:bg-white/10 hover:text-white' : 'text-slate-500 hover:bg-slate-100 hover:text-cyan-700 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-cyan-400'
              }`}
            >
              {playing? (
                <Pause className="h-[18px] w-[18px] fill-current" strokeWidth={2} />
              ) : (
                <Music className="h-[18px] w-[18px] transition-transform duration-300 group-hover:scale-110" strokeWidth={2} />
              )}
              {playing && (
                <span className="pointer-events-none absolute inset-0 rounded-full text-cyan-400 pulse-ring" />
              )}
              {showTooltip &&!playing && (
                <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75 pulse-ring text-cyan-400" />
                  <span className="relative h-2.5 w-2.5 rounded-full border-2 border-white bg-cyan-500 dark:border-black" />
                </span>
              )}
            </button>
          </div>
          )}

          {user && (
            <>
              {!inHeader && <span className="mx-0.5 h-7 w-px bg-slate-200 dark:bg-slate-700" />}
              <button
                onClick={() => navigate('/profil')}
                style={inHeader ? { order: 1 } : undefined}
                aria-label="Profil"
                title="Profil"
                className="group relative flex h-10 w-10 items-center justify-center rounded-full font-display text-[12px] font-extrabold transition-transform duration-250 active:scale-90 focus-visible:outline-2 focus-visible:outline-cyan-500"
              >
                <UserAvatar user={user} fallbackClassName={`rounded-full ${user.plusActive
                  ? 'bg-gradient-to-br from-amber-400 via-amber-500 to-amber-600 text-slate-950 shadow-md shadow-amber-500/30 ring-2 ring-amber-300'
                    : profileActive
                    ? 'bg-gradient-to-br from-cyan-500 to-cyan-700 text-white shadow-md shadow-cyan-600/30'
                      : 'text-cyan-700 hover:bg-cyan-50 dark:text-cyan-400 dark:hover:bg-cyan-900/30'
                }`}>{user.plusActive || profileActive? (
                  user.initials
                ) : (
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-cyan-100 text-cyan-700 ring-1 ring-cyan-200 transition-transform duration-300 group-hover:scale-110 dark:bg-cyan-900/40 dark:text-cyan-400 dark:ring-cyan-800/50">
                    {user.initials}
                  </span>
                )}</UserAvatar>
              </button>
            </>
          )}
        </div>
        </SnowDark>
      </div>

      {typeof document !== 'undefined' && createPortal(<>
        <FAQModal isOpen={showFAQ} onClose={() => setShowFAQ(false)} />
        <SettingsModal isOpen={showSettings} onClose={() => setShowSettings(false)} />
      </>, document.body)}
    </>
  );
}
