import React, { useState } from 'react';
import { useAttendance } from '../context/AttendanceContext';
import { SUPABASE_ANON_GRANT_SQL } from '../lib/attendanceService';

export const SupabasePermissionBanner: React.FC = () => {
  const { isPermissionError, dbConnectionStatus, runDbConnectionTest, refreshData } =
    useAttendance();
  const [copied, setCopied] = useState(false);

  if (!isPermissionError) {
    return null;
  }

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_ANON_GRANT_SQL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleRetry = () => {
    runDbConnectionTest();
    refreshData();
  };

  return (
    <section
      role="alert"
      aria-label="Supabase permissions required"
      className="rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 p-4 flex flex-col gap-3 shadow-sm"
    >
      <div className="flex items-start gap-2.5">
        <span className="material-symbols-outlined text-[20px] text-amber-700 shrink-0 mt-0.5" aria-hidden="true">
          lock
        </span>
        <div className="flex flex-col gap-1 min-w-0">
          <h2 className="font-title text-base font-bold leading-tight">
            Supabase Permissions Needed (42501)
          </h2>
          <p className="font-body text-xs leading-relaxed text-amber-900">
            Connected to Supabase, but the <code className="font-mono">anon</code> role needs table
            privileges on <code className="font-mono">students</code>,{' '}
            <code className="font-mono">face_embeddings</code>,{' '}
            <code className="font-mono">attendance_logs</code>, and{' '}
            <code className="font-mono">classes</code>. Run this in your Supabase SQL Editor:
          </p>
        </div>
      </div>

      <pre className="rounded-xl bg-slate-900 text-slate-100 p-3 font-mono text-[11px] leading-relaxed overflow-x-auto select-all">
        {SUPABASE_ANON_GRANT_SQL}
      </pre>

      <div className="flex items-center justify-end gap-2 flex-wrap">
        <button
          type="button"
          onClick={handleCopySql}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white text-slate-800 border border-slate-200 px-4 h-10 font-label text-sm font-semibold shadow-xs hover:bg-slate-50 active:scale-[0.98] transition-all"
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
            {copied ? 'check' : 'content_copy'}
          </span>
          <span>{copied ? 'SQL Copied' : 'Copy SQL'}</span>
        </button>

        <button
          type="button"
          disabled={dbConnectionStatus.checking}
          onClick={handleRetry}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-blue-700/80 bg-blue-600 text-white px-4 h-10 font-label text-sm font-semibold shadow-xs hover:bg-blue-700 active:scale-[0.98] transition-all disabled:opacity-60"
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
            refresh
          </span>
          <span>{dbConnectionStatus.checking ? 'Checking...' : 'Retry Connection'}</span>
        </button>
      </div>
    </section>
  );
};
