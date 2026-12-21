import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { ErrorBoundary } from './components/ErrorBoundary';
import { registerSW } from 'virtual:pwa-register';

// Register Service Worker for PWA installability on Android & desktop
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, _registration) {
        // Service worker successfully registered
      },
      onRegisterError(_err) {
        // Fallback to static /sw.js
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      },
    });
  } catch {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}

// Suppress benign WebSocket errors in iframe sandbox where HMR is disabled
window.addEventListener('unhandledrejection', (event) => {
  try {
    const msg = event?.reason?.message || String(event?.reason || '');
    if (msg.includes('WebSocket') || msg.includes('ws://') || msg.includes('wss://')) {
      event.preventDefault();
    }
  } catch {}
});

// Fail-safe root mounting
const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <ErrorBoundary fallbackMessage="Error al cargar COTTA Neumáticos">
        <App />
      </ErrorBoundary>
    </StrictMode>
  );
} else {
  console.error('Fatal: #root element not found');
}
