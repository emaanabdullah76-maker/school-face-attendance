import { supabase } from './supabase';
import {
  AttendanceStatus,
  GateMode,
  GateScanEvent,
  SchoolClassOption,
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
  presentFullDay: number;
  partialScan: number;
  absentCount: number;
  noAfternoonCount: number;
  noMorningCount: number;
}

export interface ClassAttendanceSummary {
  present: number;
  absent: number;
  text: string;
}

export interface MatchFaceResult {
  matched: boolean;
  cooldownSkipped?: boolean;
  alreadyScanned?: boolean;
  entryRequired?: boolean;
  existingTime?: string;
  studentId?: string;
  confidence?: number;
  scanEvent?: GateScanEvent;
}

export interface CachedFaceEmbedding {
  id: string;
  studentId: string;
  studentName: string;
  gradeHomeroom: string;
  avatarUrl: string;
  angleLabel: string;
  unitEmbedding: Float32Array;
}

export interface LocalMatchCandidate {
  studentId: string;
  studentName: string;
  gradeHomeroom: string;
  avatarUrl: string;
  similarity: number;
  matchedAngle: string;
  secondBestSimilarity: number;
  margin: number;
  hasCompetitor: boolean;
}

export const DEFAULT_CLASS_OPTIONS: SchoolClassOption[] = [
  {
    id: 'default-9-b',
    label: 'Grade 9 · Section B',
    grade: 'Grade 9',
    section: 'Section B',
    room: '102',
    classKey: 'Grade 9-B',
  },
  {
    id: 'default-10-a',
    label: 'Grade 10 · Section A',
    grade: 'Grade 10',
    section: 'Section A',
    room: '204',
    classKey: 'Grade 10-A',
  },
  {
    id: 'default-10-b',
    label: 'Grade 10 · Section B',
    grade: 'Grade 10',
    section: 'Section B',
    room: '206',
    classKey: 'Grade 10-B',
  },
  {
    id: 'default-11-a',
    label: 'Grade 11 · Section A',
    grade: 'Grade 11',
    section: 'Section A',
    room: '305',
    classKey: 'Grade 11-A',
  },
  {
    id: 'default-12-c',
    label: 'Grade 12 · Section C',
    grade: 'Grade 12',
    section: 'Section C',
    room: '401',
    classKey: 'Grade 12-C',
  },
];

const LEGACY_GRADE_SECTION_MAP: Record<string, string> = {
  '10-204': 'Grade 10 · Section A',
  '10-206': 'Grade 10 · Section B',
  '9-102': 'Grade 9 · Section B',
  '11-305': 'Grade 11 · Section A',
  '12-401': 'Grade 12 · Section C',
};

export function parseGradeMetadata(rawGrade: string | null | undefined): {
  grade: string;
  section: string;
  classKey: string;
  homeroom: string;
  rawGradeLabel: string;
} {
  const val = (rawGrade || 'Grade 10').trim();
  const parts = val.split('·').map((p) => p.trim()).filter(Boolean);
  const gradeMatch = val.match(/Grade\s*\d+/i);
  const grade = parts[0] || (gradeMatch ? gradeMatch[0].replace(/\s+/, ' ') : val);

  const secMatch = val.match(/(?:Section|Sec)\s*([A-Z0-9]+)/i);
  const sectionLetter = secMatch ? secMatch[1].toUpperCase() : '';
  const section = sectionLetter ? `Sec ${sectionLetter}` : parts[1] || 'General';

  const classKey = sectionLetter ? `${grade}-${sectionLetter}` : grade;
  const roomMatch = val.match(/Room\s*(\d+)/i);
  const homeroom = roomMatch ? `Homeroom ${roomMatch[1]}` : parts[1] ? `${grade} · ${parts[1]}` : grade;

  return {
    grade,
    section,
    classKey,
    homeroom,
    rawGradeLabel: val,
  };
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

interface RawSupabaseClass {
  id?: string | number;
  name?: string | null;
  class_name?: string | null;
  grade_name?: string | null;
  title?: string | null;
  label?: string | null;
  grade?: string | null;
  section?: string | null;
  room?: string | null;
}

export const SUPABASE_ANON_GRANT_SQL = `GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.students, public.face_embeddings, public.attendance_logs, public.classes TO anon, authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated;`;

export function isSupabasePermissionError(
  err: { code?: string | null; message?: string | null } | string | null | undefined,
): boolean {
  if (!err) return false;
  if (typeof err === 'string') {
    const lower = err.toLowerCase();
    return (
      lower.includes('42501') ||
      lower.includes('permission denied') ||
      lower.includes('row-level security')
    );
  }
  const msg = (err.message || '').toLowerCase();
  return err.code === '42501' || msg.includes('permission denied') || msg.includes('row-level security');
}

function normalizeRawClassRow(row: RawSupabaseClass, idx: number): SchoolClassOption | null {
  const rawName =
    row.name ||
    row.class_name ||
    row.grade_name ||
    row.label ||
    row.title ||
    (row.grade && row.section ? `${row.grade} · ${row.section}` : row.grade) ||
    '';
  const cleaned = rawName.trim();
  if (!cleaned) return null;

  const meta = parseGradeMetadata(cleaned);
  return {
    id: row.id !== undefined ? String(row.id) : `cls-${idx}-${cleaned}`,
    label: cleaned,
    grade: row.grade?.trim() || meta.grade,
    section: row.section?.trim() || (meta.section === 'General' ? '' : meta.section),
    room: row.room?.trim() || undefined,
    classKey: meta.classKey,
  };
}

/**
 * Load dynamic grades/classes from Supabase `classes` table.
 * Merges with defaults if empty and reports permission issues gracefully.
 */
export async function fetchClassesFromSupabase(): Promise<{
  classes: SchoolClassOption[];
  error?: string;
  isPermissionError?: boolean;
}> {
  try {
    const { data, error } = await supabase.from('classes').select('*');
    if (error) {
      const perm = isSupabasePermissionError(error);
      return {
        classes: DEFAULT_CLASS_OPTIONS,
        error: perm
          ? 'Supabase permission denied for table "classes" (42501). Run the SQL grant to enable class management.'
          : `Unable to load classes: ${error.message}`,
        isPermissionError: perm,
      };
    }

    const dbClasses = ((data || []) as RawSupabaseClass[])
      .map(normalizeRawClassRow)
      .filter((item): item is SchoolClassOption => item !== null);

    if (dbClasses.length === 0) {
      return { classes: DEFAULT_CLASS_OPTIONS };
    }

    // Deduplicate by label while keeping DB classes first
    const seen = new Set<string>();
    const merged: SchoolClassOption[] = [];
    for (const item of [...dbClasses, ...DEFAULT_CLASS_OPTIONS]) {
      const key = item.label.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(item);
      }
    }

    return { classes: merged };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      classes: DEFAULT_CLASS_OPTIONS,
      error: `Unable to load classes: ${message}`,
      isPermissionError: isSupabasePermissionError(message),
    };
  }
}

