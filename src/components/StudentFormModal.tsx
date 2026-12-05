import React, { useEffect, useState } from 'react';
import { useAttendance } from '../context/AttendanceContext';
import { StudentRecord } from '../types/attendance';

interface StudentFormModalProps {
  open: boolean;
  student: StudentRecord | null; // null = Add Student, non-null = Edit Student
  onClose: () => void;
}

export const StudentFormModal: React.FC<StudentFormModalProps> = ({ open, student, onClose }) => {
  const { classes, createStudentProfile, updateStudentProfile, openEnrollForStudent } =
    useAttendance();

  const [fullName, setFullName] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [gradeSection, setGradeSection] = useState(classes[0]?.label ?? 'Grade 10 · Section A');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (student) {
      setFullName(student.name);
      setStudentCode(student.studentCode);
      setGradeSection(
        student.rawGradeLabel || classes[0]?.label || 'Grade 10 · Section A',
      );
    } else {
      setFullName('');
      setStudentCode('');
      setGradeSection(classes[0]?.label ?? 'Grade 10 · Section A');
    }
    setError(null);
  }, [open, student, classes]);

  if (!open) return null;

  const isEditing = Boolean(student);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !studentCode.trim()) {
      setError('Please enter both student full name and student ID.');
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      if (student) {
        await updateStudentProfile({
          studentId: student.id,
          name: fullName,
          studentCode,
          gradeSectionValue: gradeSection,
        });
      } else {
        await createStudentProfile({
          name: fullName,
          studentCode,
          gradeSectionValue: gradeSection,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save student changes.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpen3dScan = () => {
    const trimmedName = fullName.trim();
    const trimmedCode = studentCode.trim();
    onClose();
    openEnrollForStudent({
      fullName: trimmedName,
      studentCode: trimmedCode,
      gradeSection,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md rounded-3xl bg-white border border-slate-200/90 shadow-xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 id="student-modal-title" className="font-title text-xl font-bold text-slate-950">
              {isEditing ? 'Edit Student' : 'Add New Student'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-7 h-7 rounded-md bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 active:scale-[0.97] inline-flex items-center justify-center shadow-[0_1px_1px_rgba(15,23,42,0.04)] transition-all shrink-0"
          >
            <span className="material-symbols-outlined text-[15px]">close</span>
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-red-50 border border-red-200 text-red-800 px-3.5 py-2.5 font-body text-xs sm:text-sm"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="modal-student-name" className="font-label text-xs font-semibold text-slate-700">
              Full Name
            </label>
            <input
              id="modal-student-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Enter student full name"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-body text-base text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 min-h-[46px]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="modal-student-code" className="font-label text-xs font-semibold text-slate-700">
              Student ID
            </label>
            <input
              id="modal-student-code"
              type="text"
              value={studentCode}
              onChange={(e) => setStudentCode(e.target.value)}
              placeholder="e.g. EMN-2026-104"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-body text-base text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 min-h-[46px]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="modal-student-grade" className="font-label text-xs font-semibold text-slate-700">
              Grade / Class
            </label>
            <select
              id="modal-student-grade"
              value={gradeSection}
              onChange={(e) => setGradeSection(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-body text-base text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 min-h-[46px]"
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

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleOpen3dScan}
              className="inline-flex items-center justify-center gap-1 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-700 px-2.5 h-7 font-label text-[11px] font-semibold hover:bg-indigo-100/80 active:scale-[0.97] shadow-[0_1px_1px_rgba(15,23,42,0.04)] transition-all whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                face_retouching_natural
              </span>
              <span>{student?.faceEnrolled ? 'Re-scan 3D Face' : 'Scan 3D Face'}</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-slate-200 bg-white text-slate-700 px-3 h-8 font-label text-xs font-semibold hover:bg-slate-50 active:scale-[0.97] shadow-[0_1px_1px_rgba(15,23,42,0.04)] transition-all"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-700/80 bg-indigo-600 text-white px-3.5 h-8 font-label text-xs font-semibold tracking-tight shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(15,23,42,0.12)] hover:bg-indigo-500 active:scale-[0.98] transition-all disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  check
                </span>
                <span>{isSaving ? 'Saving...' : isEditing ? 'Save Changes' : 'Add Student'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
