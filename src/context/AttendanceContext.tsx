import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { APP_CONFIG } from '../config/appConfig';
import {
  addClassToSupabase,
  AngleEmbedding,
  CachedFaceEmbedding,
  computeClassSummary,
  computeSchoolKpis,
  DEFAULT_CLASS_OPTIONS,
  enrollStudentWithEmbeddings,
  fetchCachedFaceEmbeddings,
  fetchClassesFromSupabase,
  fetchStudentsWithTodayAttendance,
  formatDigitalClock,
  formatShortTime,
  insertGateAttendanceLogBackground,
  LocalMatchCandidate,
  matchFaceAndRecordAttendance,
  MatchFaceResult,
  SchoolKpiSummary,
  testSupabaseConnection,
  updateStudentStatusInSupabase,
} from '../lib/attendanceService';
import { unlockAudioEngine } from '../lib/audioFeedback';
import { isFaceAiReady, preloadFaceAi } from '../lib/faceAi';
import {
  AttendanceStatus,
  GateMode,
  GateScanEvent,
  SchoolClassOption,
  ScreenId,
  StudentRecord,
} from '../types/attendance';

export { formatDigitalClock, formatShortTime };

interface EnrollStudentInput {
  name: string;
  studentCode: string;
  gradeSectionValue: string;
  embeddings: AngleEmbedding[];
}

interface AttendanceContextValue {
  activeScreen: ScreenId;
  setActiveScreen: (screen: ScreenId) => void;
  previousScreen: ScreenId;
  navigateTo: (screen: ScreenId) => void;
  students: StudentRecord[];
  classes: SchoolClassOption[];
  isLoading: boolean;
  loadError: string | null;
  isPermissionError: boolean;
  refreshData: () => Promise<void>;
  cachedEmbeddings: CachedFaceEmbedding[];
  cachedFaceStudentCount: number;
  isSyncingFaces: boolean;
  facesCacheError: string | null;
  syncFacesCache: () => Promise<void>;
  aiModelReady: boolean;
  aiModelError: string | null;
  addClass: (input: { gradeName: string; section?: string; room?: string }) => Promise<SchoolClassOption>;
  gateMode: GateMode;
  setGateMode: (mode: GateMode) => void;
  currentTime: Date;
  lastScan: GateScanEvent | null;
  recentScans: GateScanEvent[];
  confirmLocalFaceMatch: (candidate: LocalMatchCandidate) => MatchFaceResult;
  matchAndLogFace: (embedding: number[]) => Promise<MatchFaceResult>;
  enrollStudent: (input: EnrollStudentInput) => Promise<StudentRecord>;
  toggleTeacherStudentStatus: (studentId: string) => Promise<void>;
  setStudentStatus: (studentId: string, status: AttendanceStatus) => Promise<void>;
  kpis: SchoolKpiSummary;
  getClassSummary: (classKey: string) => { present: number; absent: number; text: string };
  dbConnectionStatus: {
    checking: boolean;
    ok: boolean | null;
    message: string;
    isPermissionError: boolean;
  };
  runDbConnectionTest: () => Promise<void>;
  isMuted: boolean;
  toggleMute: () => void;
  adminUnlocked: boolean;
  unlockAdmin: (password: string, pin: string) => boolean;
  lockAdmin: () => void;
}

const AttendanceContext = createContext<AttendanceContextValue | null>(null);

