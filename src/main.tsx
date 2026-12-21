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

// Registrar Service Worker do PWA para suporte offline e notificações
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

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary fallbackTitle="Ponto A&C — Recuperação do Sistema">
    <App />
  </ErrorBoundary>
);