/**
 * Insert a manually added grade/class into Supabase `classes` table.
 * Adapts smoothly across common column naming conventions.
 */
export async function addClassToSupabase(params: {
  gradeName: string;
  section?: string;
  room?: string;
}): Promise<SchoolClassOption> {
  const grade = params.gradeName.trim();
  const section = params.section?.trim() || '';
  const room = params.room?.trim() || '';

  if (!grade) {
    throw new Error('Grade or class name is required.');
  }

  const label = section ? `${grade} · ${section}` : grade;
  interface ClassInsertPayload {
    name?: string;
    grade?: string;
    section?: string | null;
    room?: string | null;
    class_name?: string;
  }

  const candidatePayloads: ClassInsertPayload[] = [
    { name: label, grade, section: section || null, room: room || null },
    { name: label, grade, section: section || null },
    { name: label },
    { grade, section: section || null, room: room || null },
    { grade, section: section || null },
    { grade: label },
    { class_name: label },
  ];

  let lastError: { code?: string; message: string } | null = null;

  for (const payload of candidatePayloads) {
    const { data, error } = await supabase
      .from('classes')
      .insert(payload)
      .select()
      .single();

    if (!error && data) {
      const normalized = normalizeRawClassRow(data as RawSupabaseClass, 0);
      if (normalized) return normalized;
      const meta = parseGradeMetadata(label);
      return {
        id: String((data as RawSupabaseClass).id ?? Date.now()),
        label,
        grade: meta.grade,
        section,
        room: room || undefined,
        classKey: meta.classKey,
      };
    }

    if (error) {
      lastError = error;
      if (isSupabasePermissionError(error)) {
        throw new Error(
          'Permission denied for table "classes" (42501). Run the SQL grant in Supabase SQL Editor first.',
        );
      }
      // Retry with next candidate only on missing column / schema cache mismatch
      const isSchemaColumnMismatch =
        error.code === 'PGRST204' ||
        error.code === '42703' ||
        error.message.toLowerCase().includes('could not find');
      if (!isSchemaColumnMismatch) {
        throw new Error(`Failed to add grade/class: ${error.message}`);
      }
    }
  }

  throw new Error(`Failed to add grade/class: ${lastError?.message || 'Unknown schema error'}`);
}

