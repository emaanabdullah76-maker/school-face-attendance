import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { supabase } from '../lib/supabase';
import {
  addClassToSupabase,
  AngleEmbedding,
  CachedFaceEmbedding,
  computeClassSummary,
  computeSchoolKpis,
  createStudentProfileInSupabase,
  DEFAULT_CLASS_OPTIONS,
  deleteStudentFromSupabase,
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
  updateStudentProfileInSupabase,
  updateStudentStatusInSupabase,
} from '../lib/attendanceService';
import { unlockAudioEngine } from '../lib/audioFeedback';
import {
  fetchAdminRequests,
  fetchAuthStatus,
  loginWithPasswordPin,
  setupFirstAdmin,
} from '../lib/authClient';
import { isFaceAiReady, preloadFaceAi } from '../lib/faceAi';
import {
  AttendanceStatus,
  AuthUser,
  EnrollmentPrefill,
  GateMode,
  GateScanEvent,
  LoginAsMode,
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
  // Authentication & Role-Based Permissions (in-memory Bearer token)
  authChecking: boolean;
  hasAdminAccount: boolean | null;
  authSetupSql: string | null;
  authSetupError: string | null;
  refreshAuthStatus: () => Promise<void>;
  authUser: AuthUser | null;
  authToken: string | null;
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  pendingAdminRequestCount: number;
  refreshPendingAdminRequests: () => Promise<void>;
  registerFirstAdmin: (input: { name: string; password: string; pin: string }) => Promise<void>;
  signInWithPasswordPin: (
    password: string,
    pin: string,
    loginAs?: LoginAsMode,
  ) => Promise<AuthUser>;
  signOut: () => void;

  // Navigation
  activeScreen: ScreenId;
  setActiveScreen: (screen: ScreenId) => void;
  previousScreen: ScreenId;
  navigateTo: (screen: ScreenId) => void;
  enrollmentPrefill: EnrollmentPrefill | null;
  openEnrollForStudent: (prefill: EnrollmentPrefill) => void;
  clearEnrollmentPrefill: () => void;

  // Data & Face Cache
  students: StudentRecord[];
  classes: SchoolClassOption[];
  isLoading: boolean;
  loadError: string | null;
  isPermissionError: boolean;
  refreshData: (options?: { silent?: boolean }) => Promise<void>;
  cachedEmbeddings: CachedFaceEmbedding[];
  cachedFaceStudentCount: number;
  isSyncingFaces: boolean;
  facesCacheError: string | null;
  syncFacesCache: (options?: { silent?: boolean }) => Promise<void>;
  aiModelReady: boolean;
  aiModelError: string | null;

  // Actions
  addClass: (input: { gradeName: string; section?: string; room?: string }) => Promise<SchoolClassOption>;
  createStudentProfile: (input: {
    name: string;
    studentCode: string;
    gradeSectionValue: string;
  }) => Promise<StudentRecord>;
  updateStudentProfile: (input: {
    studentId: string;
    name: string;
    studentCode: string;
    gradeSectionValue: string;
  }) => Promise<void>;
  removeStudent: (studentId: string) => Promise<void>;
  gateMode: GateMode;
  setGateMode: (mode: GateMode) => void;
  currentTime: Date;
  lastScan: GateScanEvent | null;
  recentScans: GateScanEvent[];
  confirmLocalFaceMatch: (candidate: LocalMatchCandidate) => Promise<MatchFaceResult>;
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
}

const AttendanceContext = createContext<AttendanceContextValue | null>(null);

