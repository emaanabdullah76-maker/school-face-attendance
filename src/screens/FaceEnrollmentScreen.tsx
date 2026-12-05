import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CameraFeedVisual, CameraStatus } from '../components/CameraFeedVisual';
import { SupabasePermissionBanner } from '../components/SupabasePermissionBanner';
import { useAttendance } from '../context/AttendanceContext';
import { detectFaceAndPose, getHumanInstance } from '../lib/faceAi';
import { AngleState } from '../types/attendance';

interface AngleConfig {
  key: 'front' | 'left' | 'right' | 'up' | 'down';
  label: string;
  instruction: string;
  tilt: { rotateY: number; rotateX: number };
  matchesPose: (yaw: number, pitch: number) => boolean;
}

const ANGLES: AngleConfig[] = [
  {
    key: 'front',
    label: 'Front',
    instruction: 'Look straight into the camera',
    tilt: { rotateY: 0, rotateX: 0 },
    matchesPose: (yaw, pitch) => Math.abs(yaw) <= 10 && Math.abs(pitch) <= 10,
  },
  {
    key: 'left',
    label: 'Left',
    instruction: 'Slowly turn your head to the left',
    tilt: { rotateY: -12, rotateX: 0 },
    matchesPose: (yaw) => yaw <= -12,
  },
  {
    key: 'right',
    label: 'Right',
    instruction: 'Slowly turn your head to the right',
    tilt: { rotateY: 12, rotateX: 0 },
    matchesPose: (yaw) => yaw >= 12,
  },
  {
    key: 'up',
    label: 'Up',
    instruction: 'Tilt your chin slightly up',
    tilt: { rotateY: 0, rotateX: 10 },
    matchesPose: (_yaw, pitch) => pitch <= -10,
  },
  {
    key: 'down',
    label: 'Down',
    instruction: 'Tilt your chin slightly down',
    tilt: { rotateY: 0, rotateX: -10 },
    matchesPose: (_yaw, pitch) => pitch >= 10,
  },
];

const SEGMENT_OFFSETS = [0, -133.2, -266.4, -399.6, -532.8];

