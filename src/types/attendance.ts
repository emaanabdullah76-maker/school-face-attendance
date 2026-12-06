export type ScreenId = 'kiosk' | 'enroll' | 'admin' | 'teacher';

export type GateMode = 'morning' | 'afternoon';

export type AuthRole = 'admin' | 'staff';
export type LoginAsMode = 'member' | 'admin';

export interface AuthUser {
  id: string;
  name: string;
  role: AuthRole;
  isPrimaryAdmin?: boolean;
}

export interface StaffAccountSummary {
  id: string;
  name: string;
  role: AuthRole;
  isPrimaryAdmin?: boolean;
  createdAt: string;
  active: boolean;
}

export interface AdminAccessRequestSummary {
  id: string;
  name: string;
  note: string;
  createdAt: string;
}

export interface GeneratedStaffCredentials {
  account: StaffAccountSummary;
  credentials: {
    password: string;
    pin: string;
  };
}

export interface EnrollmentPrefill {
  fullName: string;
  studentCode: string;
  gradeSection: string;
}

/**
 * Daily attendance status computed by comparing today's Morning Entry (gate_in)
 * and Afternoon Exit (gate_out) logs:
 * - 'present': scanned BOTH Morning Entry and Afternoon Exit
 * - 'no_afternoon': scanned Morning Entry, did NOT scan Afternoon Exit
 * - 'no_morning': scanned Afternoon Exit, did NOT scan Morning Entry
 * - 'absent': no scan at all today
 */
export type AttendanceStatus = 'present' | 'no_afternoon' | 'no_morning' | 'absent';

export type AngleState = 'done' | 'active' | 'pending';

export interface SchoolClassOption {
  id: string;
  label: string; // Display label e.g. 'Grade 10 · Section A' or 'Grade 6'
  grade: string; // Grade name e.g. 'Grade 10'
  section: string; // e.g. 'Section A'
  room?: string;
  classKey: string; // e.g. 'Grade 10-A'
}

export interface StudentRecord {
  id: string;
  studentCode: string;
  name: string;
  grade: string; // e.g. 'Grade 10'
  section: string; // e.g. 'Sec A'
  classKey: string; // e.g. 'Grade 10-A'
  homeroom: string; // e.g. 'Homeroom 204'
  rawGradeLabel: string; // Raw grade/class string stored in Supabase `students.grade`
  avatarUrl: string;
  cameraFeedUrl?: string;
  status: AttendanceStatus;
  checkInTime: string | null;
  checkOutTime: string | null;
  faceEnrolled: boolean;
}

export interface GateScanEvent {
  id: string;
  studentId: string;
  studentName: string;
  gradeHomeroom: string;
  avatarUrl: string;
  cameraFeedUrl: string;
  mode: GateMode;
  timestamp: string;
  statusLabel: string;
  isDuplicate?: boolean;
  isBlocked?: boolean;
}

export interface ClassCohort {
  classKey: string;
  label: string;
  basePresentOffset: number;
  baseAbsentOffset: number;
}
