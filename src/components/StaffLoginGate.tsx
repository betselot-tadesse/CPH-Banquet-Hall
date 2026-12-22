import React, { useState } from 'react';
import {
  AlertCircle,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { UserProfile } from '../types';
import { AppStorage } from '../services/storage';
import { CloudSyncStatus } from '../services/firestoreSync';

interface StaffLoginGateProps {
  onAuthenticated: (user: UserProfile) => void;
  cloudStatus: CloudSyncStatus;
  cloudFeedback: { type: 'success' | 'error'; text: string } | null;
  cloudAuthBusy: boolean;
  onConnectCloudVault: () => Promise<void>;
}

export const StaffLoginGate: React.FC<StaffLoginGateProps> = ({
  onAuthenticated,
  cloudStatus,
  cloudFeedback,
  cloudAuthBusy,
  onConnectCloudVault,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await AppStorage.authenticateUser(username, password);
      if (!res.success || !res.user) {
        setError(res.error || 'Invalid username/email or password.');
        return;
      }
      setPassword('');
      onAuthenticated(res.user);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#CFE5DC] text-[#192A24] font-['Plus_Jakarta_Sans'] flex items-center justify-center p-4 sm:p-6 antialiased">
      <div className="w-full max-w-md bg-white rounded-[32px] shadow-[0_25px_60px_-15px_rgba(20,50,38,0.2)] border border-[#C2D8CE] overflow-hidden">
        {/* Deep Pine Green Header */}
        <div className="bg-[#236B50] px-6 py-6 text-white space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center text-white backdrop-blur-sm">
                <svg viewBox="0 0 24 24" className="w-4.5 h-4.5 fill-white text-white">
                  <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
                </svg>
              </div>
              <div>
                <div className="font-extrabold text-base tracking-tight leading-tight">
                  Crystal Plaza Banquets
                </div>
                <div className="text-[11px] text-[#BEE0D3] font-semibold">
                  Crystal Plaza Hotel · Sharjah, UAE
                </div>
              </div>
            </div>
            <div className="w-9 h-9 rounded-2xl bg-white/10 flex items-center justify-center">
              <Lock className="w-4 h-4 text-[#DDF2E9]" />
            </div>
          </div>

          <div className="pt-1">
            <h1 className="text-lg font-extrabold tracking-tight">Staff Workspace Sign In</h1>
            <p className="text-xs text-[#CBE7DC] leading-relaxed mt-0.5">
              Each staff member must sign in with their own username or email and password.
            </p>
          </div>
        </div>

        {/* Sign-In Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="staff-login-username"
              className="block text-[11px] font-bold text-[#3D5A4E] uppercase tracking-wider"
            >
              Username or Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#5A6F66] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="staff-login-username"
                type="text"
                required
                autoFocus
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                placeholder="name@crystalplazahotel.com or username"
                className="w-full min-h-[46px] pl-10 pr-3.5 py-2.5 rounded-2xl border border-[#D5E5DE] bg-[#FAFCFB] text-sm font-semibold text-[#192A24] focus:outline-none focus:ring-2 focus:ring-[#236B50] focus:bg-white"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="staff-login-password"
              className="block text-[11px] font-bold text-[#3D5A4E] uppercase tracking-wider"
            >
              Password
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#5A6F66] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="staff-login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full min-h-[46px] pl-10 pr-11 py-2.5 rounded-2xl border border-[#D5E5DE] bg-[#FAFCFB] text-sm font-semibold text-[#192A24] focus:outline-none focus:ring-2 focus:ring-[#236B50] focus:bg-white"
              />
              <button
                type="button"
                onClick={() => setShowPassword(prev => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-[#5A6F66] hover:text-[#192A24] cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] py-2.5 px-5 rounded-full bg-[#236B50] hover:bg-[#1C5740] disabled:opacity-60 text-white text-sm font-extrabold shadow-md transition-colors cursor-pointer"
          >
            {submitting ? 'Verifying Credentials...' : 'Sign In to Workspace'}
          </button>

          <div className="pt-2 border-t border-[#E5EFEA] space-y-2.5">
            <div className="flex items-start gap-2 text-[11px] text-[#5A6F66] leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-[#236B50] shrink-0 mt-0.5" />
              <span>
                Need access or a password reset? Ask the General Manager or Marketing Executive to update your account in Roles &amp; Accounts.
              </span>
            </div>

            {cloudStatus.connected ? (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-[#1D5A43]">
                <div className="flex items-center gap-1.5 min-w-0">
                  {cloudStatus.syncing ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <Cloud className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {cloudStatus.syncing
                      ? 'Syncing staff directory...'
                      : `Cloud Directory Synced (${cloudStatus.email})`}
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={cloudAuthBusy}
                  onClick={() => void onConnectCloudVault()}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#D5E5DE] bg-[#F6FAF8] hover:bg-[#EBF3EF] disabled:opacity-60 text-[#236B50] text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <CloudOff className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {cloudAuthBusy
                      ? 'Connecting Cloud Vault...'
                      : 'Sync Staff Accounts from Google Cloud Vault'}
                  </span>
                </button>
                {cloudFeedback?.type === 'error' && (
                  <p className="text-[11px] text-rose-700 font-medium leading-snug px-1">
                    {cloudFeedback.text}
                  </p>
                )}
              </div>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