/**
 * Fetch students and today's attendance logs from Supabase.
 * Computes 4-state daily attendance status by comparing Morning Entry (gate_in) and Afternoon Exit (gate_out).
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
          ? 'Supabase permission denied for table "students" (42501). Run GRANT SELECT/INSERT/UPDATE/DELETE for the anon role in Supabase SQL Editor.'
          : `Failed to fetch students: ${studentsError.message}`,
        isPermissionError: perm,
      };
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [{ data: embeddingStudentRows }, logsRes] = await Promise.all([
      supabase.from('face_embeddings').select('student_id'),
      supabase
        .from('attendance_logs')
        .select('*')
        .gte('scanned_at', startOfToday.toISOString())
        .order('scanned_at', { ascending: true }),
    ]);

    const enrolledStudentIds = new Set<string>(
      ((embeddingStudentRows || []) as Array<{ student_id?: string }>)
        .map((r) => r.student_id)
        .filter((id): id is string => Boolean(id)),
    );

    let logRows: RawAttendanceLog[] = [];
    const logsData = logsRes.data;
    const logsError = logsRes.error;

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

      const hasMorning = Boolean(firstIn);
      const hasAfternoon = Boolean(lastOut);

      let status: AttendanceStatus = 'absent';
      if (hasMorning && hasAfternoon) {
        status = 'present';
      } else if (hasMorning && !hasAfternoon) {
        status = 'no_afternoon';
      } else if (!hasMorning && hasAfternoon) {
        status = 'no_morning';
      } else {
        status = 'absent';
      }

      const checkInTime = firstIn
        ? formatShortTime(new Date(firstIn.scanned_at || firstIn.created_at || Date.now()))
        : null;
      const checkOutTime = lastOut
        ? formatShortTime(new Date(lastOut.scanned_at || lastOut.created_at || Date.now()))
        : null;

      return {
        id: row.id,
        studentCode: row.student_code,
        name: row.full_name,
        grade: meta.grade,
        section: meta.section,
        classKey: meta.classKey,
        homeroom: meta.homeroom,
        rawGradeLabel: meta.rawGradeLabel,
        avatarUrl: row.avatar_url || '',
        status,
        checkInTime,
        checkOutTime,
        faceEnrolled: enrolledStudentIds.has(row.id),
      };
    });

    const studentById = new Map(students.map((s) => [s.id, s]));
    const recentScans: GateScanEvent[] = [...logRows]
      .reverse()
      .slice(0, 10)
      .map((log) => {
        const stu = studentById.get(log.student_id);
        const ts = formatShortTime(new Date(log.scanned_at || log.created_at || Date.now()));
        const isMorning = log.scan_type !== 'gate_out';
        return {
          id: log.id,
          studentId: log.student_id,
          studentName: stu?.name || 'Student',
          gradeHomeroom: stu ? stu.rawGradeLabel || `${stu.grade} · ${stu.homeroom}` : 'Emaan Attendance sys',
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

function normalizePersonName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export interface DuplicateFaceMatch {
  studentId: string;
  fullName: string;
  studentCode: string;
  similarity: number;
}

/**
 * Check a captured 1024-D face embedding against all existing `face_embeddings` in Supabase.
 * Uses cosine similarity with threshold >= 0.65 (and falls back to `match_student_face` RPC if needed).
 * Any rows belonging to `excludeStudentCode` are ignored so updating an existing student is allowed.
 */
export async function findDuplicateFaceInSupabase(params: {
  embedding: number[];
  excludeStudentCode?: string;
  threshold?: number;
}): Promise<DuplicateFaceMatch | null> {
  const threshold = params.threshold ?? 0.65;
  const excludeCode = (params.excludeStudentCode || '').trim().toLowerCase();
  const liveUnit = normalizeEmbedding(params.embedding);
  if (!liveUnit) return null;

  const [studentsRes, embeddingsRes] = await Promise.all([
    supabase.from('students').select('id, full_name, student_code'),
    supabase.from('face_embeddings').select('student_id, embedding'),
  ]);

  if (!studentsRes.error && !embeddingsRes.error) {
    const studentById = new Map<
      string,
      { id: string; full_name: string; student_code: string }
    >();
    for (const s of (studentsRes.data || []) as Array<{
      id: string;
      full_name: string;
      student_code: string;
    }>) {
      studentById.set(s.id, s);
    }

    let bestMatch: DuplicateFaceMatch | null = null;

    for (const row of (embeddingsRes.data || []) as Array<{
      student_id: string;
      embedding: unknown;
    }>) {
      const stu = studentById.get(row.student_id);
      if (!stu) continue;

      if (excludeCode && stu.student_code.trim().toLowerCase() === excludeCode) {
        continue;
      }

      const parsed = parsePgVector(row.embedding);
      if (!parsed) continue;
      const targetUnit = normalizeEmbedding(parsed);
      if (!targetUnit) continue;

      const len = liveUnit.length < targetUnit.length ? liveUnit.length : targetUnit.length;
      if (len === 0) continue;

      let dot = 0;
      for (let j = 0; j < len; j++) {
        dot += liveUnit[j] * targetUnit[j];
      }

      if (dot >= threshold && (!bestMatch || dot > bestMatch.similarity)) {
        bestMatch = {
          studentId: stu.id,
          fullName: stu.full_name,
          studentCode: stu.student_code,
          similarity: dot,
        };
      }
    }

    return bestMatch;
  }

  // Fallback via Supabase `match_student_face` RPC if direct table select fails
  const { data: rpcMatches, error: rpcError } = await supabase.rpc('match_student_face', {
    query_embedding: params.embedding,
    match_threshold: threshold,
    match_count: 5,
  });

  if (rpcError || !Array.isArray(rpcMatches) || rpcMatches.length === 0) {
    return null;
  }

  const studentMap = new Map<string, { full_name: string; student_code: string }>();
  if (Array.isArray(studentsRes.data)) {
    for (const s of studentsRes.data as Array<{
      id: string;
      full_name: string;
      student_code: string;
    }>) {
      studentMap.set(s.id, { full_name: s.full_name, student_code: s.student_code });
    }
  }

  for (const raw of rpcMatches as Array<{
    student_id?: string;
    id?: string;
    full_name?: string;
    similarity?: number;
    confidence?: number;
  }>) {
    const matchedId = raw.student_id ?? raw.id;
    const sim = Number(raw.similarity ?? raw.confidence ?? 0);
    if (!matchedId || sim < threshold) continue;

    let stuInfo = studentMap.get(matchedId);
    if (!stuInfo) {
      const { data: singleStu } = await supabase
        .from('students')
        .select('full_name, student_code')
        .eq('id', matchedId)
        .maybeSingle();
      if (singleStu) {
        stuInfo = singleStu as { full_name: string; student_code: string };
      }
    }

    if (!stuInfo) continue;
    if (excludeCode && stuInfo.student_code.trim().toLowerCase() === excludeCode) {
      continue;
    }

    return {
      studentId: matchedId,
      fullName: stuInfo.full_name || raw.full_name || 'Existing Student',
      studentCode: stuInfo.student_code,
      similarity: sim,
    };
  }

  return null;
}

