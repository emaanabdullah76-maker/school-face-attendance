import React, { useEffect, useState } from 'react';
import { APP_CONFIG } from '../config/appConfig';
import { useAttendance } from '../context/AttendanceContext';
import { OakridgeShieldLogo } from './OakridgeShieldLogo';

type BootStage = 'engine' | 'database' | 'ready';

export const AppSplashOverlay: React.FC = () => {
  const {
    authChecking,
    aiModelReady,
    aiModelError,
    isLoading,
    isSyncingFaces,
    dbConnectionStatus,
  } = useAttendance();

  const [stage, setStage] = useState<BootStage>('engine');
  const [fadingOut, setFadingOut] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [timedOut, setTimedOut] = useState(false);

  // Safety timeout so restricted/offline devices are never blocked indefinitely
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setTimedOut(true);
    }, 9000);
    return () => window.clearTimeout(timer);
  }, []);

  // Monotonic progression: Loading 3D Face Engine... -> Connecting Database... -> Ready
  useEffect(() => {
    const engineDone = aiModelReady || Boolean(aiModelError) || timedOut;
    const dbDone =
      (!authChecking && !isLoading && !isSyncingFaces && !dbConnectionStatus.checking) || timedOut;

    if (engineDone && dbDone) {
      setStage('ready');
    } else if (engineDone) {
      setStage((prev) => (prev === 'ready' ? 'ready' : 'database'));
    }
  }, [
    authChecking,
    aiModelReady,
    aiModelError,
    isLoading,
    isSyncingFaces,
    dbConnectionStatus.checking,
    timedOut,
  ]);

  // Hold "Ready" briefly so user sees completion, then smoothly fade out & unmount
  useEffect(() => {
    if (stage !== 'ready') return;
    const fadeTimer = window.setTimeout(() => {
      setFadingOut(true);
    }, 350);
    const removeTimer = window.setTimeout(() => {
      setDismissed(true);
    }, 820);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(removeTimer);
    };
  }, [stage]);

  if (dismissed) return null;

  const progressPct = stage === 'engine' ? 42 : stage === 'database' ? 82 : 100;
  const statusLabel =
    stage === 'engine'
      ? 'Loading 3D Face Engine...'
      : stage === 'database'
        ? 'Connecting Database...'
        : 'Ready';

  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressPct / 100);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Application startup status: ${statusLabel}`}
      className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-50 px-4 transition-opacity duration-500 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Subtle light-slate & deep-indigo radial backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(79,70,229,0.10),_transparent_58%)]"
      />

      <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white border border-slate-200/90 shadow-xl px-7 py-8 flex flex-col items-center text-center gap-6">
        {/* Shield Logo inside Animated Circular Progress Ring */}
        <div className="relative w-28 h-28 flex items-center justify-center">
          <svg
            className="absolute inset-0 w-full h-full -rotate-90"
            viewBox="0 0 112 112"
            aria-hidden="true"
          >
            <circle
              cx="56"
              cy="56"
              r={ringRadius}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="6"
            />
            <circle
              cx="56"
              cy="56"
              r={ringRadius}
              fill="none"
              stroke={stage === 'ready' ? '#16A34A' : '#4338CA'}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
              className="transition-all duration-500 ease-out"
            />
          </svg>

          <div className="w-16 h-16 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shadow-sm">
            <OakridgeShieldLogo size="md" />
          </div>
        </div>

        {/* School Branding */}
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-2xl font-bold text-slate-900 tracking-tight">
            {APP_CONFIG.schoolName}
          </h1>
          <p className="font-body text-sm text-slate-500">
            3D Face Recognition Attendance
          </p>
        </div>

        {/* Progress Bar + Active Status Label */}
        <div className="w-full flex flex-col gap-2.5">
          <div className="w-full h-2.5 rounded-full bg-slate-100 border border-slate-200/80 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ease-out ${
                stage === 'ready' ? 'bg-emerald-600' : 'bg-indigo-700'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-xs font-label">
            <span
              className={`inline-flex items-center gap-1.5 font-semibold ${
                stage === 'ready' ? 'text-emerald-700' : 'text-indigo-800'
              }`}
            >
              <span
                className={`inline-block w-2 h-2 rounded-full ${
                  stage === 'ready' ? 'bg-emerald-600' : 'bg-indigo-600 animate-pulse'
                }`}
                aria-hidden="true"
              />
              <span>{statusLabel}</span>
            </span>
            <span className="text-slate-500 tabular-nums font-semibold">{progressPct}%</span>
          </div>
        </div>

        {/* Step Pills Summary */}
        <div className="w-full grid grid-cols-2 gap-2 pt-1 border-t border-slate-100">
          <div
            className={`rounded-xl px-3 py-2 flex items-center justify-center gap-1.5 font-label text-xs font-semibold ${
              stage !== 'engine'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-indigo-50 text-indigo-800 border border-indigo-200'
            }`}
          >
            <span
              className={`material-symbols-outlined text-[15px] ${
                stage !== 'engine' ? 'material-symbols-filled' : ''
              }`}
              aria-hidden="true"
            >
              {stage !== 'engine' ? 'check_circle' : 'deployed_code'}
            </span>
            <span>Face AI</span>
          </div>

          <div
            className={`rounded-xl px-3 py-2 flex items-center justify-center gap-1.5 font-label text-xs font-semibold ${
              stage === 'ready'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : stage === 'database'
                  ? 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                  : 'bg-slate-100 text-slate-500 border border-slate-200'
            }`}
          >
            <span
              className={`material-symbols-outlined text-[15px] ${
                stage === 'ready' ? 'material-symbols-filled' : ''
              }`}
              aria-hidden="true"
            >
              {stage === 'ready' ? 'check_circle' : 'database'}
            </span>
            <span>Database</span>
          </div>
        </div>
      </div>
    </div>
  );
};
