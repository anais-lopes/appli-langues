import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { initialiserTheme } from './theme';
import './styles.css';
import './features/lecons/lecons.css';
import './theme.css';

initialiserTheme();

// Met à jour l'appli en arrière-plan ; tes données (IndexedDB) ne sont jamais touchées.
registerSW({ immediate: true });

// Demande au navigateur de ne pas effacer la base en cas de manque de place.
void navigator.storage?.persist?.();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
