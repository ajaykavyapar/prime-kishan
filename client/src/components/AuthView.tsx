import React, { useEffect, useState } from 'react';
import { INDIAN_STATES } from '@shared/indian-states.js';
import type { Business, User } from '@shared/types.js';
import {
  Cloud,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Laptop,
  Printer,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  apiClient,
  getApiBaseUrl,
  isNativeMobileApp,
  setApiBaseUrl,
  setStoredToken,
} from '../lib/api.js';

interface AuthViewProps {
  externalError?: string;
  onSuccess: (payload: { user: User; businesses: Business[] }) => void;
}

export const AuthView: React.FC<AuthViewProps> = ({ externalError = '', onSuccess }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [stateCode, setStateCode] = useState('22');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState(externalError);
  const [googleEnabled, setGoogleEnabled] = useState<boolean | null>(null);
  const [showServerConfig, setShowServerConfig] = useState(
    () => isNativeMobileApp() && !getApiBaseUrl(),
  );
  const [serverUrlInput, setServerUrlInput] = useState(() => getApiBaseUrl());
  const [serverTestMsg, setServerTestMsg] = useState('');

  useEffect(() => {
    if (externalError) setError(externalError);
  }, [externalError]);

  useEffect(() => {
    if (isNativeMobileApp() && !getApiBaseUrl()) return;
    apiClient
      .authProviders()
      .then((res) => setGoogleEnabled(Boolean(res?.googleEnabled)))
      .catch(() => setGoogleEnabled(null));
  }, [serverUrlInput]);

  function syncServerUrlInput() {
    if (serverUrlInput.trim()) {
      setApiBaseUrl(serverUrlInput);
      setServerUrlInput(getApiBaseUrl());
    }
  }

  async function handleGoogleContinue() {
    setError('');
    syncServerUrlInput();
    if (isNativeMobileApp() && !getApiBaseUrl()) {
      setShowServerConfig(true);
      setError('Server URL is not configured yet. Set Cloud / LAN Server URL below first.');
      return;
    }
    setGoogleLoading(true);
    try {
      const native = isNativeMobileApp();
      const { authUrl } = await apiClient.googleAuthUrl(
        native ? 'android' : 'web',
        native ? undefined : window.location.origin,
      );
      if (!authUrl) {
        throw new Error('Could not initialize Google Sign-In URL.');
      }
      if (native) {
        const { Browser } = await import('@capacitor/browser');
        await Browser.open({ url: authUrl });
        setGoogleLoading(false);
      } else {
        window.location.assign(authUrl);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed';
      setError(msg);
      if (/server url/i.test(msg)) setShowServerConfig(true);
      setGoogleLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    syncServerUrlInput();
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await apiClient.login({ email, password })
          : await apiClient.register({ name, email, password, businessName, stateCode });
      if (!res?.token || !res?.user || !Array.isArray(res.businesses)) {
        throw new Error('Unexpected response from server. Verify your Server URL.');
      }
      setStoredToken(res.token);
      onSuccess({ user: res.user, businesses: res.businesses });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed';
      setError(msg);
      if (/server url/i.test(msg)) setShowServerConfig(true);
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoLaunch() {
    setError('');
    syncServerUrlInput();
    setLoading(true);
    try {
      const res = await apiClient.loginDemo();
      if (!res?.token || !res?.user || !Array.isArray(res.businesses)) {
        throw new Error('Unexpected response from server. Verify your Server URL.');
      }
      setStoredToken(res.token);
      onSuccess({ user: res.user, businesses: res.businesses });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not launch demo workspace';
      setError(msg);
      if (/server url/i.test(msg)) setShowServerConfig(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col lg:flex-row">
      {/* Left Hero Panel (shown below auth card on mobile for instant clean access) */}
      <div className="order-2 lg:order-1 lg:w-1/2 p-6 sm:p-8 lg:p-14 flex flex-col justify-between bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 border-t lg:border-t-0 lg:border-r border-slate-800">
        <div>
          <div className="flex items-center gap-3 mb-8">
            <img src="/icon.svg" alt="Ajay Ka Vyapar Logo" className="w-11 h-11 rounded-xl shadow-lg" />
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Ajay Ka Vyapar</h1>
              <p className="text-xs text-blue-300 font-medium uppercase tracking-wider">
                VyaparCloud • GST Billing &amp; Invoicing
              </p>
            </div>
          </div>

          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold leading-tight mb-4">
            Simple Cloud GST Billing across Windows PC &amp; Mobile.
          </h2>
          <p className="text-slate-300 text-sm sm:text-base max-w-xl mb-8">
            Sign in with your Gmail or email account to manage GST Invoices, Purchase Bill PDFs,
            Inventory Stock, Parties Ledger, UPI QR codes, and Thermal / A4 printing from anywhere.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
            <FeatureBadge
              icon={<FileText className="w-5 h-5 text-blue-400" />}
              title="Complete GST Suite"
              desc="Tax Invoices, Estimates → Invoice, Credit & Debit Notes, HSN summary"
            />
            <FeatureBadge
              icon={<Printer className="w-5 h-5 text-rose-400" />}
              title="A4 & Thermal Print"
              desc="Classic & Modern A4 templates plus 80mm & 58mm POS receipts"
            />
            <FeatureBadge
              icon={<Cloud className="w-5 h-5 text-emerald-400" />}
              title="Multi-Device Cloud Sync"
              desc="Your business data stays securely synced in your private workspace"
            />
            <FeatureBadge
              icon={<Laptop className="w-5 h-5 text-amber-400" />}
              title="PC & Android Mobile"
              desc="Install on Windows Desktop and Android with real-time PostgreSQL sync"
            />
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-slate-800/80 flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Built-in Indian GSTIN Checksum Validation &amp; 38 State/UT Tax Rules</span>
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="order-1 lg:order-2 lg:w-1/2 p-4 sm:p-8 lg:p-12 flex items-center justify-center bg-slate-50 text-slate-900">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-5 sm:p-7">
          <div className="flex items-center gap-3 mb-5">
            <img src="/icon.svg" alt="Ajay Ka Vyapar" className="w-9 h-9 rounded-xl shadow-xs" />
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 leading-tight">
                {mode === 'login' ? 'Sign in to Ajay Ka Vyapar' : 'Create Your Vyapar Account'}
              </h2>
              <p className="text-xs text-slate-500">
                Use your Gmail / Google account or email to access your business
              </p>
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-medium">
              {error}
            </div>
          )}

          {/* Primary Google / Gmail Login */}
          <button
            type="button"
            onClick={handleGoogleContinue}
            disabled={loading || googleLoading}
            className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-sm shadow-xs transition cursor-pointer disabled:opacity-60"
          >
            <GoogleLogo />
            <span>{googleLoading ? 'Opening Google...' : 'Continue with Google (Gmail)'}</span>
          </button>
          {googleEnabled === false && (
            <p className="mt-1.5 text-[11px] text-amber-700 text-center">
              Google OAuth needs Google provider enabled in Supabase Auth. You can also sign in with email below.
            </p>
          )}

          <div className="relative flex py-3 items-center my-1">
            <div className="flex-grow border-t border-slate-200" />
            <span className="flex-shrink mx-3 text-[11px] uppercase tracking-wider text-slate-400 font-medium">
              or continue with email
            </span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          <div className="flex rounded-lg bg-slate-100 p-1 mb-4">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 py-1.5 text-xs sm:text-sm font-semibold rounded-md transition cursor-pointer ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`flex-1 py-1.5 text-xs sm:text-sm font-semibold rounded-md transition cursor-pointer ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Create Business Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Your Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Ajay Gupta"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Business / Shop Name
                    </label>
                    <input
                      type="text"
                      required
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="e.g. Ajay Traders"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Business State
                    </label>
                    <select
                      value={stateCode}
                      onChange={(e) => setStateCode(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                    >
                      {INDIAN_STATES.map((st) => (
                        <option key={st.code} value={st.code}>
                          {st.code} - {st.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Gmail / Email Address
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="yourname@gmail.com"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3.5 py-2.5 pr-10 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold text-sm shadow-sm transition cursor-pointer disabled:opacity-60"
            >
              {loading
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account & Start Billing'}
            </button>
          </form>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleDemoLaunch}
              disabled={loading || googleLoading}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-700 cursor-pointer disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Try Demo Workspace
            </button>

            <button
              type="button"
              onClick={() => setShowServerConfig((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-blue-600" />
              {serverUrlInput ? 'Server URL' : 'Connect Server'}
            </button>
          </div>

          {showServerConfig && (
            <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="text-[11px] font-semibold text-slate-700">
                Cloud / LAN Server URL {serverUrlInput ? `(${serverUrlInput})` : ''}
              </div>
              <input
                type="url"
                value={serverUrlInput}
                onChange={(e) => {
                  setServerUrlInput(e.target.value);
                  if (!e.target.value.trim()) setApiBaseUrl('');
                  setServerTestMsg('');
                }}
                placeholder="https://your-api.onrender.com or http://192.168.x.x:4000"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono"
              />
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    setApiBaseUrl(serverUrlInput);
                    const normalized = getApiBaseUrl();
                    setServerUrlInput(normalized);
                    setServerTestMsg('Testing...');
                    try {
                      const h = await apiClient.health();
                      setServerTestMsg(`Connected (${h.dbDialect})`);
                    } catch (err) {
                      setServerTestMsg(
                        err instanceof Error ? err.message : 'Connection failed',
                      );
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
                >
                  Save &amp; Test Connection
                </button>
                {serverTestMsg && (
                  <span className="text-[11px] font-medium text-slate-600 truncate">
                    {serverTestMsg}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const GoogleLogo: React.FC = () => (
  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

const FeatureBadge: React.FC<{ icon: React.ReactNode; title: string; desc: string }> = ({
  icon,
  title,
  desc,
}) => (
  <div className="p-3.5 rounded-xl bg-white/5 border border-white/10">
    <div className="flex items-center gap-2 mb-1">
      {icon}
      <span className="text-sm font-semibold text-white">{title}</span>
    </div>
    <p className="text-xs text-slate-400 leading-relaxed">{desc}</p>
  </div>
);
