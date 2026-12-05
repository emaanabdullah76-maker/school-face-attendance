import { supabase } from './supabase';
import {
  AttendanceStatus,
  GateMode,
  GateScanEvent,
  StudentRecord,
} from '../types/attendance';

export interface AngleEmbedding {
  angle: string;
  embedding: number[];
}

export interface EnrollStudentPayload {
  name: string;
  studentCode: string;
  gradeSectionValue: string;
  embeddings: AngleEmbedding[];
}

export interface SchoolKpiSummary {
  totalStudents: number;
  checkedInToday: number;
  notYetArrived: number;
  checkedOut: number;
}

export interface ClassAttendanceSummary {
  present: number;
  absent: number;
  text: string;
}

export interface MatchFaceResult {
  matched: boolean;
  cooldownSkipped?: boolean;
  studentId?: string;
  confidence?: number;
  scanEvent?: GateScanEvent;
}

const GRADE_SECTION_MAP: Record<
  string,
  { grade: string; section: string; classKey: string; homeroom: string; dbGrade: string }
> = {
  '10-204': {
    grade: 'Grade 10',
    section: 'Sec A',
    classKey: 'Grade 10-A',
    homeroom: 'Homeroom 204',
    dbGrade: 'Grade 10 · Section A',
  },
  '10-206': {
    grade: 'Grade 10',
    section: 'Sec B',
    classKey: 'Grade 10-B',
    homeroom: 'Homeroom 206',
    dbGrade: 'Grade 10 · Section B',
  },
  '9-102': {
    grade: 'Grade 9',
    section: 'Sec B',
    classKey: 'Grade 10-A',
    homeroom: 'Homeroom 102',
    dbGrade: 'Grade 9 · Section B',
  },
  '11-305': {
    grade: 'Grade 11',
    section: 'Sec A',
    classKey: 'Grade 11-A',
    homeroom: 'Homeroom 305',
    dbGrade: 'Grade 11 · Section A',
  },
  '12-401': {
    grade: 'Grade 12',
    section: 'Sec C',
    classKey: 'Grade 10-A',
    homeroom: 'Homeroom 401',
    dbGrade: 'Grade 12 · Section C',
  },
};

function parseGradeMetadata(rawGrade: string | null | undefined): {
  grade: string;
  section: string;
  classKey: string;
  homeroom: string;
} {
  const val = (rawGrade || 'Grade 10').trim();
  const gradeMatch = val.match(/Grade\s*\d+/i);
  const grade = gradeMatch ? gradeMatch[0].replace(/\s+/, ' ') : val;

  const secMatch = val.match(/(?:Section|Sec)\s*([A-C])/i);
  const sectionLetter = secMatch ? secMatch[1].toUpperCase() : 'A';
  const section = `Sec ${sectionLetter}`;

  let classKey = 'Grade 10-A';
  if (grade.includes('10') && sectionLetter === 'B') classKey = 'Grade 10-B';
  else if (grade.includes('11')) classKey = 'Grade 11-A';

  const roomMatch = val.match(/Room\s*(\d+)/i);
  const homeroom = roomMatch ? `Homeroom ${roomMatch[1]}` : `${section} · ${grade}`;

  return { grade, section, classKey, homeroom };
}

export function formatShortTime(date: Date): string {
  const hrs24 = date.getHours();
  const mins = date.getMinutes();
  const period = hrs24 >= 12 ? 'PM' : 'AM';
  const hrs12 = hrs24 % 12 === 0 ? 12 : hrs24 % 12;
  return `${String(hrs12).padStart(2, '0')}:${String(mins).padStart(2, '0')} ${period}`;
}

export function formatShortTimeFromSeconds(secs: number): string {
  const hrs24 = Math.floor(secs / 3600) % 24;
  const mins = Math.floor((secs % 3600) / 60);
  const period = hrs24 >= 12 ? 'PM' : 'AM';
  const hrs12 = hrs24 % 12 === 0 ? 12 : hrs24 % 12;
  return `${String(hrs12).padStart(2, '0')}:${String(mins).padStart(2, '0')} ${period}`;
}

