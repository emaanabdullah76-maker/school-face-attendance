import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AdminLockScreen } from '../components/AdminLockScreen';
import { CameraFeedVisual, CameraStatus } from '../components/CameraFeedVisual';
import { SupabasePermissionBanner } from '../components/SupabasePermissionBanner';
import { useAttendance } from '../context/AttendanceContext';
import { announceEnrollmentStep, unlockAudioEngine } from '../lib/audioFeedback';
import { findDuplicateFaceInSupabase } from '../lib/attendanceService';
import { extractErrorMessage } from '../lib/authClient';
import {
  averageNormalizedEmbeddings,
  detectFaceAndPose,
  getHumanInstance,
} from '../lib/faceAi';
import { AngleState } from '../types/attendance';

interface AngleConfig {
  key: 'front' | 'left' | 'right' | 'up' | 'down';
  label: string;
  voicePrompt: string;
  instruction: string;
  tilt: { rotateY: number; rotateX: number };
  matchesPose: (yaw: number, pitch: number) => boolean;
}

const ANGLES: AngleConfig[] = [
  {
    key: 'front',
    label: 'Front',
    voicePrompt: 'Look straight',
    instruction: 'Look straight into the camera',
    tilt: { rotateY: 0, rotateX: 0 },
    matchesPose: (yaw, pitch) => Math.abs(yaw) <= 10 && Math.abs(pitch) <= 10,
  },
  {
    key: 'left',
    label: 'Left',
    voicePrompt: 'Turn left',
    instruction: 'Slowly turn your head to the left',
    tilt: { rotateY: -12, rotateX: 0 },
    matchesPose: (yaw) => yaw <= -12,
  },
  {
    key: 'right',
    label: 'Right',
    voicePrompt: 'Turn right',
    instruction: 'Slowly turn your head to the right',
    tilt: { rotateY: 12, rotateX: 0 },
    matchesPose: (yaw) => yaw >= 12,
  },
  {
    key: 'up',
    label: 'Up',
    voicePrompt: 'Look up',
    instruction: 'Tilt your chin slightly up',
    tilt: { rotateY: 0, rotateX: 10 },
    matchesPose: (_yaw, pitch) => pitch <= -10,
  },
  {
    key: 'down',
    label: 'Down',
    voicePrompt: 'Look down',
    instruction: 'Tilt your chin slightly down',
    tilt: { rotateY: 0, rotateX: -10 },
    matchesPose: (_yaw, pitch) => pitch >= 10,
  },
];

const SEGMENT_OFFSETS = [0, -133.2, -266.4, -399.6, -532.8];

