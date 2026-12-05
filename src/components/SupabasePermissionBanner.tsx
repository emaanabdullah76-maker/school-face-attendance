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
      className="rounded-lg bg-amber-container/70 border border-amber/40 text-on-amber-container p-gutter-md flex flex-col gap-gutter-sm shadow-sm"
    >
      <div className="flex items-start gap-gutter-sm">
        <span className="material-symbols-outlined text-[20px] shrink-0 mt-0.5" aria-hidden="true">
          lock
        </span>
        <div className="flex flex-col gap-1 min-w-0">
          <h2 className="font-title text-title-md leading-tight">
            Supabase Permissions Needed (42501)
          </h2>
          <p className="font-body text-[13px] leading-snug">
            Connected to Supabase, but the <code className="font-mono">anon</code> role needs table
            privileges on <code className="font-mono">students</code>,{' '}
            <code className="font-mono">face_embeddings</code>, and{' '}
            <code className="font-mono">attendance_logs</code>. Run this in your Supabase SQL Editor:
          </p>
        </div>
      </div>

      <pre className="rounded-md bg-light-inverse-surface text-light-inverse-on-surface p-gutter-sm font-mono text-[11px] leading-relaxed overflow-x-auto select-all">
        {SUPABASE_ANON_GRANT_SQL}
      </pre>

      <div className="flex items-center justify-between gap-gutter-sm flex-wrap">
        <button
          type="button"
          onClick={handleCopySql}
          className="inline-flex items-center gap-gutter-xs rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant px-gutter-md py-gutter-xs font-label text-label-md hover:bg-light-surface-container-low transition-colors min-h-[34px]"
        >
          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
            {copied ? 'check' : 'content_copy'}
          </span>
          <span>{copied ? 'SQL Copied' : 'Copy SQL'}</span>
        </button>

        <button
          type="button"
          disabled={dbConnectionStatus.checking}
          onClick={handleRetry}
          className="inline-flex items-center gap-gutter-xs rounded-full bg-light-primary text-light-on-primary px-gutter-md py-gutter-xs font-label text-label-md hover:opacity-90 transition-opacity min-h-[34px] disabled:opacity-60"
        >
          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
            refresh
          </span>
          <span>{dbConnectionStatus.checking ? 'Checking...' : 'Retry Connection'}</span>
        </button>
      </div>
    </section>
  );
};