/**
 * Upsert student into Supabase `students` table and insert all 5 1024-D embeddings into `face_embeddings`.
 */
export async function enrollStudentWithEmbeddings(
  payload: EnrollStudentPayload,
): Promise<StudentRecord> {
  const dbGrade =
    LEGACY_GRADE_SECTION_MAP[payload.gradeSectionValue] ??
    (payload.gradeSectionValue.trim() || 'Grade 10 · Section A');
  const meta = parseGradeMetadata(dbGrade);
  const trimmedName = payload.name.trim().replace(/\s+/g, ' ');
  const trimmedCode = payload.studentCode.trim();

  if (!trimmedName || !trimmedCode) {
    throw new Error('Student full name and student ID are required.');
  }

  if (payload.embeddings.length < 5) {
    throw new Error('All 5 3D face angle embeddings must be captured before saving.');
  }

  const { data: existingStudents } = await supabase
    .from('students')
    .select('id, full_name, student_code');

  const normalizedIncomingName = normalizePersonName(trimmedName);
  const duplicateByName = ((existingStudents || []) as Array<{
    id: string;
    full_name: string;
    student_code: string;
  }>).find(
    (row) =>
      normalizePersonName(row.full_name) === normalizedIncomingName &&
      row.student_code.trim().toLowerCase() !== trimmedCode.toLowerCase(),
  );

  if (duplicateByName) {
    throw new Error(
      `A student named "${duplicateByName.full_name}" is already registered (ID: ${duplicateByName.student_code}). The same name cannot be registered twice.`,
    );
  }

  // Prevent the same face from being registered twice under a different student_code
  const frontEmbedding =
    payload.embeddings.find((item) => item.angle.toLowerCase() === 'front')?.embedding ??
    payload.embeddings[0].embedding;
  const duplicateFace = await findDuplicateFaceInSupabase({
    embedding: frontEmbedding,
    excludeStudentCode: trimmedCode,
    threshold: 0.65,
  });

  if (duplicateFace) {
    throw new Error(
      `This face is already registered to ${duplicateFace.fullName} (ID: ${duplicateFace.studentCode}).`,
    );
  }

  let studentRow: RawSupabaseStudent | null = null;
  try {
    const { data, error: studentError } = await supabase
      .from('students')
      .upsert(
        {
          student_code: trimmedCode,
          full_name: trimmedName,
          grade: dbGrade,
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

  const { error: deleteError } = await supabase
    .from('face_embeddings')
    .delete()
    .eq('student_id', studentId);

  if (deleteError) {
    throw new Error(`Failed to replace previous face embeddings: ${deleteError.message}`);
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
    grade: meta.grade,
    section: meta.section,
    classKey: meta.classKey,
    homeroom: meta.homeroom,
    rawGradeLabel: dbGrade,
    avatarUrl: '',
    status: 'absent',
    checkInTime: null,
    checkOutTime: null,
    faceEnrolled: true,
  };
}

export function parsePgVector(raw: unknown): number[] | null {
  if (Array.isArray(raw)) {
    const nums = raw.map(Number).filter((n) => Number.isFinite(n));
    return nums.length > 0 ? nums : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        const nums = parsed.map(Number).filter((n) => Number.isFinite(n));
        return nums.length > 0 ? nums : null;
      }
    } catch {
      const stripped = trimmed.replace(/^\[|\]$/g, '');
      const nums = stripped
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n));
      return nums.length > 0 ? nums : null;
    }
  }
  return null;
}