export const FaceEnrollmentScreen: React.FC = () => {
  const {
    isAdmin,
    navigateTo,
    previousScreen,
    enrollmentPrefill,
    clearEnrollmentPrefill,
    enrollStudent,
    classes,
    dbConnectionStatus,
    runDbConnectionTest,
    aiModelReady,
    aiModelError,
    isMuted,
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
  const [activeAngleProgress, setActiveAngleProgress] = useState<number>(0);

  const [fullName, setFullName] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [gradeSection, setGradeSection] = useState<string>(
    classes[0]?.label ?? 'Grade 10 · Section A',
  );
  const [isSaving, setIsSaving] = useState(false);
  const [savedStudentId, setSavedStudentId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [duplicateFaceError, setDuplicateFaceError] = useState<string | null>(null);

  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const isDetectingRef = useRef(false);
  const activeIdxRef = useRef<number>(0);
  const angleStatesRef = useRef<AngleState[]>(angleStates);
  const studentCodeRef = useRef<string>(studentCode);
  const isMutedRef = useRef(isMuted);
  const angleSamplesRef = useRef<{
    angleIdx: number;
    firstFrameAt: number;
    samples: Array<{ embedding: number[]; quality: number }>;
  } | null>(null);

  angleStatesRef.current = angleStates;
  studentCodeRef.current = studentCode;
  isMutedRef.current = isMuted;

  useEffect(() => {
    if (enrollmentPrefill) {
      setFullName(enrollmentPrefill.fullName);
      setStudentCode(enrollmentPrefill.studentCode);
      setGradeSection(enrollmentPrefill.gradeSection || classes[0]?.label || 'Grade 10 · Section A');
      setSavedStudentId(null);
      setFormError(null);
      setDuplicateFaceError(null);
      clearEnrollmentPrefill();
    }
  }, [enrollmentPrefill, clearEnrollmentPrefill, classes]);

  useEffect(() => {
    if (!gradeSection && classes.length > 0) {
      setGradeSection(classes[0].label);
    }
  }, [classes, gradeSection]);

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

  useEffect(() => {
    if (!isScanning3D || !cameraEnabled || cameraStatus !== 'active') {
      angleSamplesRef.current = null;
      setActiveAngleProgress(0);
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
          angleSamplesRef.current = null;
          setActiveAngleProgress(0);
          setLivePose(null);
          setScanStatusText('Position your face inside the circle');
          return;
        }

        setLivePose({ yaw: pose.yaw, pitch: pose.pitch });

        // High-accuracy enrollment quality gate: boxScore >= 0.85, good size & centered inside ring
        const isHighConfidence =
          pose.boxScore >= 0.85 &&
          pose.faceScore >= 0.6 &&
          pose.boxWidth >= 90 &&
          pose.boxHeight >= 90 &&
          pose.boxRatio >= 0.16;

        if (!isHighConfidence) {
          angleSamplesRef.current = null;
          setActiveAngleProgress(0);
          setScanStatusText('Move closer & keep face clearly lit');
          return;
        }

        const isCenteredInRing =
          Math.abs(pose.centerX - 0.5) <= 0.18 && Math.abs(pose.centerY - 0.5) <= 0.18;

        if (!isCenteredInRing) {
          angleSamplesRef.current = null;
          setActiveAngleProgress(0);
          setScanStatusText('Center your face inside the circle');
          return;
        }

        const targetAngle = ANGLES[currIdx];

        if (targetAngle.matchesPose(pose.yaw, pose.pitch)) {
          const nowMs = Date.now();
          let bucket = angleSamplesRef.current;
          if (!bucket || bucket.angleIdx !== currIdx) {
            bucket = { angleIdx: currIdx, firstFrameAt: nowMs, samples: [] };
            angleSamplesRef.current = bucket;
          }

          const quality = pose.boxScore * 0.5 + pose.faceScore * 0.5;
          bucket.samples.push({ embedding: pose.embedding, quality });

          const elapsedMs = nowMs - bucket.firstFrameAt;
          if (bucket.samples.length < 3 || elapsedMs < 700) {
            const holdProgress = Math.min(
              0.94,
              Math.max(0.18, Math.min(elapsedMs / 700, bucket.samples.length / 4)),
            );
            setActiveAngleProgress(holdProgress);
            setScanStatusText(
              `Hold ${targetAngle.label} steady... ${Math.round(holdProgress * 100)}%`,
            );
            return;
          }

          setActiveAngleProgress(1);

          // Compute noise-free normalized average across the captured steady frames
          const averagedEmbedding = averageNormalizedEmbeddings(
            bucket.samples.map((s) => s.embedding),
          );
          const finalEmbedding =
            averagedEmbedding.length > 0
              ? averagedEmbedding
              : [...bucket.samples].sort((a, b) => b.quality - a.quality)[0].embedding;

          angleSamplesRef.current = null;

          if (targetAngle.key === 'front') {
            setScanStatusText('Verifying face uniqueness...');
            try {
              const duplicateFace = await findDuplicateFaceInSupabase({
                embedding: finalEmbedding,
                excludeStudentCode: studentCodeRef.current,
                threshold: 0.65,
              });
              if (cancelled) return;
              if (duplicateFace) {
                const dupMessage = `This face is already registered to ${duplicateFace.fullName} (ID: ${duplicateFace.studentCode}).`;
                setIsScanning3D(false);
                setActiveAngleProgress(0);
                setScanStatusText('Duplicate face detected');
                setDuplicateFaceError(dupMessage);
                setFormError(dupMessage);
                return;
              }
            } catch {
              if (cancelled) return;
            }
          }

          setDuplicateFaceError(null);
          setCapturedEmbeddings((prev) => {
            const next = [...prev];
            next[currIdx] = finalEmbedding;
            return next;
          });

          const nextStates = [...angleStatesRef.current];
          nextStates[currIdx] = 'done';
          const nextPending = nextStates.indexOf('pending');
          setActiveAngleProgress(0);
          if (nextPending !== -1) {
            nextStates[nextPending] = 'active';
            setAngleStates(nextStates);
            announceEnrollmentStep({
              phrase: ANGLES[nextPending].voicePrompt,
              muted: isMutedRef.current,
              playChime: true,
            });
          } else {
            setAngleStates(nextStates);
            setIsScanning3D(false);
            setScanStatusText('All 5 3D face angles captured');
            announceEnrollmentStep({
              phrase: 'Enrollment complete',
              isComplete: true,
              muted: isMutedRef.current,
              playChime: true,
            });
          }
        } else {
          angleSamplesRef.current = null;
          setActiveAngleProgress(0);
          setScanStatusText(
            `Yaw ${pose.yaw > 0 ? '+' : ''}${pose.yaw}° · Pitch ${pose.pitch > 0 ? '+' : ''}${pose.pitch}°`,
          );
        }
      } catch {
        if (!cancelled) {
          setActiveAngleProgress(0);
          setScanStatusText('Waiting for clear face frame...');
        }
      } finally {
        isDetectingRef.current = false;
      }
    }, 235);

    return () => {
      cancelled = true;
      angleSamplesRef.current = null;
      setActiveAngleProgress(0);
      window.clearInterval(intervalId);
    };
  }, [isScanning3D, cameraEnabled, cameraStatus, modelReady]);

  const handleStart3DScan = () => {
    unlockAudioEngine();
    setSavedStudentId(null);
    setFormError(null);
    setDuplicateFaceError(null);

    if (isScanning3D) {
      setIsScanning3D(false);
      setActiveAngleProgress(0);
      setScanStatusText('3D scan paused');
      return;
    }

    if (!cameraEnabled) {
      setCameraEnabled(true);
    }

    let stepToAnnounce = activeIdx !== -1 ? activeIdx : 0;

    if (doneCount === 5) {
      setCapturedEmbeddings([null, null, null, null, null]);
      setAngleStates(['active', 'pending', 'pending', 'pending', 'pending']);
      stepToAnnounce = 0;
    } else if (activeIdx === -1) {
      const firstPending = angleStates.indexOf('pending');
      if (firstPending !== -1) {
        setAngleStates((prev) => prev.map((s, i) => (i === firstPending ? 'active' : s)));
        stepToAnnounce = firstPending;
      }
    }

    setActiveAngleProgress(0);
    setIsScanning3D(true);
    announceEnrollmentStep({
      phrase: ANGLES[stepToAnnounce].voicePrompt,
      muted: isMutedRef.current,
      playChime: true,
    });
  };

  const handleAngleClick = (idx: number) => {
    unlockAudioEngine();
    angleSamplesRef.current = null;
    setActiveAngleProgress(0);
    setSavedStudentId(null);
    setFormError(null);
    setDuplicateFaceError(null);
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
    unlockAudioEngine();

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
    setDuplicateFaceError(null);
    setIsSaving(true);
    setIsScanning3D(false);

    try {
      const frontEmbedding = capturedEmbeddings[0];
      if (frontEmbedding) {
        const duplicateFace = await findDuplicateFaceInSupabase({
          embedding: frontEmbedding,
          excludeStudentCode: studentCode,
          threshold: 0.65,
        });
        if (duplicateFace) {
          const dupMessage = `This face is already registered to ${duplicateFace.fullName} (ID: ${duplicateFace.studentCode}).`;
          setDuplicateFaceError(dupMessage);
          setFormError(dupMessage);
          return;
        }
      }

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
      const msg = extractErrorMessage(err, 'Failed to save student profile to Supabase.');
      if (msg.startsWith('This face is already registered to')) {
        setDuplicateFaceError(msg);
      }
      setFormError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetForNewStudent = () => {
    setIsScanning3D(false);
    setActiveAngleProgress(0);
    setFullName('');
    setStudentCode('');
    setGradeSection(classes[0]?.label ?? 'Grade 10 · Section A');
    setCapturedEmbeddings([null, null, null, null, null]);
    setAngleStates(['active', 'pending', 'pending', 'pending', 'pending']);
    setSavedStudentId(null);
    setFormError(null);
    setDuplicateFaceError(null);
    setLivePose(null);
    setScanStatusText(null);
  };

  if (!isAdmin) {
    return <AdminLockScreen />;
  }

  return (
    <div className="w-full max-w-lg mx-auto flex flex-col gap-4">
      {/* Compact Header */}
      <header className="flex items-center justify-between gap-3 bg-white border border-slate-200/90 rounded-2xl px-4 py-3 shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            aria-label={
              previousScreen === 'admin'
                ? 'Back to Admin Dashboard'
                : previousScreen === 'teacher'
                  ? 'Back to Teacher View'
                  : 'Back to Gate Kiosk'
            }
            onClick={() => navigateTo(previousScreen === 'enroll' ? 'kiosk' : previousScreen)}
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 active:scale-95 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0 shadow-xs"
          >
            <span className="material-symbols-outlined text-[18px]">arrow_back</span>
          </button>
          <div className="flex flex-col min-w-0">
            <h1 className="font-title text-lg sm:text-xl font-bold text-slate-950 leading-tight tracking-tight truncate">
              Enroll Student
            </h1>
            <span className="font-label text-xs text-slate-500">
              5-Angle 3D Face Registration
            </span>
          </div>
        </div>

        <span className="inline-flex items-center rounded-lg bg-blue-50 border border-blue-200/80 px-2.5 py-1 font-label text-xs font-semibold text-blue-700 tabular-nums shrink-0 whitespace-nowrap">
          {doneCount} / 5 Done
        </span>
      </header>

      <SupabasePermissionBanner />

      {/* 3D Face Capture Card */}
      <section
        aria-label="3D Face Capture"
        className="flex flex-col items-center gap-4 bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-sm"
      >
        <div className="w-full flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
          <span className="font-title text-sm sm:text-base font-bold text-slate-950 tracking-tight">
            Live 3D Face Preview
          </span>
          <button
            type="button"
            aria-pressed={cameraEnabled}
            aria-label={cameraEnabled ? 'Turn camera off' : 'Turn camera on'}
            onClick={() => {
              unlockAudioEngine();
              setCameraEnabled((prev) => {
                if (prev) setIsScanning3D(false);
                return !prev;
              });
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 h-8 font-label text-xs font-semibold tracking-tight transition-all duration-150 whitespace-nowrap shrink-0 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              cameraEnabled
                ? 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 shadow-xs'
                : 'bg-blue-600 border border-blue-700/80 text-white hover:bg-blue-700 shadow-xs'
            }`}
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              {cameraEnabled ? 'videocam' : 'videocam_off'}
            </span>
            <span>{cameraEnabled ? 'Cam On' : 'Cam Off'}</span>
          </button>
        </div>

        {/* Circular Preview + 5-Segment Progress Ring */}
        <div className="relative w-56 h-56 flex items-center justify-center">
          <svg
            className="absolute inset-0 w-full h-full -rotate-90"
            viewBox="0 0 240 240"
            aria-hidden="true"
          >
            {angleStates.map((st, idx) => {
              const strokeColor =
                st === 'done' ? '#16A34A' : st === 'active' ? '#2563EB' : '#CBD5E1';
              return (
                <React.Fragment key={ANGLES[idx].label}>
                  <circle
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
                  {st === 'active' && activeAngleProgress > 0 && (
                    <circle
                      cx="120"
                      cy="120"
                      r="106"
                      fill="none"
                      stroke="#16A34A"
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray={`${Math.max(4, 116 * activeAngleProgress)} 666.02`}
                      strokeDashoffset={SEGMENT_OFFSETS[idx]}
                      className="transition-[stroke-dasharray] duration-150 ease-out"
                    />
                  )}
                </React.Fragment>
              );
            })}
          </svg>

          <div className="relative w-44 h-44 rounded-full overflow-hidden border-2 border-slate-200 bg-slate-100 shadow-inner">
            <CameraFeedVisual
              alt="3D face enrollment live webcam preview"
              enabled={cameraEnabled}
              aiReady={modelReady || aiModelReady || Boolean(aiModelError)}
              onEnableRequest={() => {
                unlockAudioEngine();
                setCameraEnabled(true);
              }}
              onVideoElement={handleVideoElement}
              onStatusChange={setCameraStatus}
              tiltAngle={currentTilt}
              compact
            />
          </div>
        </div>

        {/* Instruction & Live Pose */}
        <div className="flex flex-col items-center gap-1 text-center w-full">
          <div className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-50 text-blue-800 border border-blue-200 px-4 py-2">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              face_retouching_natural
            </span>
            <span className="font-label text-sm font-semibold">{instructionText}</span>
          </div>

          {(scanStatusText || livePose) && (
            <span className="font-label text-xs text-slate-500 tabular-nums mt-0.5">
              {scanStatusText ||
                `Yaw ${livePose!.yaw > 0 ? '+' : ''}${livePose!.yaw}° · Pitch ${livePose!.pitch > 0 ? '+' : ''}${livePose!.pitch}°`}
            </span>
          )}

          {isScanning3D && activeAngleProgress > 0 && activeIdx !== -1 && (
            <div className="w-44 h-1.5 rounded-full bg-slate-100 overflow-hidden mt-1" aria-hidden="true">
              <div
                className="h-full rounded-full bg-emerald-600 transition-[width] duration-150 ease-out"
                style={{ width: `${Math.round(activeAngleProgress * 100)}%` }}
              />
            </div>
          )}
        </div>

        {duplicateFaceError && (
          <div
            role="alert"
            className="w-full rounded-xl bg-red-50 border border-red-200 text-red-800 px-3.5 py-2.5 font-body text-xs sm:text-sm flex items-start gap-2"
          >
            <span className="material-symbols-outlined text-[18px] text-red-600 shrink-0 mt-0.5" aria-hidden="true">
              error
            </span>
            <span>{duplicateFaceError}</span>
          </div>
        )}

        {/* Start 3D Scan Action Button */}
        <button
          type="button"
          onClick={handleStart3DScan}
          className={`w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 h-10 font-label text-sm font-semibold tracking-tight transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
            isScanning3D
              ? 'bg-amber-500 border border-amber-600/80 text-white hover:bg-amber-600 shadow-xs'
              : doneCount === 5
                ? 'bg-emerald-600 border border-emerald-700/80 text-white hover:bg-emerald-700 shadow-xs'
                : 'bg-blue-600 border border-blue-700/80 text-white hover:bg-blue-700 shadow-xs'
          }`}
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            {isScanning3D ? 'pause_circle' : doneCount === 5 ? 'replay' : '3d_rotation'}
          </span>
          <span>
            {isScanning3D
              ? 'Pause 3D Scan'
              : doneCount === 5
                ? 'Restart 3D Scan'
                : 'Start 3D Scan'}
          </span>
        </button>

        {/* 5 Angle Step Buttons — Precision Matrix */}
        <div
          className="grid grid-cols-5 gap-1.5 w-full"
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
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 px-1 font-label text-[11px] sm:text-xs font-semibold tracking-tight transition-all duration-150 min-h-[44px] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  isDone
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : isActive
                      ? 'bg-blue-600 border border-blue-700 text-white shadow-xs'
                      : 'bg-slate-50 border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <span
                  className={`material-symbols-outlined text-[15px] ${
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
                <span className="whitespace-nowrap">{angle.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Student Details Form Card */}
      <section aria-label="Student Details" className="flex-1 flex flex-col">
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-white border border-slate-200/90 shadow-sm p-4 sm:p-5 flex flex-col gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-title text-lg font-bold text-slate-950 tracking-tight">
              Student Details
            </h2>
            <button
              type="button"
              onClick={handleResetForNewStudent}
              className="inline-flex items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 px-3 h-8 font-label text-xs font-semibold tracking-tight shadow-xs transition-all active:scale-[0.97] whitespace-nowrap"
            >
              New Student
            </button>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-200 text-red-800 px-4 py-3 font-body text-sm"
            >
              {formError}
            </div>
          )}

          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="full-name" className="font-label text-sm font-semibold text-slate-800">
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
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-body text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 min-h-[48px]"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="student-id"
                className="font-label text-sm font-semibold text-slate-800"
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
                  setDuplicateFaceError(null);
                  setFormError(null);
                }}
                placeholder="e.g. EMN-2026-104"
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-body text-base text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 min-h-[48px]"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="grade-section"
                className="font-label text-sm font-semibold text-slate-800"
              >
                Grade / Class
              </label>
              <select
                id="grade-section"
                value={gradeSection}
                onChange={(e) => {
                  setGradeSection(e.target.value);
                  setSavedStudentId(null);
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-body text-base text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 min-h-[48px]"
              >
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.label}>
                    {cls.room ? `${cls.label} (Room ${cls.room})` : cls.label}
                  </option>
                ))}
                {!classes.some((c) => c.label === gradeSection) && gradeSection && (
                  <option value={gradeSection}>{gradeSection}</option>
                )}
              </select>
            </div>
          </div>

          <footer className="pt-2 flex flex-col gap-2">
            <button
              type="submit"
              disabled={isSaving}
              className={`w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 h-10 font-label text-sm font-semibold tracking-tight transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-60 ${
                savedStudentId
                  ? 'bg-emerald-600 border border-emerald-700/80 text-white hover:bg-emerald-700 shadow-xs'
                  : 'bg-blue-600 border border-blue-700/80 text-white hover:bg-blue-700 shadow-xs'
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
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 px-4 h-10 font-label text-sm font-semibold tracking-tight hover:bg-blue-100/80 active:scale-[0.98] transition-all"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  center_focus_strong
                </span>
                <span>Open Gate Kiosk Scanner</span>
              </button>
            )}

            <div className="pt-3 mt-1 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <span
                className={`font-label text-xs leading-snug ${
                  dbConnectionStatus.ok === true
                    ? 'text-emerald-700'
                    : dbConnectionStatus.ok === false
                      ? 'text-red-700'
                      : 'text-slate-500'
                }`}
              >
                {dbConnectionStatus.message}
              </span>
              <button
                type="button"
                disabled={dbConnectionStatus.checking}
                onClick={() => runDbConnectionTest()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 h-8 font-label text-xs font-semibold tracking-tight text-slate-700 shadow-xs hover:bg-slate-50 active:scale-[0.97] transition-all shrink-0 disabled:opacity-60 whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                  database
                </span>
                <span>{dbConnectionStatus.checking ? 'Testing...' : 'Test DB'}</span>
              </button>
            </div>
          </footer>
        </form>
      </section>
    </div>
  );
};