export function formatDigitalClock(secs: number): string {
  const hrs24 = Math.floor(secs / 3600) % 24;
  const mins = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  const period = hrs24 >= 12 ? 'PM' : 'AM';
  const hrs12 = hrs24 % 12 === 0 ? 12 : hrs24 % 12;
  return `${String(hrs12).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')} ${period}`;
}

interface RawSupabaseStudent {
  id: string;
  student_code: string;
  full_name: string;
  grade: string;
  avatar_url?: string | null;
}

interface RawAttendanceLog {
  id: string;
  student_id: string;
  scan_type: 'gate_in' | 'gate_out' | string;
  confidence?: number | null;
  created_at?: string;
  scanned_at?: string;
}

export const SUPABASE_ANON_GRANT_SQL = `GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.students, public.face_embeddings, public.attendance_logs TO anon, authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated;`;

export function isSupabasePermissionError(err: { code?: string | null; message?: string | null } | string | null | undefined): boolean {
  if (!err) return false;
  if (typeof err === 'string') {
    const lower = err.toLowerCase();
    return lower.includes('42501') || lower.includes('permission denied') || lower.includes('row-level security');
  }
  const msg = (err.message || '').toLowerCase();
  return err.code === '42501' || msg.includes('permission denied') || msg.includes('row-level security');
}

/**
 * Fetch students and today's attendance logs from Supabase.
 */
export async function fetchStudentsWithTodayAttendance(): Promise<{
  students: StudentRecord[];
  recentScans: GateScanEvent[];
  error?: string;
  isPermissionError?: boolean;
}> {
  try {
    const { data: studentRows, error: studentsError } = await supabase
      .from('students')
      .select('*')
      .order('full_name', { ascending: true });

    if (studentsError) {
      const perm = isSupabasePermissionError(studentsError);
      return {
        students: [],
        recentScans: [],
        error: perm
          ? `Supabase permission denied for table "students" (42501). Run GRANT SELECT/INSERT/UPDATE/DELETE for the anon role in Supabase SQL Editor.`
          : `Failed to fetch students: ${studentsError.message}`,
        isPermissionError: perm,
      };
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    let logRows: RawAttendanceLog[] = [];
    const { data: logsData, error: logsError } = await supabase
      .from('attendance_logs')
      .select('*')
      .gte('scanned_at', startOfToday.toISOString())
      .order('scanned_at', { ascending: true });

    if (logsError) {
      const { data: fallbackLogs, error: fallbackError } = await supabase
        .from('attendance_logs')
        .select('*');
      if (!fallbackError && Array.isArray(fallbackLogs)) {
        const todayPrefix = startOfToday.toISOString().slice(0, 10);
        logRows = (fallbackLogs as RawAttendanceLog[]).filter((log) => {
          const ts = log.scanned_at || log.created_at;
          if (!ts) return true;
          return ts.slice(0, 10) >= todayPrefix;
        });
      }
    } else if (Array.isArray(logsData)) {
      logRows = logsData as RawAttendanceLog[];
    }

    const logsByStudent = new Map<string, RawAttendanceLog[]>();
    for (const log of logRows) {
      const list = logsByStudent.get(log.student_id) || [];
      list.push(log);
      logsByStudent.set(log.student_id, list);
    }

    const students: StudentRecord[] = ((studentRows || []) as RawSupabaseStudent[]).map((row) => {
      const meta = parseGradeMetadata(row.grade);
      const studentLogs = logsByStudent.get(row.id) || [];

      const firstIn = studentLogs.find((l) => l.scan_type === 'gate_in');
      const lastOut = [...studentLogs].reverse().find((l) => l.scan_type === 'gate_out');
      const latestLog = studentLogs[studentLogs.length - 1];

      let status: AttendanceStatus = 'absent';
      if (latestLog) {
        status = latestLog.scan_type === 'gate_out' ? 'left' : 'present';
      }

      const checkInTime = firstIn
        ? formatShortTime(new Date(firstIn.created_at || firstIn.scanned_at || Date.now()))
        : null;
      const checkOutTime = lastOut
        ? formatShortTime(new Date(lastOut.created_at || lastOut.scanned_at || Date.now()))
        : null;

      return {
        id: row.id,
        studentCode: row.student_code,
        name: row.full_name,
        grade: meta.grade,
        section: meta.section,
        classKey: meta.classKey,
        homeroom: meta.homeroom,
        avatarUrl: row.avatar_url || '',
        status,
        checkInTime,
        checkOutTime,
        faceEnrolled: true,
      };
    });

    const studentById = new Map(students.map((s) => [s.id, s]));
    const recentScans: GateScanEvent[] = [...logRows]
      .reverse()
      .slice(0, 10)
      .map((log) => {
        const stu = studentById.get(log.student_id);
        const ts = formatShortTime(new Date(log.created_at || log.scanned_at || Date.now()));
        const isMorning = log.scan_type !== 'gate_out';
        return {
          id: log.id,
          studentId: log.student_id,
          studentName: stu?.name || 'Student',
          gradeHomeroom: stu ? `${stu.grade} · ${stu.homeroom}` : 'Oakridge Academy',
          avatarUrl: stu?.avatarUrl || '',
          cameraFeedUrl: '',
          mode: isMorning ? 'morning' : 'afternoon',
          timestamp: ts,
          statusLabel: isMorning ? `Checked In · ${ts}` : `Checked Out · ${ts}`,
        };
      });

    return { students, recentScans };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      students: [],
      recentScans: [],
      error: `Failed to fetch students: ${message}`,
      isPermissionError: isSupabasePermissionError(message),
    };
  }
}