export function normalizeEmbedding(raw: number[] | Float32Array): Float32Array | null {
  const len = raw.length;
  if (len === 0) return null;
  let sumSq = 0;
  for (let i = 0; i < len; i++) {
    const v = raw[i];
    sumSq += v * v;
  }
  if (sumSq <= 0) return null;
  const invNorm = 1 / Math.sqrt(sumSq);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = raw[i] * invNorm;
  }
  return out;
}

/**
 * Fetch all enrolled students' 3D face embeddings from Supabase into memory
 * with pre-normalized unit vectors for <2ms local cosine similarity matching.
 */
export async function fetchCachedFaceEmbeddings(): Promise<{
  embeddings: CachedFaceEmbedding[];
  studentCount: number;
  error?: string;
  isPermissionError?: boolean;
}> {
  try {
    const [studentsRes, embeddingsRes] = await Promise.all([
      supabase.from('students').select('id, full_name, grade, avatar_url'),
      supabase.from('face_embeddings').select('id, student_id, angle_label, embedding'),
    ]);

    if (studentsRes.error) {
      const perm = isSupabasePermissionError(studentsRes.error);
      return {
        embeddings: [],
        studentCount: 0,
        error: `Unable to sync students for face matching: ${studentsRes.error.message}`,
        isPermissionError: perm,
      };
    }

    if (embeddingsRes.error) {
      const perm = isSupabasePermissionError(embeddingsRes.error);
      return {
        embeddings: [],
        studentCount: 0,
        error: `Unable to sync face embeddings: ${embeddingsRes.error.message}`,
        isPermissionError: perm,
      };
    }

    const studentMap = new Map<string, RawSupabaseStudent>();
    for (const s of (studentsRes.data || []) as RawSupabaseStudent[]) {
      studentMap.set(s.id, s);
    }

    const cached: CachedFaceEmbedding[] = [];
    const distinctStudents = new Set<string>();

    for (const row of (embeddingsRes.data || []) as Array<{
      id: string;
      student_id: string;
      angle_label?: string | null;
      embedding: unknown;
    }>) {
      const stu = studentMap.get(row.student_id);
      if (!stu) continue;

      const parsed = parsePgVector(row.embedding);
      if (!parsed) continue;
      const unit = normalizeEmbedding(parsed);
      if (!unit) continue;

      const meta = parseGradeMetadata(stu.grade);
      distinctStudents.add(stu.id);

      cached.push({
        id: row.id,
        studentId: stu.id,
        studentName: stu.full_name,
        gradeHomeroom: stu.grade || `${meta.grade} · ${meta.homeroom}`,
        avatarUrl: stu.avatar_url || '',
        angleLabel: row.angle_label || 'front',
        unitEmbedding: unit,
      });
    }

    return {
      embeddings: cached,
      studentCount: distinctStudents.size,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      embeddings: [],
      studentCount: 0,
      error: `Failed to sync face cache: ${message}`,
      isPermissionError: isSupabasePermissionError(message),
    };
  }
}

/**
 * Compute cosine similarity locally in JS against pre-normalized cached embeddings (<2ms).
 */
export function findBestLocalMatch(
  liveEmbedding: number[],
  cachedEmbeddings: CachedFaceEmbedding[],
): LocalMatchCandidate | null {
  if (cachedEmbeddings.length === 0 || liveEmbedding.length === 0) {
    return null;
  }

  const liveUnit = normalizeEmbedding(liveEmbedding);
  if (!liveUnit) return null;

  const bestByStudent = new Map<
    string,
    { item: CachedFaceEmbedding; similarity: number }
  >();

  for (let idx = 0; idx < cachedEmbeddings.length; idx++) {
    const candidate = cachedEmbeddings[idx];
    const targetUnit = candidate.unitEmbedding;
    const len = liveUnit.length < targetUnit.length ? liveUnit.length : targetUnit.length;
    if (len === 0) continue;

    let dot = 0;
    for (let j = 0; j < len; j++) {
      dot += liveUnit[j] * targetUnit[j];
    }

    const existing = bestByStudent.get(candidate.studentId);
    if (!existing || dot > existing.similarity) {
      bestByStudent.set(candidate.studentId, { item: candidate, similarity: dot });
    }
  }

  if (bestByStudent.size === 0) return null;

  let topEntry: { item: CachedFaceEmbedding; similarity: number } | null = null;
  let secondEntry: { item: CachedFaceEmbedding; similarity: number } | null = null;

  for (const entry of bestByStudent.values()) {
    if (!topEntry || entry.similarity > topEntry.similarity) {
      secondEntry = topEntry;
      topEntry = entry;
    } else if (!secondEntry || entry.similarity > secondEntry.similarity) {
      secondEntry = entry;
    }
  }

  if (!topEntry) return null;

  const hasCompetitor = secondEntry !== null;
  const secondBestSimilarity = secondEntry ? secondEntry.similarity : 0;
  const margin = hasCompetitor ? topEntry.similarity - secondBestSimilarity : 1;

  return {
    studentId: topEntry.item.studentId,
    studentName: topEntry.item.studentName,
    gradeHomeroom: topEntry.item.gradeHomeroom,
    avatarUrl: topEntry.item.avatarUrl,
    similarity: topEntry.similarity,
    matchedAngle: topEntry.item.angleLabel,
    secondBestSimilarity,
    margin,
    hasCompetitor,
  };
}

