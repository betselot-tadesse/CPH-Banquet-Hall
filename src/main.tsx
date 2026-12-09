import React, { Component, ErrorInfo, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Prevent harmless Vite HMR WebSocket connection messages in sandboxed iframe from bubbling
window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  const msg = reason?.message || String(reason || '');
  const stack = reason?.stack || '';
  if (
    msg.includes('WebSocket') ||
    stack.includes('@vite/client') ||
    stack.includes('createWebSocketModuleRunnerTransport')
  ) {
    event.preventDefault();
  }
});

window.addEventListener('error', (event) => {
  const msg = event.message || '';
  const file = event.filename || '';
  const stack = event.error?.stack || '';
  if (
    msg.includes('WebSocket') ||
    file.includes('@vite/client') ||
    stack.includes('createWebSocketModuleRunnerTransport')
  ) {
    event.preventDefault();
  }
});

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

function resetSessionStorageSafely() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && (key.startsWith('crystalplazabanquets_') || key.startsWith('aurabanquets_'))) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((key) => window.localStorage.removeItem(key));
    }
  } catch (e) {
    console.warn('Unable to clear localStorage:', e);
  }
  window.location.reload();
}

class GlobalErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Unhandled app error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#CFE5DC] flex items-center justify-center p-6 text-center font-['Plus_Jakarta_Sans']">
          <div className="bg-white p-8 rounded-3xl shadow-xl max-w-md w-full border border-[#C2D8CE] space-y-4">
            <div className="w-12 h-12 bg-amber-100 text-amber-800 rounded-2xl flex items-center justify-center mx-auto text-xl font-black">
              !
            </div>
            <h2 className="text-lg font-extrabold text-[#192A24]">Display Recovery Needed</h2>
            <p className="text-xs text-[#5A6F66] leading-relaxed">
              A temporary display error occurred. Reload the page, or reset your local session cache if the issue persists.
            </p>
            {this.state.error?.message && (
              <div className="text-[11px] font-mono bg-[#F4F8F6] text-[#3D5A4E] border border-[#D5E5DE] rounded-xl px-3 py-2 break-words">
                {this.state.error.message}
              </div>
            )}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, error: null });
                  window.location.reload();
                }}
                className="w-full py-2.5 rounded-xl bg-[#236B50] hover:bg-[#1C5740] text-white font-bold text-xs transition-colors cursor-pointer"
              >
                Reload Application
              </button>
              <button
                type="button"
                onClick={resetSessionStorageSafely}
                className="w-full py-2.5 rounded-xl bg-[#F4F8F6] hover:bg-[#E7F0EC] text-[#192A24] border border-[#C2D8CE] font-bold text-xs transition-colors cursor-pointer"
              >
                Reset Local Session &amp; Reload
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  try {
    createRoot(rootEl).render(
      <GlobalErrorBoundary>
        <App />
      </GlobalErrorBoundary>
    );
    (window as unknown as { __CPH_APP_MOUNTED__?: boolean }).__CPH_APP_MOUNTED__ = true;
  } catch (err) {
    console.error('Failed to mount React application:', err);
    const showFallback = (window as unknown as { __CPH_SHOW_FALLBACK__?: (t: string, d: string) => void }).__CPH_SHOW_FALLBACK__;
    if (showFallback) {
      showFallback('Startup Error', err instanceof Error ? err.message : 'Failed to initialize Crystal Plaza Banquets.');
    }
  }
}