export const AttendanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeScreen, setActiveScreenState] = useState<ScreenId>('kiosk');
  const [previousScreen, setPreviousScreen] = useState<ScreenId>('kiosk');
  const [gateMode, setGateModeState] = useState<GateMode>(() =>
    new Date().getHours() >= 12 ? 'afternoon' : 'morning',
  );
  const [currentTime, setCurrentTime] = useState<Date>(() => new Date());
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [classes, setClasses] = useState<SchoolClassOption[]>(DEFAULT_CLASS_OPTIONS);
  const [recentScans, setRecentScans] = useState<GateScanEvent[]>([]);
  const [lastScan, setLastScan] = useState<GateScanEvent | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPermissionError, setIsPermissionError] = useState<boolean>(false);

  const [cachedEmbeddings, setCachedEmbeddings] = useState<CachedFaceEmbedding[]>([]);
  const [cachedFaceStudentCount, setCachedFaceStudentCount] = useState<number>(0);
  const [isSyncingFaces, setIsSyncingFaces] = useState<boolean>(false);
  const [facesCacheError, setFacesCacheError] = useState<string | null>(null);

  const [aiModelReady, setAiModelReady] = useState<boolean>(() => isFaceAiReady());
  const [aiModelError, setAiModelError] = useState<string | null>(null);

  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [adminUnlocked, setAdminUnlocked] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(APP_CONFIG.adminSessionStorageKey) === 'true';
    } catch {
      return false;
    }
  });
  const [dbConnectionStatus, setDbConnectionStatus] = useState<{
    checking: boolean;
    ok: boolean | null;
    message: string;
    isPermissionError: boolean;
  }>({
    checking: true,
    ok: null,
    message: 'Checking Supabase connection...',
    isPermissionError: false,
  });

  // Cooldown map: `${student_id}:${scan_type}` -> epoch ms of last gate scan (10s window)
  const lastScannedByStudentRef = useRef<Map<string, number>>(new Map());
  // Synchronous daily scan cache: student_id -> { gate_in?: string; gate_out?: string }
  const todayScanCacheRef = useRef<Map<string, { gate_in?: string; gate_out?: string }>>(new Map());

  // Preload & warm up @vladmandic/human models immediately on app startup
  useEffect(() => {
    let mounted = true;
    preloadFaceAi()
      .then(() => {
        if (mounted) {
          setAiModelReady(true);
          setAiModelError(null);
        }
      })
      .catch(() => {
        if (mounted) {
          setAiModelError('Failed to load 3D Face AI models.');
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Unlock Web Audio API on the user's very first tap/click anywhere in the app
  useEffect(() => {
    const handleFirstGesture = () => {
      unlockAudioEngine();
    };
    window.addEventListener('pointerdown', handleFirstGesture, { once: true, passive: true });
    window.addEventListener('keydown', handleFirstGesture, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
  }, []);

  const toggleMute = useCallback(() => {
    unlockAudioEngine();
    setIsMuted((prev) => {
      const next = !prev;
      if (next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
      return next;
    });
  }, []);

  const unlockAdmin = useCallback((password: string, pin: string): boolean => {
    const valid =
      password === APP_CONFIG.adminPassword && pin.trim() === APP_CONFIG.adminPin;
    if (valid) {
      setAdminUnlocked(true);
      try {
        window.sessionStorage.setItem(APP_CONFIG.adminSessionStorageKey, 'true');
      } catch {
        // ignore storage restrictions
      }
    }
    return valid;
  }, []);

  const lockAdmin = useCallback(() => {
    setAdminUnlocked(false);
    try {
      window.sessionStorage.removeItem(APP_CONFIG.adminSessionStorageKey);
    } catch {
      // ignore
    }
  }, []);

  const runDbConnectionTest = useCallback(async () => {
    setDbConnectionStatus((prev) => ({
      ...prev,
      checking: true,
      ok: null,
      message: 'Testing Supabase connection...',
    }));
    const res = await testSupabaseConnection();
    setDbConnectionStatus({
      checking: false,
      ok: res.ok,
      message: res.message,
      isPermissionError: Boolean(res.isPermissionError),
    });
    if (res.isPermissionError) {
      setIsPermissionError(true);
    } else if (res.ok) {
      setIsPermissionError(false);
    }
  }, []);

  const syncFacesCache = useCallback(async () => {
    setIsSyncingFaces(true);
    setFacesCacheError(null);
    const res = await fetchCachedFaceEmbeddings();
    if (res.error) {
      setFacesCacheError(res.error);
      if (res.isPermissionError) {
        setIsPermissionError(true);
      }
    } else {
      setCachedEmbeddings(res.embeddings);
      setCachedFaceStudentCount(res.studentCount);
    }
    setIsSyncingFaces(false);
  }, []);

  const refreshData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);

    const [attendanceRes, classesRes] = await Promise.all([
      fetchStudentsWithTodayAttendance(),
      fetchClassesFromSupabase(),
    ]);

    if (attendanceRes.error) {
      setLoadError(attendanceRes.error);
      setIsPermissionError(Boolean(attendanceRes.isPermissionError));
    } else {
      setStudents(attendanceRes.students);
      setRecentScans(attendanceRes.recentScans);
      setIsPermissionError(Boolean(classesRes.isPermissionError));

      // Hydrate synchronous daily scan cache from real Supabase today's logs
      const nextDailyMap = new Map<string, { gate_in?: string; gate_out?: string }>();
      for (const stu of attendanceRes.students) {
        if (stu.checkInTime || stu.checkOutTime) {
          nextDailyMap.set(stu.id, {
            gate_in: stu.checkInTime ?? undefined,
            gate_out: stu.checkOutTime ?? undefined,
          });
        }
      }
      todayScanCacheRef.current = nextDailyMap;

      if (attendanceRes.recentScans.length > 0) {
        setLastScan((prev) => prev ?? attendanceRes.recentScans[0]);
      }
    }

    setClasses(classesRes.classes);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    runDbConnectionTest();
    refreshData();
    syncFacesCache();
  }, [runDbConnectionTest, refreshData, syncFacesCache]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const navigateTo = useCallback(
    (screen: ScreenId) => {
      unlockAudioEngine();
      if (screen !== activeScreen) {
        setPreviousScreen(activeScreen);
        setActiveScreenState(screen);
        if (screen === 'kiosk') {
          syncFacesCache();
          refreshData();
        }
      }
    },
    [activeScreen, syncFacesCache, refreshData],
  );

  const setGateMode = (mode: GateMode) => {
    unlockAudioEngine();
    setGateModeState(mode);
  };

  const addClass = useCallback(
    async (input: { gradeName: string; section?: string; room?: string }) => {
      const created = await addClassToSupabase(input);
      setClasses((prev) => {
        const exists = prev.some((c) => c.label.toLowerCase() === created.label.toLowerCase());
        if (exists) return prev;
        return [created, ...prev];
      });
      return created;
    },
    [],
  );

  /**
   * Instant synchronous match confirmation using in-memory caches:
   * updates UI + cooldown + daily scan state immediately and inserts into Supabase in the background.
   */
  const confirmLocalFaceMatch = useCallback(
    (candidate: LocalMatchCandidate): MatchFaceResult => {
      const now = Date.now();
      const isMorning = gateMode === 'morning';
      const scanType: 'gate_in' | 'gate_out' = isMorning ? 'gate_in' : 'gate_out';
      const cooldownKey = `${candidate.studentId}:${scanType}`;
      const lastScannedAt = lastScannedByStudentRef.current.get(cooldownKey) ?? 0;

      if (now - lastScannedAt < 10000) {
        return {
          matched: true,
          cooldownSkipped: true,
          studentId: candidate.studentId,
          confidence: Number(candidate.similarity.toFixed(4)),
        };
      }

      // Immediately set 10s cooldown synchronously
      lastScannedByStudentRef.current.set(cooldownKey, now);

      const confidence = Number(candidate.similarity.toFixed(4));
      const existingDaily = todayScanCacheRef.current.get(candidate.studentId);
      const existingTime = isMorning ? existingDaily?.gate_in : existingDaily?.gate_out;

      if (existingTime) {
        const duplicateEvent: GateScanEvent = {
          id: `dup-${now}`,
          studentId: candidate.studentId,
          studentName: candidate.studentName,
          gradeHomeroom: candidate.gradeHomeroom,
          avatarUrl: candidate.avatarUrl,
          cameraFeedUrl: '',
          mode: gateMode,
          timestamp: existingTime,
          statusLabel: isMorning
            ? `Already Morning Entry Done · ${existingTime}`
            : `Already Afternoon Exit Done · ${existingTime}`,
          isDuplicate: true,
        };
        setLastScan(duplicateEvent);

        return {
          matched: true,
          cooldownSkipped: false,
          alreadyScanned: true,
          existingTime,
          studentId: candidate.studentId,
          confidence,
          scanEvent: duplicateEvent,
        };
      }

      const timeStr = formatShortTime(new Date(now));

      // Update synchronous daily cache immediately
      todayScanCacheRef.current.set(candidate.studentId, {
        ...existingDaily,
        [scanType]: timeStr,
      });

      const scanEvent: GateScanEvent = {
        id: `scan-${now}`,
        studentId: candidate.studentId,
        studentName: candidate.studentName,
        gradeHomeroom: candidate.gradeHomeroom,
        avatarUrl: candidate.avatarUrl,
        cameraFeedUrl: '',
        mode: gateMode,
        timestamp: timeStr,
        statusLabel: isMorning ? `Checked In · ${timeStr}` : `Checked Out · ${timeStr}`,
        isDuplicate: false,
      };

      // Optimistically update UI state immediately
      setLastScan(scanEvent);
      setRecentScans((prev) => [scanEvent, ...prev.slice(0, 9)]);
      setStudents((prev) =>
        prev.map((stu) => {
          if (stu.id !== candidate.studentId) return stu;
          const nextIn = isMorning ? timeStr : stu.checkInTime;
          const nextOut = !isMorning ? timeStr : stu.checkOutTime;
          let nextStatus: AttendanceStatus = 'absent';
          if (nextIn && nextOut) nextStatus = 'present';
          else if (nextIn && !nextOut) nextStatus = 'no_afternoon';
          else if (!nextIn && nextOut) nextStatus = 'no_morning';
          return {
            ...stu,
            checkInTime: nextIn,
            checkOutTime: nextOut,
            status: nextStatus,
          };
        }),
      );

      // Persist attendance_logs row to Supabase in the background
      void insertGateAttendanceLogBackground({
        studentId: candidate.studentId,
        scanType,
        confidence,
      })
        .then((res) => {
          if (!res.inserted && res.existingTime) {
            todayScanCacheRef.current.set(candidate.studentId, {
              ...todayScanCacheRef.current.get(candidate.studentId),
              [scanType]: res.existingTime,
            });
          }
          refreshData().catch(() => {});
        })
        .catch((err) => {
          console.error('[Supabase] Background gate attendance insert failed:', err);
        });

      return {
        matched: true,
        cooldownSkipped: false,
        alreadyScanned: false,
        studentId: candidate.studentId,
        confidence,
        scanEvent,
      };
    },
    [gateMode, refreshData],
  );

  const matchAndLogFace = useCallback(
    async (embedding: number[]): Promise<MatchFaceResult> => {
      const result = await matchFaceAndRecordAttendance({
        embedding,
        mode: gateMode,
        students,
        lastScannedByStudent: lastScannedByStudentRef.current,
        cooldownMs: 10000,
      });

      if (result.matched && !result.cooldownSkipped && result.scanEvent) {
        setLastScan(result.scanEvent);
        if (!result.alreadyScanned) {
          setRecentScans((prev) => [result.scanEvent!, ...prev.slice(0, 9)]);
          refreshData().catch(() => {});
        }
      }

      return result;
    },
    [gateMode, students, refreshData],
  );

  const enrollStudent = async (input: EnrollStudentInput): Promise<StudentRecord> => {
    const enrolled = await enrollStudentWithEmbeddings({
      name: input.name,
      studentCode: input.studentCode,
      gradeSectionValue: input.gradeSectionValue,
      embeddings: input.embeddings,
    });
    await Promise.all([refreshData(), syncFacesCache()]);
    return enrolled;
  };

  const setStudentStatus = async (studentId: string, status: AttendanceStatus) => {
    await updateStudentStatusInSupabase({ studentId, status });
    await refreshData();
  };

  const toggleTeacherStudentStatus = async (studentId: string) => {
    const student = students.find((s) => s.id === studentId);
    if (!student) return;
    await setStudentStatus(
      studentId,
      student.status === 'absent' ? 'no_afternoon' : 'absent',
    );
  };

  const kpis = useMemo(() => computeSchoolKpis(students), [students]);

  const getClassSummary = (classKey: string) => computeClassSummary(students, classKey);

  return (
    <AttendanceContext.Provider
      value={{
        activeScreen,
        setActiveScreen: navigateTo,
        previousScreen,
        navigateTo,
        students,
        classes,
        isLoading,
        loadError,
        isPermissionError,
        refreshData,
        cachedEmbeddings,
        cachedFaceStudentCount,
        isSyncingFaces,
        facesCacheError,
        syncFacesCache,
        aiModelReady,
        aiModelError,
        addClass,
        gateMode,
        setGateMode,
        currentTime,
        lastScan,
        recentScans,
        confirmLocalFaceMatch,
        matchAndLogFace,
        enrollStudent,
        toggleTeacherStudentStatus,
        setStudentStatus,
        kpis,
        getClassSummary,
        dbConnectionStatus,
        runDbConnectionTest,
        isMuted,
        toggleMute,
        adminUnlocked,
        unlockAdmin,
        lockAdmin,
      }}
    >
      {children}
    </AttendanceContext.Provider>
  );
};

export function useAttendance() {
  const ctx = useContext(AttendanceContext);
  if (!ctx) {
    throw new Error('useAttendance must be used within AttendanceProvider');
  }
  return ctx;
}
