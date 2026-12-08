import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CameraFeedVisual, CameraStatus } from '../components/CameraFeedVisual';
import { OakridgeShieldLogo } from '../components/OakridgeShieldLogo';
import { StudentAvatar } from '../components/StudentAvatar';
import { SupabasePermissionBanner } from '../components/SupabasePermissionBanner';
import { APP_CONFIG } from '../config/appConfig';
import { useAttendance } from '../context/AttendanceContext';
import { findBestLocalMatch } from '../lib/attendanceService';
import {
  announceAlreadyScanned,
  announceEntryRequired,
  announceGateScan,
  unlockAudioEngine,
} from '../lib/audioFeedback';
import { detectFaceAndPose } from '../lib/faceAi';
import { GateScanEvent } from '../types/attendance';

function formatLiveClock(date: Date): string {
  const hrs24 = date.getHours();
  const mins = date.getMinutes();
  const secs = date.getSeconds();
  const period = hrs24 >= 12 ? 'PM' : 'AM';
  const hrs12 = hrs24 % 12 === 0 ? 12 : hrs24 % 12;
  return `${String(hrs12).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} ${period}`;
}

function formatShortDate(date: Date): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export const GateKioskScreen: React.FC = () => {
  const {
    gateMode,
    setGateMode,
    currentTime,
    students,
    lastScan,
    cachedEmbeddings,
    cachedFaceStudentCount,
    isSyncingFaces,
    facesCacheError,
    syncFacesCache,
    refreshData,
    aiModelReady,
    aiModelError,
    confirmLocalFaceMatch,
    isMuted,
    toggleMute,
  } = useAttendance();

  const [scanFlash, setScanFlash] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('requesting');
  const [isExpanded, setIsExpanded] = useState(false);
  const [floatingPopup, setFloatingPopup] = useState<GateScanEvent | null>(null);
  const [recognitionStatus, setRecognitionStatus] = useState<string>(
    aiModelReady ? 'Ready — scanning for face...' : 'Warming up 3D Face AI...',
  );
  const [recognitionError, setRecognitionError] = useState<string | null>(null);
  const [verifyingProgress, setVerifyingProgress] = useState<number>(0);

  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const isScanningRef = useRef(false);
  const popupTimerRef = useRef<number | null>(null);
  const consecutiveMatchRef = useRef<{
    studentId: string;
    count: number;
    similarities: number[];
  } | null>(null);
  const cachedEmbeddingsRef = useRef(cachedEmbeddings);
  const confirmLocalMatchRef = useRef(confirmLocalFaceMatch);
  const isMutedRef = useRef(isMuted);
  const gateModeRef = useRef(gateMode);

  cachedEmbeddingsRef.current = cachedEmbeddings;
  confirmLocalMatchRef.current = confirmLocalFaceMatch;
  isMutedRef.current = isMuted;
  gateModeRef.current = gateMode;

  const isMorning = gateMode === 'morning';

  const handleVideoElement = useCallback((el: HTMLVideoElement | null) => {
    videoElRef.current = el;
  }, []);

  const showFloatingStudentPopup = useCallback((scanEvent: GateScanEvent) => {
    if (popupTimerRef.current !== null) {
      window.clearTimeout(popupTimerRef.current);
    }
    setFloatingPopup(scanEvent);
    popupTimerRef.current = window.setTimeout(() => {
      setFloatingPopup(null);
      popupTimerRef.current = null;
    }, 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (popupTimerRef.current !== null) {
        window.clearTimeout(popupTimerRef.current);
      }
    };
  }, []);

  // Support Escape key + lock mobile background scroll when camera is expanded
  useEffect(() => {
    if (!isExpanded) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isExpanded]);

  // Reset consecutive frame confirmation when switching Morning/Afternoon mode
  useEffect(() => {
    consecutiveMatchRef.current = null;
    setVerifyingProgress(0);
  }, [gateMode]);

  useEffect(() => {
    if (aiModelError) {
      setRecognitionError(aiModelError);
    } else if (aiModelReady && cameraEnabled && cameraStatus === 'active') {
      setRecognitionStatus('Ready — scanning for face...');
    }
  }, [aiModelReady, aiModelError, cameraEnabled, cameraStatus]);

  // Deliberate ~300ms live recognition loop against in-memory cachedEmbeddings (<2ms matching)
  useEffect(() => {
    if (!cameraEnabled || cameraStatus !== 'active') {
      consecutiveMatchRef.current = null;
      setVerifyingProgress(0);
      if (!cameraEnabled) {
        setRecognitionStatus('Camera is off');
      }
      return;
    }

    let cancelled = false;
    setRecognitionError(null);

    const runCheck = async () => {
      if (cancelled || isScanningRef.current) return;
      const video = videoElRef.current;
      if (!video) return;

      isScanningRef.current = true;
      try {
        const pose = await detectFaceAndPose(video);
        if (cancelled) return;

        if (!pose) {
          consecutiveMatchRef.current = null;
          setVerifyingProgress(0);
          setRecognitionStatus('Scanning for face...');
          return;
        }

        // Skip blurry, low-confidence, or too-distant faces
        const isSmallOrBlurry =
          pose.boxScore < 0.8 ||
          pose.faceScore < 0.55 ||
          pose.boxWidth < 80 ||
          pose.boxHeight < 80 ||
          pose.boxRatio < 0.14;

        if (isSmallOrBlurry) {
          consecutiveMatchRef.current = null;
          setVerifyingProgress(0);
          setRecognitionStatus('Move closer & look clearly at camera');
          return;
        }

        const currentCache = cachedEmbeddingsRef.current;
        if (currentCache.length === 0) {
          consecutiveMatchRef.current = null;
          setVerifyingProgress(0);
          setRecognitionStatus('No enrolled faces — tap Sync above');
          return;
        }

        const bestMatch = findBestLocalMatch(pose.embedding, currentCache);

        if (!bestMatch || bestMatch.similarity < 0.65) {
          consecutiveMatchRef.current = null;
          setVerifyingProgress(0);
          setRecognitionStatus('Unrecognized face — please enroll');
          return;
        }

        // Strict margin check: top student must lead the second-closest student by at least 0.05
        if (bestMatch.hasCompetitor && bestMatch.margin < 0.05) {
          consecutiveMatchRef.current = null;
          setVerifyingProgress(0);
          setRecognitionStatus('Hold steady — verifying face...');
          return;
        }

        // Deliberate 4 consecutive frames (~300ms each, ~1.2s total) matching the exact same student
        const prev = consecutiveMatchRef.current;
        const nextCount = prev && prev.studentId === bestMatch.studentId ? prev.count + 1 : 1;
        const nextSims =
          prev && prev.studentId === bestMatch.studentId
            ? [...prev.similarities, bestMatch.similarity]
            : [bestMatch.similarity];

        if (nextCount < 4) {
          consecutiveMatchRef.current = {
            studentId: bestMatch.studentId,
            count: nextCount,
            similarities: nextSims,
          };
          setVerifyingProgress(nextCount);
          setRecognitionStatus('Verifying face...');
          return;
        }

        setVerifyingProgress(4);
        consecutiveMatchRef.current = null;
        const avgSimilarity = nextSims.reduce((sum, v) => sum + v, 0) / nextSims.length;
        const verifiedMatch = { ...bestMatch, similarity: avgSimilarity };

        // Cross-device safe verification: queries Supabase for today's gate_in/gate_out before inserting
        const matchResult = await confirmLocalMatchRef.current(verifiedMatch);
        setVerifyingProgress(0);
        if (cancelled) return;

        if (matchResult.matched && matchResult.cooldownSkipped) {
          if (matchResult.alreadyScanned && matchResult.existingTime) {
            setRecognitionStatus(
              gateModeRef.current === 'morning'
                ? `Already Checked In · ${matchResult.existingTime}`
                : `Already Checked Out · ${matchResult.existingTime}`,
            );
          } else if (matchResult.entryRequired) {
            setRecognitionStatus('Entry Required First — No Morning Scan');
          } else {
            setRecognitionStatus('Verified recently (10s cooldown)');
          }
        } else if (matchResult.matched && matchResult.entryRequired && matchResult.scanEvent) {
          setRecognitionStatus(matchResult.scanEvent.statusLabel);
          showFloatingStudentPopup(matchResult.scanEvent);
          announceEntryRequired({
            muted: isMutedRef.current,
          });
        } else if (matchResult.matched && matchResult.alreadyScanned && matchResult.scanEvent) {
          setRecognitionStatus(matchResult.scanEvent.statusLabel);
          showFloatingStudentPopup(matchResult.scanEvent);
          announceAlreadyScanned({
            studentName: matchResult.scanEvent.studentName,
            mode: matchResult.scanEvent.mode,
            muted: isMutedRef.current,
          });
        } else if (matchResult.matched && matchResult.scanEvent) {
          setScanFlash(true);
          window.setTimeout(() => setScanFlash(false), 500);
          setRecognitionStatus(
            `Matched ${matchResult.scanEvent.studentName} (${Math.round(verifiedMatch.similarity * 100)}%)`,
          );
          showFloatingStudentPopup(matchResult.scanEvent);
          announceGateScan({
            studentName: matchResult.scanEvent.studentName,
            mode: matchResult.scanEvent.mode,
            muted: isMutedRef.current,
          });
        }
        setRecognitionError(null);
      } catch (err) {
        consecutiveMatchRef.current = null;
        setVerifyingProgress(0);
        if (!cancelled) {
          setRecognitionError(
            err instanceof Error ? err.message : 'Face matching error occurred.',
          );
        }
      } finally {
        isScanningRef.current = false;
      }
    };

    const intervalId = window.setInterval(runCheck, 300);
    return () => {
      cancelled = true;
      setVerifyingProgress(0);
      window.clearInterval(intervalId);
    };
  }, [cameraEnabled, cameraStatus, showFloatingStudentPopup]);

  const handleToggleExpand = () => {
    unlockAudioEngine();
    setIsExpanded((prev) => !prev);
  };

  const handleToggleCamera = () => {
    unlockAudioEngine();
    setCameraEnabled((prev) => !prev);
  };

  const handleManualSyncFaces = () => {
    unlockAudioEngine();
    void Promise.all([syncFacesCache(), refreshData({ silent: true })]);
  };

  return (
    <div className="w-full max-w-lg mx-auto flex flex-col gap-4">
      {/* Top Card: School Info + Live Clock + Mode Toggle */}
      <header className="flex flex-col gap-3.5 bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <OakridgeShieldLogo />
            <div className="flex flex-col min-w-0">
              <span className="font-title text-lg font-bold text-slate-900 leading-tight truncate">
                {APP_CONFIG.schoolName}
              </span>
              <span className="font-label text-xs text-slate-500">
                {APP_CONFIG.gateName} · Gate Kiosk
              </span>
            </div>
          </div>

          <div className="flex flex-col items-end shrink-0">
            <time
              dateTime={currentTime.toISOString()}
              className="font-display text-lg sm:text-2xl font-semibold text-slate-900 tabular-nums tracking-tight"
            >
              {formatLiveClock(currentTime)}
            </time>
            <span className="font-label text-xs text-slate-500">
              {formatShortDate(currentTime)}
            </span>
          </div>
        </div>

        {/* Precision Morning Entry / Afternoon Exit Segmented Control */}
        <div
          role="group"
          aria-label="Gate attendance mode"
          className="grid grid-cols-2 items-center p-1 rounded-xl bg-slate-100 border border-slate-200/90 gap-1"
        >
          <button
            type="button"
            aria-pressed={isMorning}
            onClick={() => setGateMode('morning')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 h-9 font-label text-xs sm:text-sm font-semibold tracking-tight transition-all duration-150 min-w-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              isMorning
                ? 'bg-white text-slate-950 border border-slate-200/70 shadow-xs'
                : 'bg-transparent border border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <span
              className={`material-symbols-outlined text-[16px] shrink-0 ${
                isMorning ? 'text-blue-600' : 'text-slate-500'
              }`}
              aria-hidden="true"
            >
              wb_twilight
            </span>
            <span className="truncate">Morning Entry</span>
          </button>

          <button
            type="button"
            aria-pressed={!isMorning}
            onClick={() => setGateMode('afternoon')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 h-9 font-label text-xs sm:text-sm font-semibold tracking-tight transition-all duration-150 min-w-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
              !isMorning
                ? 'bg-white text-slate-950 border border-slate-200/70 shadow-xs'
                : 'bg-transparent border border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <span
              className={`material-symbols-outlined text-[16px] shrink-0 ${
                !isMorning ? 'text-amber-600' : 'text-slate-500'
              }`}
              aria-hidden="true"
            >
              wb_sunny
            </span>
            <span className="truncate">Afternoon Exit</span>
          </button>
        </div>
      </header>

      {/* Backdrop when camera is expanded */}
      {isExpanded && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/80 backdrop-blur-md"
          aria-hidden="true"
        />
      )}

      {/* Camera Card with Dark Technical Control Bar + Unobstructed Viewfinder */}
      <div
        className={
          isExpanded
            ? 'fixed inset-2 sm:inset-4 h-[calc(100dvh-1rem)] sm:h-[calc(100dvh-2rem)] z-50 rounded-2xl overflow-hidden border border-white/15 bg-slate-950 shadow-2xl flex flex-col'
            : 'rounded-2xl overflow-hidden border border-slate-200/90 bg-slate-950 shadow-sm flex flex-col'
        }
      >
        {/* Structured Dark Glass Control Bar */}
        <div className="shrink-0 bg-slate-950/95 backdrop-blur-xl border-b border-white/10 px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex items-center gap-2 text-white min-w-0">
            <span
              role="status"
              aria-label={cameraEnabled ? 'Camera active' : 'Camera off'}
              className={`inline-block w-2 h-2 rounded-sm shrink-0 ${
                cameraEnabled ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]' : 'bg-slate-500'
              }`}
            />
            <span className="font-label text-[11px] font-medium tracking-tight text-slate-200 whitespace-nowrap">
              {cameraEnabled
                ? isExpanded
                  ? `${isMorning ? 'Morning Entry' : 'Afternoon Exit'} · ${formatLiveClock(currentTime)}`
                  : `Live Camera · ${cachedFaceStudentCount} Faces`
                : 'Camera Off'}
            </span>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {isExpanded && (
              <>
                <button
                  type="button"
                  onClick={() => setGateMode(isMorning ? 'afternoon' : 'morning')}
                  className={`inline-flex items-center justify-center gap-1 rounded-md px-2.5 h-7 font-label text-xs font-semibold tracking-tight transition-all active:scale-[0.97] whitespace-nowrap ${
                    isMorning
                      ? 'bg-blue-500/25 border border-blue-400/40 text-blue-100 hover:bg-blue-500/35'
                      : 'bg-amber-500/25 border border-amber-400/40 text-amber-100 hover:bg-amber-500/35'
                  }`}
                >
                  <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                    {isMorning ? 'wb_twilight' : 'wb_sunny'}
                  </span>
                  <span>{isMorning ? 'Morning' : 'Afternoon'}</span>
                </button>

                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                  className="inline-flex items-center justify-center gap-1 rounded-md bg-white/10 border border-white/15 text-slate-100 px-2.5 h-7 font-label text-xs font-medium tracking-tight hover:bg-white/15 active:scale-[0.97] transition-all whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                    {isMuted ? 'volume_off' : 'volume_up'}
                  </span>
                  <span>{isMuted ? 'Muted' : 'Sound'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleManualSyncFaces}
              disabled={isSyncingFaces}
              title="Refresh cached 3D face embeddings from Supabase"
              className="inline-flex items-center justify-center gap-1 rounded-md bg-white/10 border border-white/15 text-slate-200 px-2.5 h-7 font-label text-xs font-medium tracking-tight hover:bg-white/15 active:scale-[0.97] transition-all whitespace-nowrap disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <span
                className={`material-symbols-outlined text-[13px] ${
                  isSyncingFaces ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              >
                sync
              </span>
              <span>{isSyncingFaces ? 'Syncing' : 'Sync'}</span>
            </button>

            <button
              type="button"
              aria-pressed={cameraEnabled}
              aria-label={cameraEnabled ? 'Turn camera off' : 'Turn camera on'}
              onClick={handleToggleCamera}
              className={`inline-flex items-center justify-center gap-1 rounded-md px-2.5 h-7 font-label text-xs font-medium tracking-tight transition-all active:scale-[0.97] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                cameraEnabled
                  ? 'bg-white/10 border border-white/15 text-slate-200 hover:bg-white/15'
                  : 'bg-blue-600 border border-blue-500 text-white hover:bg-blue-500 shadow-xs'
              }`}
            >
              <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                {cameraEnabled ? 'videocam' : 'videocam_off'}
              </span>
              <span>{cameraEnabled ? 'Cam On' : 'Cam Off'}</span>
            </button>

            <button
              type="button"
              aria-pressed={isExpanded}
              aria-label={isExpanded ? 'Exit fullscreen camera' : 'Expand camera'}
              onClick={handleToggleExpand}
              className="inline-flex items-center justify-center gap-1 rounded-md px-2.5 h-7 bg-white text-slate-950 border border-white/80 hover:bg-slate-100 shadow-xs font-label text-xs font-semibold tracking-tight active:scale-[0.97] transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                {isExpanded ? 'fullscreen_exit' : 'fullscreen'}
              </span>
              <span>{isExpanded ? 'Exit' : 'Expand'}</span>
            </button>
          </div>
        </div>

        {/* Live Video Frame Area */}
        <div
          className={
            isExpanded
              ? 'relative flex-1 w-full overflow-hidden bg-slate-950'
              : 'relative w-full min-h-[440px] aspect-[3/4] overflow-hidden bg-slate-950'
          }
        >
          <CameraFeedVisual
            alt="Live gate webcam feed"
            enabled={cameraEnabled}
            aiReady={aiModelReady || Boolean(aiModelError)}
            onEnableRequest={() => {
              unlockAudioEngine();
              setCameraEnabled(true);
            }}
            onVideoElement={handleVideoElement}
            onStatusChange={setCameraStatus}
          />

          {/* Center Face ID Alignment Ring (shown once live camera + AI mesh are active) */}
          {cameraEnabled && cameraStatus === 'active' && aiModelReady && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
              <div
                className={`relative ${
                  isExpanded ? 'w-64 h-64 sm:w-72 sm:h-72' : 'w-52 h-52'
                } rounded-full border-2 flex items-center justify-center transition-all duration-150 ${
                  verifyingProgress > 0
                    ? 'border-emerald-400/90 shadow-[0_0_24px_rgba(16,185,129,0.45)]'
                    : isMorning
                      ? 'border-blue-500/85 face-ring-glow-blue'
                      : 'border-amber-500/85 face-ring-glow-amber'
                } ${scanFlash ? 'scale-105' : ''}`}
              >
                {verifyingProgress > 0 && (
                  <svg
                    viewBox="0 0 240 240"
                    className="absolute -inset-1.5 w-[calc(100%+0.75rem)] h-[calc(100%+0.75rem)] -rotate-90"
                    aria-hidden="true"
                  >
                    <circle
                      cx="120"
                      cy="120"
                      r="114"
                      fill="none"
                      stroke="rgba(255,255,255,0.18)"
                      strokeWidth="5"
                    />
                    <circle
                      cx="120"
                      cy="120"
                      r="114"
                      fill="none"
                      stroke="#10B981"
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray={716.28}
                      strokeDashoffset={716.28 * (1 - verifyingProgress / 4)}
                      className="transition-[stroke-dashoffset] duration-200 ease-out"
                    />
                  </svg>
                )}

                <div
                  className={`${
                    isExpanded ? 'w-56 h-56 sm:w-64 sm:h-64' : 'w-44 h-44'
                  } rounded-full border border-dashed ${
                    verifyingProgress > 0 ? 'border-emerald-300/85' : 'border-white/60'
                  } transition-colors duration-150`}
                />

                {verifyingProgress > 0 && !floatingPopup && (
                  <span className="absolute -bottom-3.5 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-950/90 border border-emerald-400/40 px-2.5 py-1 font-label text-[11px] font-semibold text-emerald-100 shadow-lg backdrop-blur-md">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Verifying face...</span>
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Compact 4-Second Student Popup at Bottom of Camera */}
          {floatingPopup ? (
            <div
              role="status"
              aria-live="polite"
              className="absolute bottom-3 left-3 right-3 z-30 flex justify-center pointer-events-none"
            >
              <div className="w-full max-w-sm rounded-xl bg-white/95 backdrop-blur-md border border-slate-200 shadow-xl px-3.5 py-3 flex flex-col gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                      floatingPopup.isBlocked
                        ? 'bg-red-100 text-red-700'
                        : floatingPopup.isDuplicate
                          ? 'bg-blue-100 text-blue-700'
                          : floatingPopup.mode === 'morning'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    <span
                      className="material-symbols-outlined material-symbols-filled text-[22px]"
                      aria-hidden="true"
                    >
                      {floatingPopup.isBlocked
                        ? 'warning'
                        : floatingPopup.isDuplicate
                          ? 'info'
                          : 'check_circle'}
                    </span>
                  </div>
                  <div className="flex flex-col min-w-0 flex-1">
                    <span className="font-title text-base font-bold text-slate-900 leading-tight truncate">
                      {floatingPopup.studentName}
                    </span>
                    <span className="font-body text-xs text-slate-600 truncate">
                      {floatingPopup.gradeHomeroom}
                    </span>
                  </div>
                </div>

                <div
                  className={`w-full rounded-lg px-3 py-1.5 font-label text-xs font-semibold tabular-nums text-center ${
                    floatingPopup.isBlocked
                      ? 'bg-red-100 text-red-800'
                      : floatingPopup.isDuplicate
                        ? 'bg-blue-100 text-blue-800'
                        : floatingPopup.mode === 'morning'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {floatingPopup.statusLabel}
                </div>
              </div>
            </div>
          ) : (
            cameraEnabled &&
            cameraStatus === 'active' && (
              <div className="absolute bottom-3 left-3 right-3 z-20 flex justify-center pointer-events-none">
                <span className="inline-flex items-center rounded-lg bg-slate-950/80 text-white px-3 py-1.5 font-label text-xs font-medium text-center">
                  {recognitionStatus}
                </span>
              </div>
            )
          )}
        </div>
      </div>

      {/* Bottom Area: Latest Gate Activity Card */}
      <section aria-label="Attendance confirmation" className="w-full shrink-0 flex flex-col gap-3">
        <SupabasePermissionBanner />

        {(recognitionError || facesCacheError) && (
          <div
            role="alert"
            className="rounded-xl bg-red-50 border border-red-200 text-red-800 px-4 py-3 font-body text-sm"
          >
            {recognitionError || facesCacheError}
          </div>
        )}

        <article className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 flex flex-col gap-3">
          {lastScan ? (
            <>
              <div className="flex items-center gap-3.5">
                <StudentAvatar
                  name={lastScan.studentName}
                  avatarUrl={lastScan.avatarUrl}
                  sizeClass="w-14 h-14"
                  borderClass="border border-slate-200"
                />

                <div className="flex flex-col gap-0.5 min-w-0">
                  <h2 className="font-title text-lg font-bold text-slate-900 leading-tight truncate">
                    {lastScan.studentName}
                  </h2>
                  <p className="font-body text-sm text-slate-600 truncate">
                    {lastScan.gradeHomeroom}
                  </p>
                </div>
              </div>

              <div>
                <span
                  role="status"
                  className={`w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-label text-sm font-semibold tabular-nums ${
                    lastScan.isBlocked
                      ? 'bg-red-50 border border-red-200 text-red-800'
                      : lastScan.isDuplicate
                        ? 'bg-blue-50 border border-blue-200 text-blue-800'
                        : lastScan.mode === 'morning'
                          ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                          : 'bg-amber-50 border border-amber-200 text-amber-900'
                  }`}
                >
                  <span
                    className="material-symbols-outlined material-symbols-filled text-[18px]"
                    aria-hidden="true"
                  >
                    {lastScan.isBlocked
                      ? 'warning'
                      : lastScan.isDuplicate
                        ? 'info'
                        : 'check_circle'}
                  </span>
                  <span>{lastScan.statusLabel}</span>
                </span>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-3.5">
              <div className="w-14 h-14 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[26px]" aria-hidden="true">
                  center_focus_strong
                </span>
              </div>
              <div className="flex flex-col gap-0.5 min-w-0">
                <h2 className="font-title text-lg font-bold text-slate-900 leading-tight">
                  Ready for Scan
                </h2>
                <p className="font-body text-sm text-slate-600">
                  {isMorning
                    ? 'Look into the camera for Morning Entry'
                    : 'Look into the camera for Afternoon Exit'}
                </p>
              </div>
            </div>
          )}
        </article>

        {/* Compact Today's Student Entry & Exit Log */}
        <article className="rounded-xl bg-white border border-slate-200 shadow-sm p-3.5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-title text-sm font-bold text-slate-900">
              Today&apos;s Gate Entry &amp; Exit
            </h2>
            <span className="font-label text-[11px] font-semibold text-slate-500 tabular-nums">
              {students.filter((s) => s.checkInTime || s.checkOutTime).length}/{students.length} checked in
            </span>
          </div>

          {students.length === 0 ? (
            <p className="font-body text-xs text-slate-500">
              No students registered yet.
            </p>
          ) : (
            <div className="flex flex-col divide-y divide-slate-100 max-h-60 overflow-y-auto pr-0.5">
              {students.map((stu) => (
                <div
                  key={stu.id}
                  className="py-2 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <StudentAvatar
                      name={stu.name}
                      avatarUrl={stu.avatarUrl}
                      sizeClass="w-8 h-8"
                      borderClass="border border-slate-200"
                    />
                    <div className="flex flex-col min-w-0">
                      <span className="font-body text-xs font-semibold text-slate-900 truncate">
                        {stu.name}
                      </span>
                      <span className="font-label text-[10px] text-slate-500 truncate">
                        {stu.rawGradeLabel || stu.grade}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 font-label text-[11px] tabular-nums">
                    <span className={stu.checkInTime ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                      Entry: {stu.checkInTime ?? '—'}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className={stu.checkOutTime ? 'text-amber-700 font-semibold' : 'text-slate-400'}>
                      Exit: {stu.checkOutTime ?? '—'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </article>
      </section>
    </div>
  );
};
