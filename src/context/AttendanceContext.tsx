import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AngleEmbedding,
  computeClassSummary,
  computeSchoolKpis,
  enrollStudentWithEmbeddings,
  fetchStudentsWithTodayAttendance,
  formatDigitalClock,
  formatShortTime,
  matchFaceAndRecordAttendance,
  MatchFaceResult,
  testSupabaseConnection,
  updateStudentStatusInSupabase,
} from '../lib/attendanceService';
import {
  AttendanceStatus,
  GateMode,
  GateScanEvent,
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
  isLoading: boolean;
  loadError: string | null;
  isPermissionError: boolean;
  refreshData: () => Promise<void>;
  gateMode: GateMode;
  setGateMode: (mode: GateMode) => void;
  currentTime: Date;
  lastScan: GateScanEvent | null;
  recentScans: GateScanEvent[];
  matchAndLogFace: (embedding: number[]) => Promise<MatchFaceResult>;
  enrollStudent: (input: EnrollStudentInput) => Promise<StudentRecord>;
  toggleTeacherStudentStatus: (studentId: string) => Promise<void>;
  setStudentStatus: (studentId: string, status: AttendanceStatus) => Promise<void>;
  kpis: {
    totalStudents: number;
    checkedInToday: number;
    notYetArrived: number;
    checkedOut: number;
  };
  getClassSummary: (classKey: string) => { present: number; absent: number; text: string };
  dbConnectionStatus: {
    checking: boolean;
    ok: boolean | null;
    message: string;
    isPermissionError: boolean;
  };
  runDbConnectionTest: () => Promise<void>;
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
  const [recentScans, setRecentScans] = useState<GateScanEvent[]>([]);
  const [lastScan, setLastScan] = useState<GateScanEvent | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPermissionError, setIsPermissionError] = useState<boolean>(false);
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

  // Cooldown map: student_id -> epoch ms of last gate scan (10s window)
  const lastScannedByStudentRef = useRef<Map<string, number>>(new Map());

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

  const refreshData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    const result = await fetchStudentsWithTodayAttendance();
    if (result.error) {
      setLoadError(result.error);
      setIsPermissionError(Boolean(result.isPermissionError));
    } else {
      setStudents(result.students);
      setRecentScans(result.recentScans);
      setIsPermissionError(false);
      if (result.recentScans.length > 0) {
        setLastScan((prev) => prev ?? result.recentScans[0]);
      }
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    runDbConnectionTest();
    refreshData();
  }, [runDbConnectionTest, refreshData]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const navigateTo = (screen: ScreenId) => {
    if (screen !== activeScreen) {
      setPreviousScreen(activeScreen);
      setActiveScreenState(screen);
    }
  };

  const setGateMode = (mode: GateMode) => {
    setGateModeState(mode);
  };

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
        setRecentScans((prev) => [result.scanEvent!, ...prev.slice(0, 9)]);
        // Refresh student statuses from Supabase in background
        refreshData().catch(() => {});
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
    await refreshData();
    return enrolled;
  };

  const setStudentStatus = async (studentId: string, status: AttendanceStatus) => {
    await updateStudentStatusInSupabase({ studentId, status });
    await refreshData();
  };

  const toggleTeacherStudentStatus = async (studentId: string) => {
    const student = students.find((s) => s.id === studentId);
    if (!student) return;
    await setStudentStatus(studentId, student.status === 'absent' ? 'present' : 'absent');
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
        isLoading,
        loadError,
        isPermissionError,
        refreshData,
        gateMode,
        setGateMode,
        currentTime,
        lastScan,
        recentScans,
        matchAndLogFace,
        enrollStudent,
        toggleTeacherStudentStatus,
        setStudentStatus,
        kpis,
        getClassSummary,
        dbConnectionStatus,
        runDbConnectionTest,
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