/**
 * Test whether the preview iframe can reach Supabase using `supabase.from('students').select('count')`.
 */
export async function testSupabaseConnection(): Promise<{
  ok: boolean;
  message: string;
  count?: number;
  isPermissionError?: boolean;
}> {
  try {
    const { data, error } = await supabase.from('students').select('count');
    if (error) {
      const perm = isSupabasePermissionError(error);
      console.warn('[Supabase] Connection check status:', error.code, error.message);
      return {
        ok: false,
        isPermissionError: perm,
        message: perm
          ? 'Supabase reached, but anon lacks table privileges (42501: permission denied for table students).'
          : `${error.message}${error.details ? ` (${error.details})` : ''}`,
      };
    }
    const rowCount =
      Array.isArray(data) && data[0] && typeof (data[0] as { count?: number }).count === 'number'
        ? (data[0] as { count: number }).count
        : undefined;
    return {
      ok: true,
      isPermissionError: false,
      message:
        rowCount !== undefined
          ? `Connected to Supabase (${rowCount} students)`
          : 'Connected to Supabase',
      count: rowCount,
    };
  } catch (err) {
    console.warn('[Supabase] Connection check failed:', err);
    return {
      ok: false,
      isPermissionError: false,
      message: err instanceof Error ? `${err.name}: ${err.message}` : String(err),
    };
  }
}

/**
 * Upsert student into Supabase `students` table and insert all 5 1024-D embeddings into `face_embeddings`.
 */
