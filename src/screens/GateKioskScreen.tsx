import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CameraFeedVisual, CameraStatus } from '../components/CameraFeedVisual';
import { OakridgeShieldLogo } from '../components/OakridgeShieldLogo';
import { StudentAvatar } from '../components/StudentAvatar';
import { SupabasePermissionBanner } from '../components/SupabasePermissionBanner';
import { useAttendance } from '../context/AttendanceContext';
import { detectFaceAndPose, getHumanInstance } from '../lib/faceAi';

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
  const { gateMode, setGateMode, currentTime, lastScan, matchAndLogFace } = useAttendance();

  const [scanFlash, setScanFlash] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('requesting');
  const [recognitionStatus, setRecognitionStatus] = useState<string>('Initializing 3D Face AI...');
  const [recognitionError, setRecognitionError] = useState<string | null>(null);

  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const isScanningRef = useRef(false);

  const isMorning = gateMode === 'morning';

  const handleVideoElement = useCallback((el: HTMLVideoElement | null) => {
    videoElRef.current = el;
  }, []);

  // Preload Human models on mount
  useEffect(() => {
    let mounted = true;
    getHumanInstance()
      .then(() => {
        if (mounted) {
          setRecognitionStatus('Ready — scanning every 1.5s');
        }
      })
      .catch(() => {
        if (mounted) {
          setRecognitionError('Failed to load 3D Face AI models.');
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Live 1.5s recognition loop while camera is ON and active
  useEffect(() => {
    if (!cameraEnabled || cameraStatus !== 'active') {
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
          setRecognitionStatus('Scanning for face...');
          return;
        }

        setRecognitionStatus('Face detected — verifying...');
        const matchResult = await matchAndLogFace(pose.embedding);
        if (cancelled) return;

        if (matchResult.matched && matchResult.cooldownSkipped) {
          setRecognitionStatus('Verified recently (10s cooldown)');
        } else if (matchResult.matched && matchResult.scanEvent) {
          setScanFlash(true);
          window.setTimeout(() => setScanFlash(false), 600);
          setRecognitionStatus(
            `Matched ${matchResult.scanEvent.studentName} (${Math.round((matchResult.confidence ?? 0.9) * 100)}%)`,
          );
        } else {
          setRecognitionStatus('Unrecognized face — please enroll');
        }
        setRecognitionError(null);
      } catch (err) {
        if (!cancelled) {
          setRecognitionError(
            err instanceof Error ? err.message : 'Face matching error occurred.',
          );
        }
      } finally {
        isScanningRef.current = false;
      }
    };

    const intervalId = window.setInterval(runCheck, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [cameraEnabled, cameraStatus, matchAndLogFace]);

  return (
    <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-md">
      {/* Top Bar: School Logo & Name + Live Digital Clock + Full-Width Mode Toggle Pill */}
      <header className="flex flex-col gap-gutter-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md shadow-sm">
        <div className="flex items-center justify-between gap-gutter-sm">
          {/* Left: School Logo & Name */}
          <div className="flex items-center gap-gutter-sm min-w-0">
            <OakridgeShieldLogo />
            <div className="flex flex-col min-w-0">
              <span className="font-body text-body-lg text-light-on-surface leading-tight truncate">
                Oakridge Academy
              </span>
              <span className="font-label text-label-md text-light-on-surface-variant">
                North Gate
              </span>
            </div>
          </div>

          {/* Right: Live Digital Clock */}
          <div className="flex flex-col items-end shrink-0">
            <time
              dateTime={currentTime.toISOString()}
              className="font-display text-display-md-mobile text-light-on-surface tabular-nums tracking-tight"
            >
              {formatLiveClock(currentTime)}
            </time>
            <span className="font-label text-label-md text-light-on-surface-variant">
              {formatShortDate(currentTime)}
            </span>
          </div>
        </div>

        {/* Mode Toggle Pill */}
        <div
          role="group"
          aria-label="Gate attendance mode"
          className="grid grid-cols-2 items-center p-gutter-xs rounded-full bg-light-surface-container-low border border-light-outline-variant gap-gutter-xs"
        >
          <button
            type="button"
            aria-pressed={isMorning}
            onClick={() => setGateMode('morning')}
            className={`inline-flex items-center justify-center gap-gutter-xs rounded-full px-gutter-sm py-gutter-sm font-label text-label-md transition-colors duration-150 ease-out min-h-[40px] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
              isMorning
                ? 'bg-light-primary text-light-on-primary shadow-sm'
                : 'bg-transparent text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              wb_twilight
            </span>
            <span>Morning Entry</span>
          </button>

          <button
            type="button"
            aria-pressed={!isMorning}
            onClick={() => setGateMode('afternoon')}
            className={`inline-flex items-center justify-center gap-gutter-xs rounded-full px-gutter-sm py-gutter-sm font-label text-label-md transition-colors duration-150 ease-out min-h-[40px] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber ${
              !isMorning
                ? 'bg-amber text-on-amber shadow-sm'
                : 'bg-transparent text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              wb_sunny
            </span>
            <span>Afternoon Exit</span>
          </button>
        </div>
      </header>

      {/* Main Portrait Live Camera Viewfinder */}
      <div className="relative w-full min-h-[480px] aspect-[3/4] rounded-lg overflow-hidden border border-light-outline-variant bg-light-surface-container-low shadow-lg">
        <CameraFeedVisual
          alt="Live gate webcam feed"
          enabled={cameraEnabled}
          onEnableRequest={() => setCameraEnabled(true)}
          onVideoElement={handleVideoElement}
          onStatusChange={setCameraStatus}
        />

        {/* Top-left live feed status pill */}
        <div className="absolute top-gutter-md left-gutter-md z-20 inline-flex items-center gap-gutter-sm rounded-full bg-light-inverse-surface/85 text-light-inverse-on-surface px-gutter-md py-gutter-xs pointer-events-none">
          <span
            role="status"
            aria-label={cameraEnabled ? 'Camera active' : 'Camera off'}
            className={`inline-block w-2.5 h-2.5 rounded-full ${
              cameraEnabled ? 'bg-success' : 'bg-light-outline'
            }`}
          />
          <span className="font-label text-label-md text-light-inverse-on-surface">
            {cameraEnabled ? 'LIVE · CAMERA 01' : 'OFF · CAMERA 01'}
          </span>
        </div>

        {/* Top-right Camera On/Off Toggle Pill */}
        <button
          type="button"
          aria-pressed={cameraEnabled}
          aria-label={cameraEnabled ? 'Turn camera off' : 'Turn camera on'}
          onClick={() => setCameraEnabled((prev) => !prev)}
          className={`absolute top-gutter-md right-gutter-md z-20 inline-flex items-center gap-gutter-xs rounded-full px-gutter-md py-gutter-xs font-label text-label-md shadow-sm transition-colors duration-150 ease-out min-h-[34px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
            cameraEnabled
              ? 'bg-light-inverse-surface/85 text-light-inverse-on-surface hover:bg-light-inverse-surface'
              : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low'
          }`}
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
            {cameraEnabled ? 'videocam' : 'videocam_off'}
          </span>
          <span>{cameraEnabled ? 'Camera On' : 'Camera Off'}</span>
        </button>

        {/* Center Face ID Style Glowing Alignment Ring */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
          <div
            className={`relative w-52 h-52 rounded-full border-2 flex items-center justify-center transition-all duration-150 ease-out ${
              !cameraEnabled
                ? 'border-light-outline-variant/70'
                : isMorning
                  ? 'border-light-primary/80 face-ring-glow-blue'
                  : 'border-amber/80 face-ring-glow-amber'
            } ${scanFlash ? 'scale-105' : ''}`}
          >
            <div className="w-44 h-44 rounded-full border border-dashed border-light-surface-bright/60" />
          </div>
        </div>

        {/* Bottom-center live recognition status pill */}
        {cameraEnabled && cameraStatus === 'active' && (
          <div className="absolute bottom-gutter-md left-1/2 -translate-x-1/2 z-20 pointer-events-none">
            <span className="inline-flex items-center rounded-full bg-light-inverse-surface/85 text-light-inverse-on-surface px-gutter-md py-gutter-xs font-label text-[11px] whitespace-nowrap">
              {recognitionStatus}
            </span>
          </div>
        )}
      </div>

      {/* Bottom Area: Pinned Confirmation Card */}
      <section aria-label="Attendance confirmation" className="w-full shrink-0 flex flex-col gap-gutter-sm">
        <SupabasePermissionBanner />

        {recognitionError && (
          <div
            role="alert"
            className="rounded-md bg-light-error-container text-light-on-error-container px-gutter-md py-gutter-sm font-body text-body-md"
          >
            {recognitionError}
          </div>
        )}

        <article className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant shadow-lg p-gutter-md flex flex-col gap-gutter-md">
          {lastScan ? (
            <>
              <div className="flex items-center gap-gutter-md">
                <StudentAvatar
                  name={lastScan.studentName}
                  avatarUrl={lastScan.avatarUrl}
                  sizeClass="w-14 h-14"
                  borderClass="border-2 border-light-outline-variant"
                />

                <div className="flex flex-col gap-gutter-xs min-w-0">
                  <h2 className="font-title text-title-lg text-light-on-surface leading-tight truncate">
                    {lastScan.studentName}
                  </h2>
                  <p className="font-body text-body-md text-light-on-surface-variant truncate">
                    {lastScan.gradeHomeroom}
                  </p>
                </div>
              </div>

              <div>
                <span
                  role="status"
                  className={`w-full inline-flex items-center justify-center gap-gutter-sm rounded-full px-gutter-md py-gutter-sm font-label text-label-lg tabular-nums ${
                    lastScan.mode === 'morning'
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-amber-container text-on-amber-container'
                  }`}
                >
                  <span
                    className="material-symbols-outlined material-symbols-filled text-[18px]"
                    aria-hidden="true"
                  >
                    check_circle
                  </span>
                  <span>{lastScan.statusLabel}</span>
                </span>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-gutter-md">
              <div className="w-14 h-14 rounded-full bg-light-primary-container text-light-on-primary-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                  center_focus_strong
                </span>
              </div>
              <div className="flex flex-col gap-gutter-xs min-w-0">
                <h2 className="font-title text-title-lg text-light-on-surface leading-tight">
                  Ready for Scan
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {isMorning
                    ? 'Look into the camera for Morning Entry'
                    : 'Look into the camera for Afternoon Exit'}
                </p>
              </div>
            </div>
          )}
        </article>
      </section>
    </div>
  );
};
