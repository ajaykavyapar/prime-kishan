import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App.js';
import './index.css';

import { isNativeMobileApp, setApiBaseUrl, setStoredToken } from './lib/api.js';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { errorMessage: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { errorMessage: error?.message || 'Unexpected application error' };
  }

  render() {
    if (this.state.errorMessage) {
      return (
        <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
            <h1 className="text-lg font-bold text-rose-400">Prime Kishan encountered an error</h1>
            <p className="text-xs text-slate-300 break-words">{this.state.errorMessage}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                Reload App
              </button>
              <button
                type="button"
                onClick={() => {
                  setStoredToken('');
                  setApiBaseUrl('');
                  window.location.reload();
                }}
                className="px-4 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold"
              >
                Reset Server URL &amp; Login
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const isElectron =
  typeof navigator !== 'undefined' && navigator.userAgent.toLowerCase().includes('electron');

if ('serviceWorker' in navigator && import.meta.env.PROD && !isElectron && !isNativeMobileApp()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>,
);