export async function enrollStudentWithEmbeddings(
  payload: EnrollStudentPayload,
): Promise<StudentRecord> {
  const mapping = GRADE_SECTION_MAP[payload.gradeSectionValue] ?? GRADE_SECTION_MAP['10-204'];
  const trimmedName = payload.name.trim();
  const trimmedCode = payload.studentCode.trim();

  if (!trimmedName || !trimmedCode) {
    throw new Error('Student full name and student ID are required.');
  }

  if (payload.embeddings.length < 5) {
    throw new Error('All 5 3D face angle embeddings must be captured before saving.');
  }

  let studentRow: RawSupabaseStudent | null = null;
  try {
    const { data, error: studentError } = await supabase
      .from('students')
      .upsert(
        {
          student_code: trimmedCode,
          full_name: trimmedName,
          grade: mapping.dbGrade,
        },
        { onConflict: 'student_code' },
      )
      .select()
      .single();

    if (studentError || !data) {
      console.error('[Supabase] students upsert error:', {
        message: studentError?.message,
        details: studentError?.details,
        hint: studentError?.hint,
        code: studentError?.code,
        raw: studentError,
      });
      throw new Error(`Failed to save student profile: ${studentError?.message || 'Unknown error'}`);
    }
    studentRow = data as RawSupabaseStudent;
  } catch (err) {
    console.error('[Supabase] students upsert exception:', err);
    throw err instanceof Error
      ? err
      : new Error(`Failed to save student profile: ${String(err)}`);
  }

  const studentId = studentRow.id;

  // Replace existing embeddings for this student if re-enrolling
  const { error: deleteError } = await supabase
    .from('face_embeddings')
    .delete()
    .eq('student_id', studentId);

  if (deleteError) {
    console.error('[Supabase] face_embeddings cleanup warning:', deleteError);
  }

  const rowsWithAngleLabel = payload.embeddings.map((item) => ({
    student_id: studentId,
    angle_label: item.angle.toLowerCase(),
    embedding: item.embedding,
  }));

  try {
    const { error: embedError } = await supabase
      .from('face_embeddings')
      .insert(rowsWithAngleLabel);

    if (embedError) {
      console.error('[Supabase] face_embeddings insert error:', {
        message: embedError.message,
        details: embedError.details,
        hint: embedError.hint,
        code: embedError.code,
        raw: embedError,
      });

      // Fallback if schema uses `angle` instead of `angle_label`
      if (
        embedError.message.toLowerCase().includes('angle_label') ||
        embedError.code === 'PGRST204' ||
        embedError.code === '42703'
      ) {
        const rowsWithAngle = payload.embeddings.map((item) => ({
          student_id: studentId,
          angle: item.angle.toLowerCase(),
          embedding: item.embedding,
        }));
        const { error: retryError } = await supabase
          .from('face_embeddings')
          .insert(rowsWithAngle);
        if (retryError) {
          console.error('[Supabase] face_embeddings fallback insert error:', retryError);
          throw new Error(`Failed to save 3D face embeddings: ${retryError.message}`);
        }
      } else {
        throw new Error(`Failed to save 3D face embeddings: ${embedError.message}`);
      }
    }
  } catch (err) {
    console.error('[Supabase] face_embeddings insert exception:', err);
    throw err instanceof Error
      ? err
      : new Error(`Failed to save 3D face embeddings: ${String(err)}`);
  }

  return {
    id: studentId,
    studentCode: trimmedCode,
    name: trimmedName,
    grade: mapping.grade,
    section: mapping.section,
    classKey: mapping.classKey,
    homeroom: mapping.homeroom,
    avatarUrl: '',
    status: 'absent',
    checkInTime: null,
    checkOutTime: null,
    faceEnrolled: true,
  };
}

/**
 * Match a live 1024-D face embedding via Supabase `match_student_face` RPC
 * and insert an attendance log into `attendance_logs` if not recently scanned.
 */
export async function matchFaceAndRecordAttendance(params: {
  embedding: number[];
  mode: GateMode;
  students: StudentRecord[];
  lastScannedByStudent: Map<string, number>;
  cooldownMs?: number;
}): Promise<MatchFaceResult> {
  const { embedding, mode, students, lastScannedByStudent, cooldownMs = 10000 } = params;

  const { data: matches, error: rpcError } = await supabase.rpc('match_student_face', {
    query_embedding: embedding,
    match_threshold: 0.55,
    match_count: 1,
  });

  if (rpcError) {
    throw new Error(`Face matching error: ${rpcError.message}`);
  }

  if (!Array.isArray(matches) || matches.length === 0) {
    return { matched: false };
  }

  const topMatch = matches[0] as {
    student_id?: string;
    id?: string;
    full_name?: string;
    grade?: string;
    similarity?: number;
    confidence?: number;
  };

  const matchedStudentId = topMatch.student_id ?? topMatch.id;
  if (!matchedStudentId) {
    return { matched: false };
  }

  const now = Date.now();
  const lastScannedAt = lastScannedByStudent.get(matchedStudentId) ?? 0;
  if (now - lastScannedAt < cooldownMs) {
    return {
      matched: true,
      cooldownSkipped: true,
      studentId: matchedStudentId,
    };
  }

  const confidence = Number(
    ((topMatch.similarity ?? topMatch.confidence ?? 0.85) as number).toFixed(4),
  );
  const scanType = mode === 'morning' ? 'gate_in' : 'gate_out';

  const { error: insertError } = await supabase.from('attendance_logs').insert({
    student_id: matchedStudentId,
    scan_type: scanType,
    confidence,
  });

  if (insertError) {
    throw new Error(`Failed to log gate attendance: ${insertError.message}`);
  }

  lastScannedByStudent.set(matchedStudentId, now);

  let matchedStudent = students.find((s) => s.id === matchedStudentId);
  let studentName = topMatch.full_name || matchedStudent?.name;
  let studentGradeRaw = topMatch.grade || (matchedStudent ? `${matchedStudent.grade} · ${matchedStudent.homeroom}` : '');

  if (!studentName) {
    const { data: fetchedStu } = await supabase
      .from('students')
      .select('full_name, grade')
      .eq('id', matchedStudentId)
      .single();
    if (fetchedStu) {
      studentName = (fetchedStu as RawSupabaseStudent).full_name;
      studentGradeRaw = (fetchedStu as RawSupabaseStudent).grade;
    }
  }

  const meta = parseGradeMetadata(studentGradeRaw);
  const timeStr = formatShortTime(new Date(now));
  const isMorning = mode === 'morning';

  const scanEvent: GateScanEvent = {
    id: `scan-${now}`,
    studentId: matchedStudentId,
    studentName: studentName || 'Enrolled Student',
    gradeHomeroom: matchedStudent
      ? `${matchedStudent.grade} · ${matchedStudent.homeroom}`
      : `${meta.grade} · ${meta.homeroom}`,
    avatarUrl: matchedStudent?.avatarUrl || '',
    cameraFeedUrl: '',
    mode,
    timestamp: timeStr,
    statusLabel: isMorning ? `Checked In · ${timeStr}` : `Checked Out · ${timeStr}`,
  };

  return {
    matched: true,
    cooldownSkipped: false,
    studentId: matchedStudentId,
    confidence,
    scanEvent,
  };
}

