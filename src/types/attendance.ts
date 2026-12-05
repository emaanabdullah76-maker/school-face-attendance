export type ScreenId = 'kiosk' | 'enroll' | 'admin' | 'teacher';

export type GateMode = 'morning' | 'afternoon';

export type AttendanceStatus = 'present' | 'left' | 'absent';

export type AngleState = 'done' | 'active' | 'pending';

export interface StudentRecord {
  id: string;
  studentCode: string;
  name: string;
  grade: string; // e.g. 'Grade 10'
  section: string; // e.g. 'Sec A'
  classKey: string; // e.g. 'Grade 10-A'
  homeroom: string; // e.g. 'Homeroom 204'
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
}

export interface ClassCohort {
  classKey: string;
  label: string;
  basePresentOffset: number;
  baseAbsentOffset: number;
}
