import React, { useEffect, useState } from 'react';
import { APP_CONFIG } from '../config/appConfig';
import { useAttendance } from '../context/AttendanceContext';
import { unlockAudioEngine } from '../lib/audioFeedback';
import { extractErrorMessage } from '../lib/authClient';
import { LoginAsMode } from '../types/attendance';
import { OakridgeShieldLogo } from './OakridgeShieldLogo';

type FirstLoadTab = 'member' | 'create_admin';

export const AppAuthGate: React.FC = () => {
  const {
    authChecking,
    hasAdminAccount,
    authSetupSql,
    authSetupError,
    refreshAuthStatus,
    registerFirstAdmin,
    signInWithPasswordPin,
  } = useAttendance();
  const [copiedSql, setCopiedSql] = useState(false);
  const [retryingSql, setRetryingSql] = useState(false);

  const isFirstSetup = hasAdminAccount === false;

  const [firstLoadTab, setFirstLoadTab] = useState<FirstLoadTab>('create_admin');
  const [loginMode, setLoginMode] = useState<LoginAsMode>('member');

  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pin, setPin] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // When an Admin account exists (e.g. after first-time creation or logout), default to standard Login tabs
  useEffect(() => {
    if (hasAdminAccount) {
      setError(null);
      setConfirmPassword('');
      setName('');
    }
  }, [hasAdminAccount]);

  const resetMessages = () => {
    setError(null);
  };

  const handleSelectFirstLoadTab = (tab: FirstLoadTab) => {
    setFirstLoadTab(tab);
    setError(null);
  };

  const handleSwitchMode = (nextMode: LoginAsMode) => {
    setLoginMode(nextMode);
    setError(null);
  };

  const showCreateAdminForm = isFirstSetup && firstLoadTab === 'create_admin';
  const activeLoginMode: LoginAsMode = isFirstSetup ? 'member' : loginMode;

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockAudioEngine();
    if (name.trim().length < 2) {
      setError('Enter your Admin name (at least 2 characters).');
      return;
    }
    if (password.length < 6) {
      setError('Admin password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!/^\d{4}$/.test(pin.trim())) {
      setError('Enter a 4-digit numeric PIN.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await registerFirstAdmin({
        name: name.trim(),
        password,
        pin: pin.trim(),
      });
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not create Admin account.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockAudioEngine();
    if (!password) {
      setError('Enter your password.');
      return;
    }
    if (!/^\d{4}$/.test(pin.trim())) {
      setError('Enter your 4-digit numeric PIN.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await signInWithPasswordPin(password, pin.trim(), activeLoginMode);
    } catch (err) {
      setError(
        extractErrorMessage(
          err,
          `Incorrect ${activeLoginMode === 'member' ? 'Member' : 'Admin'} password or 4-digit PIN.`,
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-3xl bg-white border border-slate-200/90 shadow-sm p-7 flex flex-col items-center gap-4 animate-pulse">
          <OakridgeShieldLogo size="md" />
          <div className="h-5 w-44 rounded-lg bg-slate-200" />
          <div className="h-3.5 w-56 rounded-md bg-slate-100" />
          <div className="w-full h-11 rounded-xl bg-slate-100 mt-2" />
          <div className="w-full h-11 rounded-xl bg-indigo-100/80" />
        </div>
      </div>
    );
  }

  if (authSetupSql) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 font-body antialiased flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-lg rounded-3xl bg-white border border-amber-200 shadow-xl p-6 flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <OakridgeShieldLogo size="sm" />
            <div>
              <h1 className="font-title text-lg font-bold text-slate-950">
                Supabase Account Tables Required
              </h1>
              <p className="font-body text-xs text-slate-600">
                Run this SQL once in your Supabase SQL Editor to store Admin &amp; Member accounts persistently.
              </p>
            </div>
          </div>

          {authSetupError && (
            <div
              role="alert"
              className="rounded-xl bg-amber-50 border border-amber-200 text-amber-900 px-3.5 py-2.5 font-mono text-[11px] break-words"
            >
              Supabase error: {authSetupError}
            </div>
          )}

          <pre className="rounded-xl bg-slate-900 text-slate-100 p-3 font-mono text-[11px] leading-relaxed overflow-x-auto max-h-60 select-all">
            {authSetupSql}
          </pre>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(authSetupSql);
                  setCopiedSql(true);
                  window.setTimeout(() => setCopiedSql(false), 2000);
                } catch {
                  setCopiedSql(false);
                }
              }}
              className="inline-flex items-center justify-center gap-1 rounded-md bg-white border border-slate-200 text-slate-800 px-3 h-8 font-label text-xs font-semibold shadow-[0_1px_1px_rgba(15,23,42,0.04)] hover:bg-slate-50 active:scale-[0.97] transition-all"
            >
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                {copiedSql ? 'check' : 'content_copy'}
              </span>
              <span>{copiedSql ? 'SQL Copied' : 'Copy SQL'}</span>
            </button>

            <button
              type="button"
              disabled={retryingSql}
              onClick={async () => {
                setRetryingSql(true);
                await refreshAuthStatus();
                setRetryingSql(false);
              }}
              className="inline-flex items-center justify-center gap-1 rounded-md border border-indigo-700/80 bg-indigo-600 text-white px-3 h-8 font-label text-xs font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(15,23,42,0.12)] hover:bg-indigo-700 active:scale-[0.97] transition-all disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                refresh
              </span>
              <span>{retryingSql ? 'Checking...' : 'Retry Connection'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-body antialiased flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200/90 shadow-[0_10px_35px_-10px_rgba(15,23,42,0.12)] p-6 sm:p-7 flex flex-col gap-5">
        {/* Header */}
        <div className="flex flex-col items-center text-center gap-2">
          <OakridgeShieldLogo size="md" />
          <h1 className="font-title text-2xl font-bold text-slate-950 tracking-tight leading-tight">
            {APP_CONFIG.schoolName}
          </h1>
        </div>

        {/* Two-Mode Segmented Control */}
        {isFirstSetup ? (
          <div
            role="tablist"
            aria-label="Choose action"
            className="grid grid-cols-2 items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200/90 gap-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={firstLoadTab === 'member'}
              onClick={() => handleSelectFirstLoadTab('member')}
              className={`inline-flex items-center justify-center gap-1 rounded-md px-2 h-8 font-label text-[11px] sm:text-xs font-semibold tracking-tight transition-all duration-150 whitespace-nowrap active:scale-[0.98] ${
                firstLoadTab === 'member'
                  ? 'bg-white text-slate-950 border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                  : 'text-slate-600 border border-transparent hover:text-slate-900'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[14px] shrink-0 ${
                  firstLoadTab === 'member' ? 'text-emerald-600' : 'text-slate-500'
                }`}
                aria-hidden="true"
              >
                school
              </span>
              <span>Login as Member</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={firstLoadTab === 'create_admin'}
              onClick={() => handleSelectFirstLoadTab('create_admin')}
              className={`inline-flex items-center justify-center gap-1 rounded-md px-2 h-8 font-label text-[11px] sm:text-xs font-semibold tracking-tight transition-all duration-150 whitespace-nowrap active:scale-[0.98] ${
                firstLoadTab === 'create_admin'
                  ? 'bg-white text-slate-950 border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                  : 'text-slate-600 border border-transparent hover:text-slate-900'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[14px] shrink-0 ${
                  firstLoadTab === 'create_admin' ? 'text-indigo-600' : 'text-slate-500'
                }`}
                aria-hidden="true"
              >
                verified_user
              </span>
              <span>Create Admin Account</span>
            </button>
          </div>
        ) : (
          <div
            role="tablist"
            aria-label="Choose sign in role"
            className="grid grid-cols-2 items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200/90 gap-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={loginMode === 'member'}
              onClick={() => handleSwitchMode('member')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 h-8 font-label text-xs font-semibold tracking-tight transition-all duration-150 whitespace-nowrap active:scale-[0.98] ${
                loginMode === 'member'
                  ? 'bg-white text-slate-950 border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                  : 'text-slate-600 border border-transparent hover:text-slate-900'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[15px] ${
                  loginMode === 'member' ? 'text-emerald-600' : 'text-slate-500'
                }`}
                aria-hidden="true"
              >
                school
              </span>
              <span>Login as Member</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={loginMode === 'admin'}
              onClick={() => handleSwitchMode('admin')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 h-8 font-label text-xs font-semibold tracking-tight transition-all duration-150 whitespace-nowrap active:scale-[0.98] ${
                loginMode === 'admin'
                  ? 'bg-white text-slate-950 border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                  : 'text-slate-600 border border-transparent hover:text-slate-900'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[15px] ${
                  loginMode === 'admin' ? 'text-indigo-600' : 'text-slate-500'
                }`}
                aria-hidden="true"
              >
                admin_panel_settings
              </span>
              <span>Login as Admin</span>
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-2xl bg-red-50 border border-red-200 text-red-800 px-4 py-3 font-body text-xs sm:text-sm"
          >
            {error}
          </div>
        )}

        <form onSubmit={showCreateAdminForm ? handleSetupAdmin : handleLogin} className="flex flex-col gap-3.5">
          {showCreateAdminForm && (
            <div className="flex flex-col gap-1">
              <label htmlFor="auth-person-name" className="font-label text-xs font-semibold text-slate-700">
                Admin Name
              </label>
              <input
                id="auth-person-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  resetMessages();
                }}
                placeholder="Enter your name"
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-body text-base text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 min-h-[46px]"
              />
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label htmlFor="gate-password" className="font-label text-xs font-semibold text-slate-700">
              {showCreateAdminForm
                ? 'Password (min 6 characters)'
                : activeLoginMode === 'member'
                  ? 'Member Password'
                  : 'Admin Password'}
            </label>
            <div className="relative">
              <input
                id="gate-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={showCreateAdminForm ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  resetMessages();
                }}
                placeholder={
                  showCreateAdminForm
                    ? 'Create password'
                    : activeLoginMode === 'member'
                      ? 'Enter member password'
                      : 'Enter admin password'
                }
                className="w-full rounded-xl border border-slate-300 bg-white pl-4 pr-11 py-2.5 font-body text-base text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 min-h-[46px]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  {showPassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
          </div>

          {showCreateAdminForm && (
            <div className="flex flex-col gap-1">
              <label htmlFor="setup-confirm-password" className="font-label text-xs font-semibold text-slate-700">
                Confirm Password
              </label>
              <input
                id="setup-confirm-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  resetMessages();
                }}
                placeholder="Re-enter password"
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-body text-base text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 min-h-[46px]"
              />
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label htmlFor="gate-pin" className="font-label text-xs font-semibold text-slate-700">
              4-Digit Numeric PIN
            </label>
            <input
              id="gate-pin"
              type="password"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={4}
              value={pin}
              onChange={(e) => {
                const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 4);
                setPin(digitsOnly);
                resetMessages();
              }}
              placeholder="••••"
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-display text-xl tracking-[0.45em] text-center text-slate-900 placeholder:text-slate-400 placeholder:tracking-normal focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 min-h-[48px] tabular-nums"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 border border-indigo-700/80 text-white px-4 h-10 font-label text-xs sm:text-[13px] font-semibold tracking-tight shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(15,23,42,0.12)] hover:bg-indigo-700 active:scale-[0.98] transition-all disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              {showCreateAdminForm ? 'admin_panel_settings' : 'lock_open'}
            </span>
            <span>
              {submitting
                ? 'Please wait...'
                : showCreateAdminForm
                  ? 'Create an account as Admin'
                  : activeLoginMode === 'member'
                    ? 'Login as Member'
                    : 'Login as Admin'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};
