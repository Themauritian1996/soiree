import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/figtree';
import '@fontsource-variable/bricolage-grotesque';
import './styles.css';
import './styles/library.css';
import './styles/home.css';
import './styles/settings.css';
import App from './App';
import { StoreProvider } from './lib/store';
import { NavProvider } from './lib/nav';
import { ToastProvider } from './components/ui';
import { UiProvider, useUi } from './lib/i18n';
import { initKeyboard } from './lib/keyboard';
import ErrorBoundary from './components/ErrorBoundary';

initKeyboard();

// Changer de langue re-rend toute l'app (les feuilles ouvertes restent dans la pile)
function Root() {
  const { lang } = useUi();
  return <App key={lang} />;
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <UiProvider>
      <ToastProvider>
        <StoreProvider>
          <NavProvider>
            <ErrorBoundary><Root /></ErrorBoundary>
          </NavProvider>
        </StoreProvider>
      </ToastProvider>
    </UiProvider>
  </React.StrictMode>,
);