export const AttendanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [hasAdminAccount, setHasAdminAccount] = useState<boolean | null>(null);
  const [authSetupSql, setAuthSetupSql] = useState<string | null>(null);
  const [authSetupError, setAuthSetupError] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);

  const [activeScreen, setActiveScreenState] = useState<ScreenId>('kiosk');
  const [previousScreen, setPreviousScreen] = useState<ScreenId>('kiosk');
  const [enrollmentPrefill, setEnrollmentPrefill] = useState<EnrollmentPrefill | null>(null);

  const [gateMode, setGateModeState] = useState<GateMode>(() =>
    new Date().getHours() >= 12 ? 'afternoon' : 'morning',
  );
  const [currentTime, setCurrentTime] = useState<Date>(() => new Date());
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [classes, setClasses] = useState<SchoolClassOption[]>(DEFAULT_CLASS_OPTIONS);
  const [recentScans, setRecentScans] = useState<GateScanEvent[]>([]);
  const [lastScan, setLastScan] = useState<GateScanEvent | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPermissionError, setIsPermissionError] = useState<boolean>(false);

  const [cachedEmbeddings, setCachedEmbeddings] = useState<CachedFaceEmbedding[]>([]);
  const [cachedFaceStudentCount, setCachedFaceStudentCount] = useState<number>(0);
  const [isSyncingFaces, setIsSyncingFaces] = useState<boolean>(false);
  const [facesCacheError, setFacesCacheError] = useState<string | null>(null);

  const [aiModelReady, setAiModelReady] = useState<boolean>(() => isFaceAiReady());
  const [aiModelError, setAiModelError] = useState<string | null>(null);

  const [isMuted, setIsMuted] = useState<boolean>(false);

  const [dbConnectionStatus, setDbConnectionStatus] = useState<{
    checking: boolean;
    ok: boolean | null;
    message: string;
    isPermissionError: boolean;
  }>({
    checking: false,
    ok: null,
    message: 'Waiting for sign in...',
    isPermissionError: false,
  });

  // Cooldown map: `${student_id}:${scan_type}` -> epoch ms of last gate scan (10s window)
  const lastScannedByStudentRef = useRef<Map<string, number>>(new Map());
  // In-flight guard so rapid 300ms frames never spawn concurrent Supabase checks for the same student
  const inFlightScanKeysRef = useRef<Set<string>>(new Set());
  // Synchronous daily scan cache keyed by local date (YYYY-MM-DD): resets automatically at midnight
  const lastDateKeyRef = useRef<string>(new Date().toLocaleDateString('en-CA'));
  const todayScanCacheRef = useRef<Map<string, { gate_in?: string; gate_out?: string }>>(new Map());

  const isAdmin = authUser?.role === 'admin';
  const isPrimaryAdmin = Boolean(authUser?.role === 'admin' && authUser?.isPrimaryAdmin);
  const [pendingAdminRequestCount, setPendingAdminRequestCount] = useState<number>(0);

  const refreshPendingAdminRequests = useCallback(async () => {
    if (!authToken || !isPrimaryAdmin) {
      setPendingAdminRequestCount(0);
      return;
    }
    try {
      const list = await fetchAdminRequests(authToken);
      setPendingAdminRequestCount(list.length);
    } catch {
      // ignore transient error
    }
  }, [authToken, isPrimaryAdmin]);

  useEffect(() => {
    if (!authToken || !isPrimaryAdmin) {
      setPendingAdminRequestCount(0);
      return;
    }
    void refreshPendingAdminRequests();
  }, [authToken, isPrimaryAdmin, refreshPendingAdminRequests]);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await fetchAuthStatus();
      setHasAdminAccount(res.hasAdmin);
      setAuthSetupSql(res.setupRequired && res.sql ? res.sql : null);
      setAuthSetupError(res.setupRequired && res.error ? res.error : null);
    } catch {
      setHasAdminAccount((prev) => prev ?? true);
    } finally {
      setAuthChecking(false);
    }
  }, []);

  // Check whether the first Admin account has already been created in Supabase
  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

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

  const registerFirstAdmin = useCallback(
    async (input: { name: string; password: string; pin: string }) => {
      try {
        const res = await setupFirstAdmin(input);
        setHasAdminAccount(true);
        setAuthToken(res.token);
        setAuthUser(res.user);
        setActiveScreenState('admin');
      } catch (err) {
        const status = await fetchAuthStatus().catch(() => null);
        if (status?.hasAdmin) {
          setHasAdminAccount(true);
        }
        throw err;
      }
    },
    [],
  );

  const signInWithPasswordPin = useCallback(
    async (password: string, pin: string, loginAs?: LoginAsMode): Promise<AuthUser> => {
      const res = await loginWithPasswordPin({ password, pin, loginAs });
      setHasAdminAccount(true);
      setAuthToken(res.token);
      setAuthUser(res.user);
      if (res.user.role === 'staff') {
        setActiveScreenState((prev) => (prev === 'admin' || prev === 'enroll' ? 'kiosk' : prev));
      }
      return res.user;
    },
    [],
  );

  const signOut = useCallback(() => {
    setAuthToken(null);
    setAuthUser(null);
    setPendingAdminRequestCount(0);
    setActiveScreenState('kiosk');
    setEnrollmentPrefill(null);
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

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

  const syncFacesCache = useCallback(async (options?: { silent?: boolean }) => {
    const silent = Boolean(options?.silent);
    if (!silent) {
      setIsSyncingFaces(true);
    }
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
    if (!silent) {
      setIsSyncingFaces(false);
    }
  }, []);

  const refreshData = useCallback(async (options?: { silent?: boolean }) => {
    const silent = Boolean(options?.silent);
    if (!silent) {
      setIsLoading(true);
    }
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
    if (!silent) {
      setIsLoading(false);
    }
  }, []);

  // Only load live student data & face embeddings once the user has signed in
  useEffect(() => {
    if (!authUser) return;
    runDbConnectionTest();
    refreshData();
    syncFacesCache();
  }, [authUser, runDbConnectionTest, refreshData, syncFacesCache]);

  // Cross-device sync: Supabase Realtime + 15s background refresh while signed in
  useEffect(() => {
    if (!authUser) return;

    let debounceTimer: number | null = null;
    const syncNow = () => {
      void syncFacesCache({ silent: true });
      void refreshData({ silent: true });
    };
    const scheduleSync = () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        syncNow();
      }, 350);
    };

    const intervalId = window.setInterval(syncNow, 15000);
    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncNow();
      }
    };
    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);

    const channel = supabase
      .channel('emaan-cross-device-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'students' },
        scheduleSync,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'face_embeddings' },
        scheduleSync,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'attendance_logs' },
        scheduleSync,
      )
      .subscribe();

    return () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      void supabase.removeChannel(channel);
    };
  }, [authUser, syncFacesCache, refreshData]);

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
        if (screen === 'kiosk' && authUser) {
          void syncFacesCache();
          void refreshData({ silent: true });
        }
      }
    },
    [activeScreen, authUser, syncFacesCache, refreshData],
  );

  const openEnrollForStudent = useCallback(
    (prefill: EnrollmentPrefill) => {
      setEnrollmentPrefill(prefill);
      navigateTo('enroll');
    },
    [navigateTo],
  );

  const clearEnrollmentPrefill = useCallback(() => {
    setEnrollmentPrefill(null);
  }, []);

  const setGateMode = (mode: GateMode) => {
    unlockAudioEngine();
    setGateModeState(mode);
  };

  const addClass = useCallback(
    async (input: { gradeName: string; section?: string; room?: string }) => {
      if (!isAdmin) {
        throw new Error('Administrator access required to add grades or classes.');
      }
      const created = await addClassToSupabase(input);
      setClasses((prev) => {
        const exists = prev.some((c) => c.label.toLowerCase() === created.label.toLowerCase());
        if (exists) return prev;
        return [created, ...prev];
      });
      return created;
    },
    [isAdmin],
  );

  const createStudentProfile = useCallback(
    async (input: { name: string; studentCode: string; gradeSectionValue: string }) => {
      if (!isAdmin) {
        throw new Error('Administrator access required to add students.');
      }
      const created = await createStudentProfileInSupabase(input);
      await refreshData({ silent: true });
      return created;
    },
    [isAdmin, refreshData],
  );

  const updateStudentProfile = useCallback(
    async (input: {
      studentId: string;
      name: string;
      studentCode: string;
      gradeSectionValue: string;
    }) => {
      if (!isAdmin) {
        throw new Error('Administrator access required to edit students.');
      }
      await updateStudentProfileInSupabase(input);
      await Promise.all([refreshData({ silent: true }), syncFacesCache({ silent: true })]);
    },
    [isAdmin, refreshData, syncFacesCache],
  );

  const removeStudent = useCallback(
    async (studentId: string) => {
      if (!isAdmin) {
        throw new Error('Administrator access required to remove students.');
      }
      await deleteStudentFromSupabase(studentId);
      todayScanCacheRef.current.delete(studentId);
      await Promise.all([refreshData({ silent: true }), syncFacesCache({ silent: true })]);
    },
    [isAdmin, refreshData, syncFacesCache],
  );

  const confirmLocalFaceMatch = useCallback(
    async (candidate: LocalMatchCandidate): Promise<MatchFaceResult> => {
      const nowDate = new Date();
      const now = nowDate.getTime();
      const currentDateKey = nowDate.toLocaleDateString('en-CA');
      if (lastDateKeyRef.current !== currentDateKey) {
        lastDateKeyRef.current = currentDateKey;
        todayScanCacheRef.current.clear();
        lastScannedByStudentRef.current.clear();
      }

      const isMorning = gateMode === 'morning';
      const scanType: 'gate_in' | 'gate_out' = isMorning ? 'gate_in' : 'gate_out';
      const cooldownKey = `${candidate.studentId}:${scanType}`;
      const lastScannedAt = lastScannedByStudentRef.current.get(cooldownKey) ?? 0;
      const confidence = Number(candidate.similarity.toFixed(4));

      const localDaily = todayScanCacheRef.current.get(candidate.studentId);
      const localExistingTime = isMorning ? localDaily?.gate_in : localDaily?.gate_out;

      if (now - lastScannedAt < 10000 || inFlightScanKeysRef.current.has(cooldownKey)) {
        return {
          matched: true,
          cooldownSkipped: true,
          alreadyScanned: Boolean(localExistingTime),
          existingTime: localExistingTime,
          entryRequired: !isMorning && !localDaily?.gate_in,
          studentId: candidate.studentId,
          confidence,
        };
      }

      inFlightScanKeysRef.current.add(cooldownKey);
      try {
        const dbResult = await insertGateAttendanceLogBackground({
          studentId: candidate.studentId,
          scanType,
          confidence,
        });

        const confirmedAt = Date.now();
        lastScannedByStudentRef.current.set(cooldownKey, confirmedAt);

        if (dbResult.entryRequired) {
          const blockedEvent: GateScanEvent = {
            id: `blocked-${confirmedAt}`,
            studentId: candidate.studentId,
            studentName: candidate.studentName,
            gradeHomeroom: candidate.gradeHomeroom,
            avatarUrl: candidate.avatarUrl,
            cameraFeedUrl: '',
            mode: gateMode,
            timestamp: formatShortTime(new Date(confirmedAt)),
            statusLabel: 'Entry Required First — No Morning Scan',
            isBlocked: true,
          };
          setLastScan(blockedEvent);

          return {
            matched: true,
            cooldownSkipped: false,
            entryRequired: true,
            studentId: candidate.studentId,
            confidence,
            scanEvent: blockedEvent,
          };
        }

        if (!dbResult.inserted) {
          const originalTime = dbResult.existingTime || dbResult.timeStr;
          todayScanCacheRef.current.set(candidate.studentId, {
            ...todayScanCacheRef.current.get(candidate.studentId),
            [scanType]: originalTime,
          });

          const duplicateEvent: GateScanEvent = {
            id: `dup-${confirmedAt}`,
            studentId: candidate.studentId,
            studentName: candidate.studentName,
            gradeHomeroom: candidate.gradeHomeroom,
            avatarUrl: candidate.avatarUrl,
            cameraFeedUrl: '',
            mode: gateMode,
            timestamp: originalTime,
            statusLabel: isMorning
              ? `Already Checked In · ${originalTime}`
              : `Already Checked Out · ${originalTime}`,
            isDuplicate: true,
          };
          setLastScan(duplicateEvent);
          refreshData({ silent: true }).catch(() => {});

          return {
            matched: true,
            cooldownSkipped: false,
            alreadyScanned: true,
            existingTime: originalTime,
            studentId: candidate.studentId,
            confidence,
            scanEvent: duplicateEvent,
          };
        }

        const timeStr = dbResult.timeStr;
        todayScanCacheRef.current.set(candidate.studentId, {
          ...todayScanCacheRef.current.get(candidate.studentId),
          [scanType]: timeStr,
        });

        const scanEvent: GateScanEvent = {
          id: `scan-${confirmedAt}`,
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
        refreshData({ silent: true }).catch(() => {});

        return {
          matched: true,
          cooldownSkipped: false,
          alreadyScanned: false,
          studentId: candidate.studentId,
          confidence,
          scanEvent,
        };
      } finally {
        inFlightScanKeysRef.current.delete(cooldownKey);
      }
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
        if (!result.alreadyScanned && !result.entryRequired) {
          setRecentScans((prev) => [result.scanEvent!, ...prev.slice(0, 9)]);
          refreshData().catch(() => {});
        }
      }

      return result;
    },
    [gateMode, students, refreshData],
  );

  const enrollStudent = async (input: EnrollStudentInput): Promise<StudentRecord> => {
    if (!isAdmin) {
      throw new Error('Administrator access required to enroll students.');
    }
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
        authChecking,
        hasAdminAccount,
        authSetupSql,
        authSetupError,
        refreshAuthStatus,
        authUser,
        authToken,
        isAdmin,
        isPrimaryAdmin,
        pendingAdminRequestCount,
        refreshPendingAdminRequests,
        registerFirstAdmin,
        signInWithPasswordPin,
        signOut,
        activeScreen,
        setActiveScreen: navigateTo,
        previousScreen,
        navigateTo,
        enrollmentPrefill,
        openEnrollForStudent,
        clearEnrollmentPrefill,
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
        createStudentProfile,
        updateStudentProfile,
        removeStudent,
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
