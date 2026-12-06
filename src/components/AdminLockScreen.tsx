import React, { useState } from 'react';
import { useAttendance } from '../context/AttendanceContext';
import { unlockAudioEngine } from '../lib/audioFeedback';
import { extractErrorMessage } from '../lib/authClient';

interface AdminLockScreenProps {
  title?: string;
  subtitle?: string;
}

export const AdminLockScreen: React.FC<AdminLockScreenProps> = ({
  title = 'Admin Access Required',
  subtitle = 'Enter Admin password and PIN to continue.',
}) => {
  const { authUser, signInWithPasswordPin, navigateTo } = useAttendance();
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockAudioEngine();
    if (!password.trim()) {
      setError('Enter the Admin password.');
      return;
    }
    if (!/^\d{4}$/.test(pin.trim())) {
      setError('Enter the 4-digit numeric PIN.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const user = await signInWithPasswordPin(password, pin.trim(), 'admin');
      if (user.role !== 'admin') {
        setError('Those credentials belong to a Member account. Admin credentials are required here.');
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Incorrect Admin password or 4-digit PIN.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto pt-4">
      <div className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-6 flex flex-col gap-4">
        <div className="flex flex-col items-center text-center gap-2">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
              admin_panel_settings
            </span>
          </div>
          <h1 className="font-title text-xl font-bold text-slate-950 leading-tight">{title}</h1>
          <p className="font-body text-xs sm:text-sm text-slate-600 leading-relaxed">{subtitle}</p>
          {authUser && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200/80 px-2.5 py-0.5 font-label text-[11px] font-medium text-slate-600">
              Signed in as {authUser.name} (Member)
            </span>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-2xl bg-red-50 border border-red-200 text-red-800 px-3.5 py-2.5 font-body text-xs sm:text-sm"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="admin-password" className="font-label text-xs font-semibold text-slate-700">
              Admin Password
            </label>
            <div className="relative">
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                placeholder="Enter admin password"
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

          <div className="flex flex-col gap-1">
            <label htmlFor="admin-pin" className="font-label text-xs font-semibold text-slate-700">
              4-Digit Numeric PIN
            </label>
            <input
              id="admin-pin"
              type="password"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={4}
              value={pin}
              onChange={(e) => {
                const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 4);
                setPin(digitsOnly);
                setError(null);
              }}
              placeholder="••••"
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-display text-xl tracking-[0.4em] text-center text-slate-900 placeholder:text-slate-400 placeholder:tracking-normal focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 min-h-[48px] tabular-nums"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 border border-indigo-700/80 text-white px-4 h-10 font-label text-xs sm:text-[13px] font-semibold tracking-tight shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(15,23,42,0.12)] hover:bg-indigo-700 active:scale-[0.98] transition-all disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              lock_open
            </span>
            <span>{submitting ? 'Verifying Admin...' : 'Switch to Admin'}</span>
          </button>
        </form>

        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => navigateTo('kiosk')}
            className="inline-flex items-center justify-center gap-1 rounded-md bg-white border border-slate-200 text-slate-700 px-2.5 h-7 font-label text-[11px] font-semibold shadow-[0_1px_1px_rgba(15,23,42,0.04)] hover:bg-slate-50 active:scale-[0.97] transition-all"
          >
            <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
              arrow_back
            </span>
            <span>Back to Gate Kiosk</span>
          </button>
        </div>
      </div>
    </div>
  );
};