const studentAttendanceWriteLocks = new Map<string, Promise<unknown>>();

async function withStudentAttendanceLock<T>(studentId: string, fn: () => Promise<T>): Promise<T> {
  const previous = studentAttendanceWriteLocks.get(studentId) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  studentAttendanceWriteLocks.set(studentId, current);
  try {
    await previous;
    return await fn();
  } finally {
    release();
    if (studentAttendanceWriteLocks.get(studentId) === current) {
      studentAttendanceWriteLocks.delete(studentId);
    }
  }
}

/**
 * Always query Supabase `attendance_logs` for today's logs BEFORE and AFTER inserting:
 * 1) Blocks `gate_out` (Afternoon Exit) if `gate_in` (Morning Entry) has not happened today.
 * 2) Allows ONLY ONE `gate_in` and ONLY ONE `gate_out` per student per day (even across concurrent devices).
 */
export async function insertGateAttendanceLogBackground(params: {
  studentId: string;
  scanType: 'gate_in' | 'gate_out';
  confidence: number;
}): Promise<{
  inserted: boolean;
  timeStr: string;
  existingTime?: string;
  entryRequired?: boolean;
}> {
  const { studentId, scanType, confidence } = params;

  return withStudentAttendanceLock(studentId, async () => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayIso = startOfToday.toISOString();

    const { data: todayLogs, error: checkError } = await supabase
      .from('attendance_logs')
      .select('id, scan_type, scanned_at')
      .eq('student_id', studentId)
      .gte('scanned_at', todayIso)
      .order('scanned_at', { ascending: true });

    if (checkError) {
      throw new Error(`Failed to verify daily attendance log: ${checkError.message}`);
    }

    const rows = (todayLogs || []) as Array<{
      id: string;
      scan_type: string;
      scanned_at?: string;
    }>;

    // 1. Entry MUST happen before Exit on the same day
    const hasEntryToday = rows.some((r) => r.scan_type === 'gate_in');
    if (scanType === 'gate_out' && !hasEntryToday) {
      return {
        inserted: false,
        entryRequired: true,
        timeStr: '',
      };
    }

    // 2. Only ONE entry and ONE exit allowed per person per day
    const existingSameType = rows.find((r) => r.scan_type === scanType);
    if (existingSameType) {
      const existingTs = existingSameType.scanned_at;
      const existingTime = formatShortTime(existingTs ? new Date(existingTs) : new Date());
      return {
        inserted: false,
        timeStr: existingTime,
        existingTime,
      };
    }

    const now = new Date();
    const { data: insertedRow, error: insertError } = await supabase
      .from('attendance_logs')
      .insert({
        student_id: studentId,
        scan_type: scanType,
        confidence: Number(confidence.toFixed(4)),
      })
      .select('id, scanned_at')
      .single();

    if (insertError) {
      throw new Error(`Failed to log gate attendance: ${insertError.message}`);
    }

    const insertedId = (insertedRow as { id?: string } | null)?.id;
    const ts = (insertedRow as { scanned_at?: string } | null)?.scanned_at;

    // 3. Cross-device race guard: if another kiosk inserted the same scan_type at the exact same moment, delete ours and keep the earlier one
    if (insertedId) {
      const { data: verifyRows } = await supabase
        .from('attendance_logs')
        .select('id, scanned_at')
        .eq('student_id', studentId)
        .eq('scan_type', scanType)
        .gte('scanned_at', todayIso)
        .order('scanned_at', { ascending: true })
        .order('id', { ascending: true });

      const matchesToday = (verifyRows || []) as Array<{ id: string; scanned_at?: string }>;
      if (matchesToday.length > 1 && matchesToday[0].id !== insertedId) {
        await supabase.from('attendance_logs').delete().eq('id', insertedId);
        const firstTs = matchesToday[0].scanned_at;
        const existingTime = formatShortTime(firstTs ? new Date(firstTs) : now);
        return {
          inserted: false,
          timeStr: existingTime,
          existingTime,
        };
      }
    }

    return {
      inserted: true,
      timeStr: formatShortTime(ts ? new Date(ts) : now),
    };
  });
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
    match_threshold: 0.65,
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
  const scanType = mode === 'morning' ? 'gate_in' : 'gate_out';
  const cooldownKey = `${matchedStudentId}:${scanType}`;
  const lastScannedAt = lastScannedByStudent.get(cooldownKey) ?? 0;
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

  // Resolve student display details
  const matchedStudent = students.find((s) => s.id === matchedStudentId);
  let studentName = topMatch.full_name || matchedStudent?.name;
  let studentGradeRaw =
    topMatch.grade ||
    matchedStudent?.rawGradeLabel ||
    (matchedStudent ? `${matchedStudent.grade} · ${matchedStudent.homeroom}` : '');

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
  const resolvedName = studentName || 'Enrolled Student';
  const resolvedGrade = studentGradeRaw || `${meta.grade} · ${meta.homeroom}`;
  const isMorning = mode === 'morning';

  const dbResult = await insertGateAttendanceLogBackground({
    studentId: matchedStudentId,
    scanType,
    confidence,
  });

  lastScannedByStudent.set(cooldownKey, now);

  if (dbResult.entryRequired) {
    const blockedEvent: GateScanEvent = {
      id: `blocked-${now}`,
      studentId: matchedStudentId,
      studentName: resolvedName,
      gradeHomeroom: resolvedGrade,
      avatarUrl: matchedStudent?.avatarUrl || '',
      cameraFeedUrl: '',
      mode,
      timestamp: formatShortTime(new Date(now)),
      statusLabel: 'Entry Required First — No Morning Scan',
      isBlocked: true,
    };

    return {
      matched: true,
      cooldownSkipped: false,
      entryRequired: true,
      studentId: matchedStudentId,
      confidence,
      scanEvent: blockedEvent,
    };
  }

  if (!dbResult.inserted) {
    const existingTime = dbResult.existingTime || dbResult.timeStr;
    const duplicateEvent: GateScanEvent = {
      id: `dup-${now}`,
      studentId: matchedStudentId,
      studentName: resolvedName,
      gradeHomeroom: resolvedGrade,
      avatarUrl: matchedStudent?.avatarUrl || '',
      cameraFeedUrl: '',
      mode,
      timestamp: existingTime,
      statusLabel: isMorning
        ? `Already Checked In · ${existingTime}`
        : `Already Checked Out · ${existingTime}`,
      isDuplicate: true,
    };

    return {
      matched: true,
      cooldownSkipped: false,
      alreadyScanned: true,
      existingTime,
      studentId: matchedStudentId,
      confidence,
      scanEvent: duplicateEvent,
    };
  }

  const timeStr = dbResult.timeStr;

  const scanEvent: GateScanEvent = {
    id: `scan-${now}`,
    studentId: matchedStudentId,
    studentName: resolvedName,
    gradeHomeroom: resolvedGrade,
    avatarUrl: matchedStudent?.avatarUrl || '',
    cameraFeedUrl: '',
    mode,
    timestamp: timeStr,
    statusLabel: isMorning ? `Checked In · ${timeStr}` : `Checked Out · ${timeStr}`,
    isDuplicate: false,
  };

  return {
    matched: true,
    cooldownSkipped: false,
    alreadyScanned: false,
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

  return withStudentAttendanceLock(studentId, async () => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayIso = startOfToday.toISOString();

    if (status === 'absent') {
      const { error: deleteError } = await supabase
        .from('attendance_logs')
        .delete()
        .eq('student_id', studentId)
        .gte('scanned_at', todayIso);
      if (deleteError) {
        throw new Error(`Failed to clear attendance log: ${deleteError.message}`);
      }
      return;
    }

    if (status === 'no_afternoon') {
      const { error: delOutErr } = await supabase
        .from('attendance_logs')
        .delete()
        .eq('student_id', studentId)
        .eq('scan_type', 'gate_out')
        .gte('scanned_at', todayIso);
      if (delOutErr) {
        throw new Error(`Failed to update exit status: ${delOutErr.message}`);
      }

      const { data: existingIn } = await supabase
        .from('attendance_logs')
        .select('id')
        .eq('student_id', studentId)
        .eq('scan_type', 'gate_in')
        .gte('scanned_at', todayIso)
        .limit(1);

      if (!existingIn || existingIn.length === 0) {
        const { error } = await supabase.from('attendance_logs').insert({
          student_id: studentId,
          scan_type: 'gate_in',
          confidence: 1.0,
        });
        if (error) throw new Error(`Failed to update morning status: ${error.message}`);
      }
      return;
    }

    if (status === 'no_morning') {
      throw new Error('Exit cannot be recorded without a Morning Entry first.');
    }

    // 'present': ensure both gate_in and gate_out exist today
    const { data: todayLogs } = await supabase
      .from('attendance_logs')
      .select('scan_type')
      .eq('student_id', studentId)
      .gte('scanned_at', todayIso);

    const hasIn = (todayLogs || []).some((l) => l.scan_type === 'gate_in');
    const hasOut = (todayLogs || []).some((l) => l.scan_type === 'gate_out');

    const toInsert: Array<{ student_id: string; scan_type: string; confidence: number }> = [];
    if (!hasIn) toInsert.push({ student_id: studentId, scan_type: 'gate_in', confidence: 1.0 });
    if (!hasOut) toInsert.push({ student_id: studentId, scan_type: 'gate_out', confidence: 1.0 });

    if (toInsert.length > 0) {
      const { error } = await supabase.from('attendance_logs').insert(toInsert);
      if (error) {
        throw new Error(`Failed to update attendance status: ${error.message}`);
      }
    }
  });
}