export const FaceEnrollmentScreen: React.FC = () => {
  const {
    navigateTo,
    previousScreen,
    enrollStudent,
    dbConnectionStatus,
    runDbConnectionTest,
  } = useAttendance();

  const [angleStates, setAngleStates] = useState<AngleState[]>([
    'active',
    'pending',
    'pending',
    'pending',
    'pending',
  ]);
  const [capturedEmbeddings, setCapturedEmbeddings] = useState<(number[] | null)[]>([
    null,
    null,
    null,
    null,
    null,
  ]);
  const [isScanning3D, setIsScanning3D] = useState(false);
  const [modelReady, setModelReady] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('requesting');
  const [livePose, setLivePose] = useState<{ yaw: number; pitch: number } | null>(null);
  const [scanStatusText, setScanStatusText] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [gradeSection, setGradeSection] = useState('10-204');
  const [isSaving, setIsSaving] = useState(false);
  const [savedStudentId, setSavedStudentId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const isDetectingRef = useRef(false);
  const activeIdxRef = useRef<number>(0);

  const doneCount = angleStates.filter((s) => s === 'done').length;
  const activeIdx = angleStates.indexOf('active');
  activeIdxRef.current = activeIdx;

  const instructionText =
    doneCount === 5
      ? '3D face capture complete'
      : activeIdx !== -1
        ? ANGLES[activeIdx].instruction
        : 'Press Start 3D Scan to begin';

  const currentTilt =
    activeIdx !== -1 ? ANGLES[activeIdx].tilt : { rotateY: 0, rotateX: 0 };

  const handleVideoElement = useCallback((el: HTMLVideoElement | null) => {
    videoElRef.current = el;
  }, []);

  // Warm up Human 3D Face AI models
  useEffect(() => {
    let mounted = true;
    getHumanInstance()
      .then(() => {
        if (mounted) setModelReady(true);
      })
      .catch(() => {
        if (mounted) {
          setScanStatusText('Unable to load 3D face detection models.');
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Continuous live webcam pose & 1024-D embedding capture loop during Start 3D Scan
  useEffect(() => {
    if (!isScanning3D || !cameraEnabled || cameraStatus !== 'active') {
      return;
    }

    let cancelled = false;
    setScanStatusText(modelReady ? 'Tracking 3D head pose...' : 'Loading 3D Face AI models...');

    const intervalId = window.setInterval(async () => {
      if (cancelled || isDetectingRef.current) return;
      const video = videoElRef.current;
      const currIdx = activeIdxRef.current;
      if (!video || currIdx === -1) return;

      isDetectingRef.current = true;
      try {
        const pose = await detectFaceAndPose(video);
        if (cancelled) return;

        if (!modelReady) setModelReady(true);

        if (!pose) {
          setLivePose(null);
          setScanStatusText('Position your face inside the circle');
          return;
        }

        setLivePose({ yaw: pose.yaw, pitch: pose.pitch });
        const targetAngle = ANGLES[currIdx];

        if (targetAngle.matchesPose(pose.yaw, pose.pitch)) {
          // Capture real 1024-D embedding for this angle
          setCapturedEmbeddings((prev) => {
            const next = [...prev];
            next[currIdx] = pose.embedding;
            return next;
          });

          setAngleStates((prev) => {
            const next = [...prev];
            next[currIdx] = 'done';
            const nextPending = next.indexOf('pending');
            if (nextPending !== -1) {
              next[nextPending] = 'active';
            } else {
              setIsScanning3D(false);
              setScanStatusText('All 5 3D face angles captured');
            }
            return next;
          });
        } else {
          setScanStatusText(
            `Yaw ${pose.yaw > 0 ? '+' : ''}${pose.yaw}° · Pitch ${pose.pitch > 0 ? '+' : ''}${pose.pitch}°`,
          );
        }
      } catch {
        if (!cancelled) {
          setScanStatusText('Waiting for clear face frame...');
        }
      } finally {
        isDetectingRef.current = false;
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [isScanning3D, cameraEnabled, cameraStatus, modelReady]);

  const handleStart3DScan = () => {
    setSavedStudentId(null);
    setFormError(null);
    if (isScanning3D) {
      setIsScanning3D(false);
      setScanStatusText('3D scan paused');
      return;
    }
    if (!cameraEnabled) {
      setCameraEnabled(true);
    }
    if (doneCount === 5) {
      setCapturedEmbeddings([null, null, null, null, null]);
      setAngleStates(['active', 'pending', 'pending', 'pending', 'pending']);
    } else if (activeIdx === -1) {
      const firstPending = angleStates.indexOf('pending');
      if (firstPending !== -1) {
        setAngleStates((prev) => prev.map((s, i) => (i === firstPending ? 'active' : s)));
      }
    }
    setIsScanning3D(true);
  };

  const handleAngleClick = (idx: number) => {
    setSavedStudentId(null);
    setFormError(null);
    setAngleStates((prev) => {
      const next = [...prev];
      const prevActive = next.indexOf('active');
      if (prevActive !== -1 && prevActive !== idx) {
        next[prevActive] = capturedEmbeddings[prevActive] ? 'done' : 'pending';
      }
      next[idx] = 'active';
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !studentCode.trim()) {
      setFormError('Please enter both student full name and student ID.');
      return;
    }

    const missingAngles = ANGLES.filter((_, idx) => !capturedEmbeddings[idx]).map((a) => a.label);
    if (missingAngles.length > 0) {
      setFormError(
        `Capture all 5 angles first (missing: ${missingAngles.join(', ')}). Click "Start 3D Scan" above.`,
      );
      return;
    }

    setFormError(null);
    setIsSaving(true);
    setIsScanning3D(false);

    try {
      const embeddings = ANGLES.map((angle, idx) => ({
        angle: angle.key,
        embedding: capturedEmbeddings[idx]!,
      }));

      const enrolled = await enrollStudent({
        name: fullName,
        studentCode,
        gradeSectionValue: gradeSection,
        embeddings,
      });
      setSavedStudentId(enrolled.id);
    } catch (err) {
      console.error('[EnrollScreen] Save Student Profile failed:', err);
      setFormError(
        err instanceof Error ? err.message : 'Failed to save student profile to Supabase.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetForNewStudent = () => {
    setIsScanning3D(false);
    setFullName('');
    setStudentCode('');
    setGradeSection('10-204');
    setCapturedEmbeddings([null, null, null, null, null]);
    setAngleStates(['active', 'pending', 'pending', 'pending', 'pending']);
    setSavedStudentId(null);
    setFormError(null);
    setLivePose(null);
    setScanStatusText(null);
  };

  return (
    <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-md">
      {/* Top: Compact Page Header */}
      <header className="flex items-center justify-between gap-gutter-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-gutter-md py-gutter-sm shadow-sm">
        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            aria-label="Back to gate kiosk"
            onClick={() => navigateTo(previousScreen === 'enroll' ? 'kiosk' : previousScreen)}
            className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low text-light-on-surface transition-colors duration-150 ease-out hover:bg-light-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">arrow_back</span>
          </button>
          <div className="flex flex-col">
            <h1 className="font-title text-title-lg text-light-on-surface leading-tight">
              Enroll Student
            </h1>
            <span className="font-label text-label-md text-light-on-surface-variant">
              3D Face Profile Setup
            </span>
          </div>
        </div>

        <span className="inline-flex items-center rounded-full bg-light-primary-container text-light-on-primary-container px-gutter-sm py-gutter-xs font-label text-label-md tabular-nums shrink-0">
          {doneCount} / 5 Done
        </span>
      </header>

      <SupabasePermissionBanner />

      {/* Upper Section: Circular Camera Preview + 5-Segment Progress Ring + Instruction Pill + 5 Angle Badges */}
      <section
        aria-label="3D Face Capture"
        className="relative flex flex-col items-center gap-gutter-md bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md pt-14 shadow-sm"
      >
        {/* Top-right Camera On/Off Toggle Pill */}
        <button
          type="button"
          aria-pressed={cameraEnabled}
          aria-label={cameraEnabled ? 'Turn camera off' : 'Turn camera on'}
          onClick={() => {
            setCameraEnabled((prev) => {
              if (prev) setIsScanning3D(false);
              return !prev;
            });
          }}
          className={`absolute top-gutter-md right-gutter-md z-20 inline-flex items-center gap-gutter-xs rounded-full px-gutter-md py-gutter-xs font-label text-label-md transition-colors duration-150 ease-out min-h-[34px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
            cameraEnabled
              ? 'bg-light-surface-container-low border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container'
              : 'bg-light-primary-container text-light-on-primary-container hover:opacity-90'
          }`}
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
            {cameraEnabled ? 'videocam' : 'videocam_off'}
          </span>
          <span>{cameraEnabled ? 'Camera On' : 'Camera Off'}</span>
        </button>

        {/* Face ID Style Circular Preview with 5-Segment SVG Ring */}
        <div className="relative w-56 h-56 flex items-center justify-center">
          <svg
            className="absolute inset-0 w-full h-full -rotate-90"
            viewBox="0 0 240 240"
            aria-hidden="true"
          >
            {angleStates.map((st, idx) => {
              const strokeColor =
                st === 'done' ? '#15803D' : st === 'active' ? '#2563EB' : '#CBD5E1';
              return (
                <circle
                  key={ANGLES[idx].label}
                  cx="120"
                  cy="120"
                  r="106"
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray="116 550.02"
                  strokeDashoffset={SEGMENT_OFFSETS[idx]}
                  className={st === 'active' ? 'segment-active' : undefined}
                />
              );
            })}
          </svg>

          <div className="relative w-44 h-44 rounded-full overflow-hidden border-2 border-light-outline-variant bg-light-surface-container-low shadow-inner">
            <CameraFeedVisual
              alt="3D face enrollment live webcam preview"
              enabled={cameraEnabled}
              onEnableRequest={() => setCameraEnabled(true)}
              onVideoElement={handleVideoElement}
              onStatusChange={setCameraStatus}
              tiltAngle={currentTilt}
              compact
            />
          </div>
        </div>

        {/* Instruction Pill + Live Pose Feedback */}
        <div className="flex flex-col items-center gap-gutter-xs">
          <div className="inline-flex items-center gap-gutter-xs rounded-full bg-light-primary-container text-light-on-primary-container px-gutter-md py-gutter-xs">
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              face_retouching_natural
            </span>
            <span className="font-label text-label-md">{instructionText}</span>
          </div>

          {(scanStatusText || livePose) && (
            <span className="font-label text-[11px] text-light-on-surface-variant tabular-nums">
              {scanStatusText ||
                `Yaw ${livePose!.yaw > 0 ? '+' : ''}${livePose!.yaw}° · Pitch ${livePose!.pitch > 0 ? '+' : ''}${livePose!.pitch}°`}
            </span>
          )}
        </div>

        {/* Start 3D Scan Action Button */}
        <button
          type="button"
          onClick={handleStart3DScan}
          className={`w-full inline-flex items-center justify-center gap-gutter-sm rounded-full px-gutter-md py-gutter-sm font-label text-label-lg transition-colors duration-150 ease-out min-h-[42px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
            isScanning3D
              ? 'bg-amber text-on-amber shadow-sm'
              : doneCount === 5
                ? 'bg-success-container text-on-success-container hover:opacity-90'
                : 'bg-light-primary text-light-on-primary shadow-sm hover:opacity-90'
          }`}
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            {isScanning3D ? 'pause_circle' : doneCount === 5 ? 'replay' : '3d_rotation'}
          </span>
          <span>
            {isScanning3D
              ? 'Scanning Live 3D Pose...'
              : doneCount === 5
                ? 'Restart 3D Scan'
                : 'Start 3D Scan'}
          </span>
        </button>

        {/* 5 Compact Angle Indicator Badges */}
        <div
          className="grid grid-cols-5 gap-gutter-xs w-full"
          role="group"
          aria-label="Head angle capture progress"
        >
          {ANGLES.map((angle, idx) => {
            const st = angleStates[idx];
            const isDone = st === 'done';
            const isActive = st === 'active';

            return (
              <button
                key={angle.label}
                type="button"
                onClick={() => handleAngleClick(idx)}
                className={`inline-flex items-center justify-center gap-gutter-xs rounded-full py-gutter-xs px-gutter-xs font-label text-label-md transition-colors duration-150 ease-out min-h-[36px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                  isDone
                    ? 'bg-success-container text-on-success-container'
                    : isActive
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <span
                  className={`material-symbols-outlined text-[14px] ${
                    isDone ? 'material-symbols-filled' : ''
                  }`}
                  aria-hidden="true"
                >
                  {isDone
                    ? 'check_circle'
                    : isActive
                      ? 'radio_button_checked'
                      : 'radio_button_unchecked'}
                </span>
                <span>{angle.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Lower Section: Student Details Form Card */}
      <section aria-label="Student Details" className="flex-1 flex flex-col">
        <form
          onSubmit={handleSubmit}
          className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant shadow-sm p-gutter-md flex flex-col gap-gutter-md"
        >
          <div className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-title text-title-lg text-light-on-surface">Student Details</h2>
            <button
              type="button"
              onClick={handleResetForNewStudent}
              className="font-label text-label-md text-light-primary hover:underline whitespace-nowrap"
            >
              New Student
            </button>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-md bg-light-error-container text-light-on-error-container px-gutter-md py-gutter-sm font-body text-body-md"
            >
              {formError}
            </div>
          )}

          <div className="flex flex-col gap-gutter-md">
            {/* Full Name */}
            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="full-name"
                className="font-label text-label-md text-light-on-surface"
              >
                Full Name
              </label>
              <input
                id="full-name"
                type="text"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  setSavedStudentId(null);
                }}
                placeholder="Enter student full name"
                className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20 min-h-[42px]"
              />
            </div>

            {/* Student ID */}
            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="student-id"
                className="font-label text-label-md text-light-on-surface"
              >
                Student ID
              </label>
              <input
                id="student-id"
                type="text"
                value={studentCode}
                onChange={(e) => {
                  setStudentCode(e.target.value);
                  setSavedStudentId(null);
                }}
                placeholder="e.g. OAK-2026-1042"
                className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface tabular-nums placeholder:text-light-outline focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20 min-h-[42px]"
              />
            </div>

            {/* Grade / Section Dropdown */}
            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="grade-section"
                className="font-label text-label-md text-light-on-surface"
              >
                Grade / Section
              </label>
              <select
                id="grade-section"
                value={gradeSection}
                onChange={(e) => {
                  setGradeSection(e.target.value);
                  setSavedStudentId(null);
                }}
                className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20 min-h-[42px]"
              >
                <option value="10-204">Grade 10 · Section A (Room 204)</option>
                <option value="10-206">Grade 10 · Section B (Room 206)</option>
                <option value="9-102">Grade 9 · Section B (Room 102)</option>
                <option value="11-305">Grade 11 · Section A (Room 305)</option>
                <option value="12-401">Grade 12 · Section C (Room 401)</option>
              </select>
            </div>
          </div>

          <footer className="pt-gutter-xs flex flex-col gap-gutter-sm">
            <button
              type="submit"
              disabled={isSaving}
              className={`w-full inline-flex items-center justify-center gap-gutter-sm rounded-full px-gutter-lg py-gutter-sm font-label text-label-lg shadow-sm transition-colors duration-150 ease-out min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 active:scale-[0.99] disabled:opacity-60 ${
                savedStudentId
                  ? 'bg-success text-on-success'
                  : 'bg-light-primary text-light-on-primary hover:opacity-90'
              }`}
            >
              {savedStudentId && (
                <span
                  className="material-symbols-outlined material-symbols-filled text-[18px]"
                  aria-hidden="true"
                >
                  check_circle
                </span>
              )}
              <span>
                {isSaving
                  ? 'Saving Profile...'
                  : savedStudentId
                    ? 'Profile Saved'
                    : 'Save Student Profile'}
              </span>
            </button>

            {savedStudentId && (
              <button
                type="button"
                onClick={() => navigateTo('kiosk')}
                className="w-full inline-flex items-center justify-center gap-gutter-xs rounded-full border border-light-outline-variant bg-light-surface-container-low text-light-on-surface px-gutter-md py-gutter-sm font-label text-label-md hover:bg-light-surface-container transition-colors min-h-[40px]"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  center_focus_strong
                </span>
                <span>Open Gate Kiosk Scanner</span>
              </button>
            )}

            <div className="pt-gutter-sm mt-gutter-xs border-t border-light-outline-variant/60 flex items-center justify-between gap-gutter-sm">
              <span
                className={`font-label text-[12px] truncate ${
                  dbConnectionStatus.ok === true
                    ? 'text-success'
                    : dbConnectionStatus.ok === false
                      ? 'text-light-error'
                      : 'text-light-on-surface-variant'
                }`}
                title={dbConnectionStatus.message}
              >
                {dbConnectionStatus.message}
              </span>
              <button
                type="button"
                disabled={dbConnectionStatus.checking}
                onClick={() => runDbConnectionTest()}
                className="inline-flex items-center gap-1 rounded-full border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1 font-label text-[12px] text-light-on-surface hover:bg-light-surface-container transition-colors shrink-0 disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                  database
                </span>
                <span>{dbConnectionStatus.checking ? 'Testing...' : 'Test DB Connection'}</span>
              </button>
            </div>
          </footer>
        </form>
      </section>
    </div>
  );
};
