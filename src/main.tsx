import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';
import { injectSpeedInsights } from '@vercel/speed-insights';
import { registerSW } from 'virtual:pwa-register';

try {
  injectSpeedInsights();
} catch (err) {
  console.warn('[SpeedInsights] Ignorado na inicialização:', err);
}

// Em desenvolvimento, desregistrar service workers antigos que podem causar cache quebrado / tela branca.
// Em produção, registrar normalmente o Service Worker do PWA para offline e notificações.
if (import.meta.env.PROD) {
  try {
    registerSW({
      immediate: true,
      onNeedRefresh() {
        console.log('[PWA] Nova versão pronta');
      },
      onOfflineReady() {
        console.log('[PWA] Ponto A&C pronto para operação');
      },
    });
  } catch (err) {
    console.warn('[PWA] Falha ao registrar Service Worker:', err);
  }
} else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => {
      regs.forEach((reg) => reg.unregister().catch(() => {}));
    })
    .catch(() => {});
  if (typeof caches !== 'undefined') {
    caches
      .keys()
      .then((keys) => {
        keys.forEach((k) => caches.delete(k).catch(() => {}));
      })
      .catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary fallbackTitle="Ponto A&C — Recuperação do Sistema">
    <App />
  </ErrorBoundary>
);

