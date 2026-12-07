import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import AppSplash from './components/AppSplash';
import PushRegistration from './components/PushRegistration';
import { UpdateProvider } from './UpdateProvider';
import AppUpdateModal from './components/AppUpdateModal';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider } from './context/AuthContext';
import { SiteSettingsProvider } from './context/SiteSettingsContext';
import { BrandRewriter } from './lib/brandRewrite';
import { DepositProvider } from './context/DepositContext';
import { OrderHistoryProvider } from './context/OrderHistoryContext';
import { LanguageProvider } from './i18n'; // i18n ID/EN (penerjemah DOM)
import './index.css';
import './lib/tableDrag.css';
import { startAppUpdateWatcher } from './lib/appUpdate';
import { installTableDrag } from './lib/tableDrag';

// Muat ulang otomatis saat ada deploy baru (hindari cache lama).
startAppUpdateWatcher();

const rootElement = document.getElementById('root')!;
const root = createRoot(rootElement);

function Root() {
  useEffect(() => installTableDrag(document), []);
  return (
      <UpdateProvider>
      <LanguageProvider>
        <ThemeProvider>
          <SiteSettingsProvider>
            <BrandRewriter />
            <AuthProvider>
              <AppSplash />
              <PushRegistration />
              <OrderHistoryProvider>
                <DepositProvider>
                  <BrowserRouter>
                    <App />
                  </BrowserRouter>
                </DepositProvider>
              </OrderHistoryProvider>
            </AuthProvider>
          </SiteSettingsProvider>
        </ThemeProvider>
      </LanguageProvider>
      <AppUpdateModal />
      </UpdateProvider>
  );
}

root.render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