/**
 * Record a manual status change from Admin Dashboard or Teacher View in Supabase `attendance_logs`.
 */
export async function updateStudentStatusInSupabase(params: {
  studentId: string;
  status: AttendanceStatus;
}): Promise<void> {
  const { studentId, status } = params;

  if (status === 'absent') {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const { error: deleteError } = await supabase
      .from('attendance_logs')
      .delete()
      .eq('student_id', studentId)
      .gte('scanned_at', startOfToday.toISOString());
    if (deleteError) {
      throw new Error(`Failed to clear attendance log: ${deleteError.message}`);
    }
    return;
  }

  const scanType = status === 'left' ? 'gate_out' : 'gate_in';
  const { error } = await supabase.from('attendance_logs').insert({
    student_id: studentId,
    scan_type: scanType,
    confidence: 1.0,
  });

  if (error) {
    throw new Error(`Failed to update attendance status: ${error.message}`);
  }
}

/**
 * Compute school-wide KPI counters from real Supabase students.
 */
export function computeSchoolKpis(students: StudentRecord[]): SchoolKpiSummary {
  const presentCount = students.filter((s) => s.status === 'present').length;
  const absentCount = students.filter((s) => s.status === 'absent').length;
  const leftCount = students.filter((s) => s.status === 'left').length;

  return {
    totalStudents: students.length,
    checkedInToday: presentCount,
    notYetArrived: absentCount,
    checkedOut: leftCount,
  };
}

/**
 * Compute class-level summary string for Teacher View.
 */
export function computeClassSummary(
  students: StudentRecord[],
  classKey: string,
): ClassAttendanceSummary {
  const classStudents = students.filter((s) => s.classKey === classKey);
  const present = classStudents.filter((s) => s.status !== 'absent').length;
  const absent = classStudents.filter((s) => s.status === 'absent').length;

  return {
    present,
    absent,
    text: `${present} Present · ${absent} Absent`,
  };
}

/**
 * Generate and download a CSV report of student attendance records.
 */
export function downloadAttendanceCsv(students: StudentRecord[]): void {
  const header = ['Student ID', 'Name', 'Grade', 'Section', 'Status', 'Check In', 'Check Out'];
  const rows = students.map((s) => [
    s.studentCode,
    s.name,
    s.grade,
    s.section,
    s.status === 'present' ? 'Present' : s.status === 'left' ? 'Left School' : 'Absent',
    s.checkInTime ?? '-',
    s.checkOutTime ?? '-',
  ]);

  const csvContent = [header, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `oakridge-attendance-${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