/**
 * Compute school-wide KPI counters from real Supabase students using 4 daily statuses.
 */
export function computeSchoolKpis(students: StudentRecord[]): SchoolKpiSummary {
  const presentFullDay = students.filter((s) => s.status === 'present').length;
  const noAfternoonCount = students.filter((s) => s.status === 'no_afternoon').length;
  const noMorningCount = students.filter((s) => s.status === 'no_morning').length;
  const absentCount = students.filter((s) => s.status === 'absent').length;

  return {
    totalStudents: students.length,
    presentFullDay,
    partialScan: noAfternoonCount + noMorningCount,
    absentCount,
    noAfternoonCount,
    noMorningCount,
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
    text: `${present} Checked In · ${absent} Absent`,
  };
}

/**
 * Admin-only: create a new student profile in Supabase `students` table.
 */
export async function createStudentProfileInSupabase(params: {
  name: string;
  studentCode: string;
  gradeSectionValue: string;
}): Promise<StudentRecord> {
  const fullName = params.name.trim().replace(/\s+/g, ' ');
  const code = params.studentCode.trim();
  const dbGrade = params.gradeSectionValue.trim() || 'Grade 10 · Section A';

  if (!fullName || !code) {
    throw new Error('Student full name and student ID are required.');
  }

  const { data: existingRows, error: checkErr } = await supabase
    .from('students')
    .select('id, full_name, student_code');

  if (!checkErr && Array.isArray(existingRows)) {
    const normalizedTarget = normalizePersonName(fullName);
    const nameMatch = (existingRows as Array<{ id: string; full_name: string; student_code: string }>).find(
      (r) => normalizePersonName(r.full_name) === normalizedTarget,
    );
    if (nameMatch) {
      throw new Error(
        `A student named "${nameMatch.full_name}" is already registered. The same name cannot be registered twice.`,
      );
    }
  }

  const { data, error } = await supabase
    .from('students')
    .insert({
      full_name: fullName,
      student_code: code,
      grade: dbGrade,
    })
    .select()
    .single();

  if (error || !data) {
    if (error?.code === '23505') {
      throw new Error(`Student ID "${code}" already exists.`);
    }
    throw new Error(`Failed to add student: ${error?.message || 'Unknown error'}`);
  }

  const row = data as RawSupabaseStudent;
  const meta = parseGradeMetadata(row.grade);
  return {
    id: row.id,
    studentCode: row.student_code,
    name: row.full_name,
    grade: meta.grade,
    section: meta.section,
    classKey: meta.classKey,
    homeroom: meta.homeroom,
    rawGradeLabel: meta.rawGradeLabel,
    avatarUrl: row.avatar_url || '',
    status: 'absent',
    checkInTime: null,
    checkOutTime: null,
    faceEnrolled: false,
  };
}

