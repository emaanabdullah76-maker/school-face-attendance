import React, { useState } from 'react';
import { useAttendance } from '../context/AttendanceContext';

export const AdminLockScreen: React.FC = () => {
  const { unlockAdmin } = useAttendance();
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setError('Enter the admin password.');
      return;
    }
    if (!/^\d{4}$/.test(pin.trim())) {
      setError('Enter the 4-digit numeric PIN.');
      return;
    }

    const ok = unlockAdmin(password, pin);
    if (!ok) {
      setError('Incorrect admin password or 4-digit PIN.');
      return;
    }
    setError(null);
  };

  return (
    <div className="w-full max-w-md mx-auto pt-4">
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6 flex flex-col gap-5">
        <div className="flex flex-col items-center text-center gap-2">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <span className="material-symbols-outlined text-[28px]" aria-hidden="true">
              admin_panel_settings
            </span>
          </div>
          <h1 className="font-title text-2xl font-bold text-slate-900 leading-tight">
            Admin Dashboard Locked
          </h1>
          <p className="font-body text-sm text-slate-600">
            Enter the admin password and 4-digit PIN to unlock attendance records for this session.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-red-50 border border-red-200 text-red-800 px-4 py-3 font-body text-sm"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="admin-password"
              className="font-label text-sm font-semibold text-slate-800"
            >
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
                className="w-full rounded-xl border border-slate-300 bg-white pl-4 pr-12 py-3 font-body text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 min-h-[48px]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  {showPassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="admin-pin" className="font-label text-sm font-semibold text-slate-800">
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
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-display text-xl tracking-[0.4em] text-center text-slate-900 placeholder:text-slate-400 placeholder:tracking-normal focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 min-h-[50px] tabular-nums"
            />
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 text-white px-5 py-3 font-label text-base font-semibold shadow-sm hover:bg-blue-700 transition-colors min-h-[50px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              lock_open
            </span>
            <span>Unlock for Session</span>
          </button>
        </form>
      </div>
    </div>
  );
};
