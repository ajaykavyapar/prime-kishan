import React, { useState } from 'react';
import { INDIAN_STATES } from '@shared/indian-states.js';
import type { Business, User } from '@shared/types.js';
import {
  Cloud,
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
  onSuccess: (payload: { user: User; businesses: Business[] }) => void;
}

export const AuthView: React.FC<AuthViewProps> = ({ onSuccess }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [stateCode, setStateCode] = useState('27');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showServerConfig, setShowServerConfig] = useState(() => isNativeMobileApp());
  const [serverUrlInput, setServerUrlInput] = useState(() => getApiBaseUrl());
  const [serverTestMsg, setServerTestMsg] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (serverUrlInput.trim()) {
      setApiBaseUrl(serverUrlInput);
      setServerUrlInput(getApiBaseUrl());
    }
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
    if (serverUrlInput.trim()) {
      setApiBaseUrl(serverUrlInput);
      setServerUrlInput(getApiBaseUrl());
    }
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
      {/* Left Hero Panel (shown below auth card on mobile for instant access) */}
      <div className="order-2 lg:order-1 lg:w-1/2 p-6 sm:p-8 lg:p-14 flex flex-col justify-between bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 border-t lg:border-t-0 lg:border-r border-slate-800">
        <div>
          <div className="flex items-center gap-3 mb-10">
            <img src="/icon.svg" alt="VyaparCloud Logo" className="w-11 h-11 rounded-xl shadow-lg" />
            <div>
              <h1 className="text-2xl font-bold tracking-tight">VyaparCloud</h1>
              <p className="text-xs text-blue-300 font-medium uppercase tracking-wider">
                Cloud GST Billing &amp; Invoicing
              </p>
            </div>
          </div>

          <h2 className="text-3xl lg:text-4xl font-bold leading-tight mb-4">
            Vyapar-style GST Billing, now Cloud-Based on Windows &amp; Mobile.
          </h2>
          <p className="text-slate-300 text-base max-w-xl mb-8">
            Create GST Tax Invoices, Estimates/Quotations, Credit Notes, and Debit Notes from any
            Windows PC or browser with automatic CGST/SGST/IGST calculation, UPI QR codes, and
            A4 / Thermal printing.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
            <FeatureBadge
              icon={<FileText className="w-5 h-5 text-blue-400" />}
              title="Complete GST Suite"
              desc="Tax Invoices, Estimates → Invoice conversion, Credit & Debit Notes, HSN summary"
            />
            <FeatureBadge
              icon={<Printer className="w-5 h-5 text-rose-400" />}
              title="A4 & Thermal Print"
              desc="Classic & Modern A4 templates plus 80mm & 58mm POS thermal receipts"
            />
            <FeatureBadge
              icon={<Cloud className="w-5 h-5 text-emerald-400" />}
              title="Multi-Device Cloud Sync"
              desc="PostgreSQL & SQLite ready REST API with multi-business isolation"
            />
            <FeatureBadge
              icon={<Laptop className="w-5 h-5 text-amber-400" />}
              title="Windows Desktop PWA"
              desc="Install directly to Windows Start Menu & Desktop for app-window launch"
            />
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-slate-800/80 flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Built-in Indian GSTIN Checksum Validation &amp; 38 State/UT Tax Rules</span>
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="order-1 lg:order-2 lg:w-1/2 p-4 sm:p-8 lg:p-12 flex items-center justify-center bg-slate-50 text-slate-900">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-5 sm:p-7">
          <div className="flex lg:hidden items-center gap-2.5 mb-4 pb-3 border-b border-slate-100">
            <img src="/icon.svg" alt="VyaparCloud" className="w-8 h-8 rounded-lg" />
            <div>
              <div className="text-base font-extrabold text-slate-900 leading-tight">VyaparCloud</div>
              <div className="text-[10px] text-blue-700 font-semibold uppercase tracking-wider">
                Cloud GST Billing &amp; Invoicing
              </div>
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm font-medium">
              {error}
            </div>
          )}

          <div className="mb-6">
            <button
              type="button"
              onClick={handleDemoLaunch}
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 text-white font-semibold shadow-sm transition cursor-pointer disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" />
              Launch Instant Demo Workspace (Sample GST Data)
            </button>
            <p className="text-center text-xs text-slate-500 mt-2">
              Preloaded with Maharashtra/Karnataka GST invoices, estimates, items &amp; UPI QR
            </p>
          </div>

          <div className="relative flex py-2 items-center mb-4">
            <div className="flex-grow border-t border-slate-200" />
            <span className="flex-shrink mx-3 text-xs uppercase tracking-wider text-slate-400 font-medium">
              Or use your cloud account
            </span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          <div className="flex rounded-lg bg-slate-100 p-1 mb-5">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-md transition cursor-pointer ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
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
              className={`flex-1 py-2 text-sm font-semibold rounded-md transition cursor-pointer ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Create Business Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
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
                    placeholder="e.g. Amit Kulkarni"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Business Name
                    </label>
                    <input
                      type="text"
                      required
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="e.g. Shree Sai Traders"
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.in"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold text-sm shadow-sm transition cursor-pointer disabled:opacity-60"
            >
              {loading
                ? 'Connecting to Cloud...'
                : mode === 'login'
                  ? 'Sign In to Cloud Workspace'
                  : 'Create Cloud Business & Start Billing'}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setShowServerConfig((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-blue-600" />
                Cloud / LAN Server URL {serverUrlInput ? `(${serverUrlInput})` : '(Same Origin)'}
              </span>
              <span className="text-blue-700">{showServerConfig ? 'Hide' : 'Configure'}</span>
            </button>
            {showServerConfig && (
              <div className="mt-2.5 space-y-2">
                <input
                  type="url"
                  value={serverUrlInput}
                  onChange={(e) => {
                    setServerUrlInput(e.target.value);
                    setServerTestMsg('');
                  }}
                  placeholder="https://your-api.com or http://192.168.x.x:4000"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                />
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      setApiBaseUrl(serverUrlInput);
                      setServerUrlInput(getApiBaseUrl());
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
    </div>
  );
};

const FeatureBadge: React.FC<{ icon: React.ReactNode; title: string; desc: string }> = ({
  icon,
  title,
  desc,
}) => (
  <div className="p-4 rounded-xl bg-white/5 border border-white/10 backdrop-blur-sm">
    <div className="flex items-center gap-2.5 mb-1.5">
      {icon}
      <h3 className="font-semibold text-sm text-white">{title}</h3>
    </div>
    <p className="text-xs text-slate-300 leading-relaxed">{desc}</p>
  </div>
);