/**
 * Admin-only: update an existing student's profile details in Supabase.
 */
export async function updateStudentProfileInSupabase(params: {
  studentId: string;
  name: string;
  studentCode: string;
  gradeSectionValue: string;
}): Promise<void> {
  const fullName = params.name.trim().replace(/\s+/g, ' ');
  const code = params.studentCode.trim();
  const dbGrade = params.gradeSectionValue.trim() || 'Grade 10 · Section A';

  if (!fullName || !code) {
    throw new Error('Student full name and student ID are required.');
  }

  const { data: existingRows, error: checkErr } = await supabase
    .from('students')
    .select('id, full_name');

  if (!checkErr && Array.isArray(existingRows)) {
    const normalizedTarget = normalizePersonName(fullName);
    const nameMatch = (existingRows as Array<{ id: string; full_name: string }>).find(
      (r) => r.id !== params.studentId && normalizePersonName(r.full_name) === normalizedTarget,
    );
    if (nameMatch) {
      throw new Error(
        `Another student named "${nameMatch.full_name}" is already registered. The same name cannot be registered twice.`,
      );
    }
  }

  const { error } = await supabase
    .from('students')
    .update({
      full_name: fullName,
      student_code: code,
      grade: dbGrade,
    })
    .eq('id', params.studentId);

  if (error) {
    if (error.code === '23505') {
      throw new Error(`Another student already uses Student ID "${code}".`);
    }
    throw new Error(`Failed to update student: ${error.message}`);
  }
}

/**
 * Admin-only: permanently delete a student and their associated face embeddings and attendance logs.
 */
export async function deleteStudentFromSupabase(studentId: string): Promise<void> {
  const { error: embedErr } = await supabase
    .from('face_embeddings')
    .delete()
    .eq('student_id', studentId);

  if (embedErr) {
    throw new Error(`Failed to remove student face embeddings: ${embedErr.message}`);
  }

  const { error: logsErr } = await supabase
    .from('attendance_logs')
    .delete()
    .eq('student_id', studentId);

  if (logsErr) {
    throw new Error(`Failed to remove student attendance logs: ${logsErr.message}`);
  }

  const { error: studentErr } = await supabase.from('students').delete().eq('id', studentId);

  if (studentErr) {
    throw new Error(`Failed to delete student profile: ${studentErr.message}`);
  }
}
