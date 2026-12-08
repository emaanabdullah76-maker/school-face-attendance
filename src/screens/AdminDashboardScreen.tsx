import React, { useMemo, useState } from 'react';
import { AddGradeClassModal } from '../components/AddGradeClassModal';
import { AdminLockScreen } from '../components/AdminLockScreen';
import { OakridgeShieldLogo } from '../components/OakridgeShieldLogo';
import { StaffAccessModal } from '../components/StaffAccessModal';
import { StudentAvatar } from '../components/StudentAvatar';
import { StudentFormModal } from '../components/StudentFormModal';
import { SupabasePermissionBanner } from '../components/SupabasePermissionBanner';
import { useAttendance } from '../context/AttendanceContext';
import { extractErrorMessage } from '../lib/authClient';
import { downloadDailyAttendancePdf } from '../lib/pdfReport';
import { AttendanceStatus, StudentRecord } from '../types/attendance';

interface AdminDashboardScreenProps {
  onOpenMenu: () => void;
}

function getStatusBadgeConfig(status: AttendanceStatus): {
  label: string;
  classes: string;
  icon: string;
} {
  switch (status) {
    case 'present':
      return {
        label: 'Present',
        classes: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
        icon: 'check_circle',
      };
    case 'no_afternoon':
      return {
        label: 'No Afternoon',
        classes: 'bg-amber-100 text-amber-900 border border-amber-200',
        icon: 'schedule',
      };
    case 'no_morning':
      return {
        label: 'No Morning',
        classes: 'bg-orange-100 text-orange-900 border border-orange-200',
        icon: 'wb_twilight',
      };
    case 'absent':
    default:
      return {
        label: 'Absent',
        classes: 'bg-red-100 text-red-800 border border-red-200',
        icon: 'cancel',
      };
  }
}

export const AdminDashboardScreen: React.FC<AdminDashboardScreenProps> = ({ onOpenMenu }) => {
  const {
    isAdmin,
    isPrimaryAdmin,
    pendingAdminRequestCount,
    students,
    classes,
    kpis,
    isLoading,
    loadError,
    isPermissionError,
    refreshData,
    setStudentStatus,
    removeStudent,
    dbConnectionStatus,
    runDbConnectionTest,
    currentTime,
  } = useAttendance();

  const [searchQuery, setSearchQuery] = useState('');
  const [gradeFilter, setGradeFilter] = useState('all');
  const [addClassOpen, setAddClassOpen] = useState(false);
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentRecord | null>(null);
  const [studentPendingDelete, setStudentPendingDelete] = useState<StudentRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [updatingStudentId, setUpdatingStudentId] = useState<string | null>(null);
  const [exportedPdf, setExportedPdf] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const gradeOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: string[] = [];

    for (const cls of classes) {
      const g = cls.grade.trim();
      if (g && !seen.has(g.toLowerCase())) {
        seen.add(g.toLowerCase());
        options.push(g);
      }
    }
    for (const stu of students) {
      const g = stu.grade.trim();
      if (g && !seen.has(g.toLowerCase())) {
        seen.add(g.toLowerCase());
        options.push(g);
      }
    }
    return options;
  }, [classes, students]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((student) => {
      const matchesName =
        !q ||
        student.name.toLowerCase().includes(q) ||
        student.studentCode.toLowerCase().includes(q);
      const matchesGrade =
        gradeFilter === 'all' ||
        student.grade.toLowerCase() === gradeFilter.toLowerCase() ||
        student.rawGradeLabel.toLowerCase() === gradeFilter.toLowerCase();
      return matchesName && matchesGrade;
    });
  }, [students, searchQuery, gradeFilter]);

  if (!isAdmin) {
    return <AdminLockScreen />;
  }

  const handleDownloadPdf = () => {
    setActionError(null);
    try {
      downloadDailyAttendancePdf(filteredStudents, currentTime);
      setExportedPdf(true);
      window.setTimeout(() => setExportedPdf(false), 1800);
    } catch (err) {
      setActionError(extractErrorMessage(err, 'Unable to generate Daily PDF report.'));
    }
  };

  const cycleStatus = async (student: StudentRecord) => {
    if (updatingStudentId === student.id) return;
    setActionError(null);
    const order: AttendanceStatus[] = ['absent', 'no_afternoon', 'present'];
    const currentIdx = order.indexOf(student.status);
    const nextStatus = order[(currentIdx + 1) % order.length];
    setUpdatingStudentId(student.id);
    try {
      await setStudentStatus(student.id, nextStatus);
    } catch (err) {
      setActionError(extractErrorMessage(err, 'Unable to update student attendance status.'));
    } finally {
      setUpdatingStudentId((curr) => (curr === student.id ? null : curr));
    }
  };

  const handleConfirmDelete = async () => {
    if (!studentPendingDelete) return;
    setActionError(null);
    setIsDeleting(true);
    try {
      await removeStudent(studentPendingDelete.id);
      setStudentPendingDelete(null);
    } catch (err) {
      setActionError(extractErrorMessage(err, 'Unable to remove student.'));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto flex flex-col gap-4">
      {/* Top Header */}
      <header className="flex items-center justify-between gap-2 sm:gap-3 bg-white border border-slate-200/90 rounded-2xl px-4 py-3 shadow-sm flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <OakridgeShieldLogo />
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-title text-lg sm:text-xl font-bold text-slate-950 leading-tight truncate">
                Admin Dashboard
              </h1>
              {isPrimaryAdmin && (
                <span className="inline-flex items-center rounded-md bg-blue-600 text-white px-2 py-0.5 font-label text-[10px] font-semibold shrink-0">
                  Primary Admin
                </span>
              )}
            </div>
            <span className="font-label text-xs text-slate-500">
              Students, Member Keys &amp; Daily Attendance
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              runDbConnectionTest();
              refreshData();
            }}
            aria-label="Refresh attendance data"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 px-3 h-8 font-label text-xs font-semibold tracking-tight shadow-xs hover:bg-slate-50 active:scale-[0.97] transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0"
          >
            <span
              className={`material-symbols-outlined text-[15px] ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            >
              refresh
            </span>
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Open navigation menu"
            className="md:hidden inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white border border-slate-200 text-slate-700 shadow-xs hover:bg-slate-50 active:scale-95 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">menu</span>
          </button>
        </div>
      </header>

      {isPermissionError ? (
        <SupabasePermissionBanner />
      ) : (
        <>
          {loadError && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-200 text-red-800 px-4 py-3 font-body text-sm flex items-center justify-between gap-3"
            >
              <span className="min-w-0 break-words">{loadError}</span>
              <button
                type="button"
                onClick={() => {
                  runDbConnectionTest();
                  refreshData();
                }}
                className="font-label text-xs font-semibold underline shrink-0"
              >
                Retry DB
              </button>
            </div>
          )}

          {!loadError && dbConnectionStatus.ok === false && (
            <div
              role="status"
              className="rounded-xl bg-amber-50 border border-amber-200 text-amber-900 px-4 py-3 font-body text-sm flex items-center justify-between gap-3"
            >
              <span className="min-w-0 break-words">{dbConnectionStatus.message}</span>
              <button
                type="button"
                onClick={() => runDbConnectionTest()}
                className="font-label text-xs font-semibold underline shrink-0"
              >
                Test DB
              </button>
            </div>
          )}
        </>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 border border-red-200 text-red-800 px-4 py-3 font-body text-sm"
        >
          {actionError}
        </div>
      )}

      {/* Compact KPI Section: 4-State Daily Summary */}
      <section aria-label="Attendance summary" className="grid grid-cols-2 md:grid-cols-4 gap-2 items-stretch">
        {isLoading && students.length === 0 ? (
          [0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              aria-hidden="true"
              className="rounded-xl bg-white border border-slate-200 p-3 shadow-sm flex flex-col justify-between gap-2 animate-pulse"
            >
              <div className="h-3 w-20 rounded bg-slate-200" />
              <div className="h-6 w-12 rounded bg-blue-100/90" />
            </div>
          ))
        ) : (
          <>
            <article className="rounded-xl bg-white border border-slate-200 px-3 py-2.5 shadow-sm flex flex-col justify-between gap-0.5">
              <span className="font-label text-[11px] font-semibold text-slate-500">
                Total Students
              </span>
              <span className="font-headline text-2xl font-bold text-slate-900 tabular-nums">
                {kpis.totalStudents.toLocaleString()}
              </span>
            </article>

            <article className="rounded-xl bg-white border border-slate-200 px-3 py-2.5 shadow-sm flex flex-col justify-between gap-0.5">
              <span className="font-label text-[11px] font-semibold text-slate-500">
                Present (Both Scans)
              </span>
              <span className="font-headline text-2xl font-bold text-emerald-700 tabular-nums">
                {kpis.presentFullDay.toLocaleString()}
              </span>
            </article>

            <article className="rounded-xl bg-white border border-slate-200 px-3 py-2.5 shadow-sm flex flex-col justify-between gap-0.5">
              <span className="font-label text-[11px] font-semibold text-slate-500">
                Partial Scan
              </span>
              <span className="font-headline text-2xl font-bold text-amber-700 tabular-nums">
                {kpis.partialScan.toLocaleString()}
              </span>
            </article>

            <article className="rounded-xl bg-white border border-slate-200 px-3 py-2.5 shadow-sm flex flex-col justify-between gap-0.5">
              <span className="font-label text-[11px] font-semibold text-slate-500">
                Absent
              </span>
              <span className="font-headline text-2xl font-bold text-red-700 tabular-nums">
                {kpis.absentCount.toLocaleString()}
              </span>
            </article>
          </>
        )}
      </section>

      {/* Compact Filter & Admin Actions Card */}
      <section aria-label="Filter and actions" className="rounded-xl bg-white border border-slate-200/90 p-3 shadow-sm flex flex-col gap-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="relative sm:col-span-2">
            <span
              className="material-symbols-outlined text-[16px] text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search students by name or ID"
              placeholder="Search student name or ID..."
              className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 font-body text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 h-10"
            />
          </div>

          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
            aria-label="Filter by grade"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-body text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 h-10"
          >
            <option value="all">All Grades</option>
            {gradeOptions.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>

        {/* Primary & Secondary Admin Controls */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              setEditingStudent(null);
              setStudentModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 border border-blue-700/80 text-white px-3 h-10 font-label text-xs sm:text-sm font-semibold tracking-tight shadow-xs hover:bg-blue-700 active:scale-[0.98] transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
              person_add
            </span>
            <span className="truncate">Add Student</span>
          </button>

          <button
            type="button"
            onClick={() => setStaffModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 px-3 h-10 font-label text-xs sm:text-sm font-semibold tracking-tight hover:bg-blue-100/80 active:scale-[0.98] transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
              vpn_key
            </span>
            <span className="truncate">Members &amp; Keys</span>
            {isPrimaryAdmin && pendingAdminRequestCount > 0 && (
              <span className="inline-flex items-center justify-center rounded bg-amber-500 text-white px-1 min-w-[16px] h-[16px] font-label text-[10px] font-bold tabular-nums">
                {pendingAdminRequestCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setAddClassOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 px-3 h-10 font-label text-xs sm:text-sm font-semibold tracking-tight shadow-xs hover:bg-slate-50 active:scale-[0.98] transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
              add
            </span>
            <span className="truncate">Add Grade</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 h-10 font-label text-xs sm:text-sm font-semibold tracking-tight transition-all active:scale-[0.98] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              exportedPdf
                ? 'bg-emerald-600 border border-emerald-700 text-white'
                : 'bg-slate-900 border border-slate-950 text-white hover:bg-slate-800'
            }`}
          >
            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
              {exportedPdf ? 'check' : 'picture_as_pdf'}
            </span>
            <span className="truncate">{exportedPdf ? 'PDF Saved' : 'Daily PDF'}</span>
          </button>
        </div>
      </section>

      {/* Main List: Compact Student Roster & Today's Activity */}
      <section className="flex-1 flex flex-col gap-2" aria-label="Today's Gate Activity">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h2 className="font-title text-base sm:text-lg font-bold text-slate-900">
            Students &amp; Gate Activity
          </h2>
          <span className="font-label text-[11px] font-semibold text-slate-500 tabular-nums">
            {filteredStudents.length} {filteredStudents.length === 1 ? 'student' : 'students'}
          </span>
        </div>

        {isLoading && students.length === 0 ? (
          <div className="flex flex-col gap-1.5" aria-label="Loading student attendance rows">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                aria-hidden="true"
                className="rounded-xl bg-white border border-slate-200 px-3 py-2.5 shadow-sm flex items-center justify-between gap-2.5 animate-pulse"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-full bg-slate-200 shrink-0" />
                  <div className="flex flex-col gap-1.5 flex-1 min-w-0">
                    <div className="h-3.5 w-32 max-w-full rounded bg-slate-200" />
                    <div className="h-2.5 w-44 max-w-full rounded bg-slate-100" />
                  </div>
                </div>
                <div className="h-7 w-20 rounded-lg bg-blue-100/80 shrink-0" />
              </div>
            ))}
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="rounded-xl bg-white border border-slate-200 p-6 text-center flex flex-col items-center gap-2 shadow-sm">
            <span className="material-symbols-outlined text-[28px] text-slate-400" aria-hidden="true">
              person_search
            </span>
            <p className="font-body text-xs sm:text-sm text-slate-600 max-w-sm">
              {students.length === 0
                ? 'No students enrolled yet. Tap Add Student above or open Enroll Student to register a 3D face profile.'
                : 'No students match your current search or grade filter.'}
            </p>
            {(searchQuery || gradeFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setGradeFilter('all');
                }}
                className="rounded-xl bg-white text-blue-700 border border-blue-200 px-4 h-10 font-label text-sm font-semibold hover:bg-blue-50 active:scale-[0.98] transition-all"
              >
                Clear Filters
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {filteredStudents.map((student) => {
              const badge = getStatusBadgeConfig(student.status);

              return (
                <article
                  key={student.id}
                  className="rounded-xl bg-white border border-slate-200/90 px-3 py-2.5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <StudentAvatar
                      name={student.name}
                      avatarUrl={student.avatarUrl}
                      sizeClass="w-9 h-9"
                      borderClass="border border-slate-200"
                    />
                    <div className="flex flex-col min-w-0 gap-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <h3 className="font-body text-sm font-semibold text-slate-950 leading-tight truncate">
                          {student.name}
                        </h3>
                        {!student.faceEnrolled && (
                          <span className="inline-flex items-center rounded bg-amber-100 text-amber-800 px-1.5 py-0.5 font-label text-[9px] font-semibold shrink-0">
                            No 3D Face
                          </span>
                        )}
                      </div>
                      <span className="font-label text-[11px] text-slate-500 truncate">
                        {student.rawGradeLabel || `${student.grade} · ${student.section}`} · {student.studentCode}
                      </span>
                      <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 font-label text-[11px] tabular-nums">
                        <span
                          className={
                            student.checkInTime ? 'text-emerald-700 font-semibold' : 'text-slate-400'
                          }
                        >
                          Entry: {student.checkInTime ?? '—'}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span
                          className={
                            student.checkOutTime ? 'text-amber-700 font-semibold' : 'text-slate-400'
                          }
                        >
                          Exit: {student.checkOutTime ?? '—'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 self-start sm:self-center shrink-0">
                    <button
                      type="button"
                      disabled={updatingStudentId === student.id}
                      onClick={() => cycleStatus(student)}
                      title="Tap to cycle daily status"
                      className={`inline-flex items-center justify-center gap-1 rounded-lg px-2.5 h-8 font-label text-xs font-semibold tracking-tight transition-all hover:opacity-90 active:scale-[0.97] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap ${badge.classes}`}
                    >
                      <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                        {badge.icon}
                      </span>
                      <span>{updatingStudentId === student.id ? 'Saving...' : badge.label}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingStudent(student);
                        setStudentModalOpen(true);
                      }}
                      aria-label={`Edit ${student.name}`}
                      title="Edit student"
                      className="w-8 h-8 rounded-lg bg-white border border-slate-200 text-slate-600 shadow-xs hover:bg-slate-50 hover:text-slate-900 active:scale-[0.96] inline-flex items-center justify-center transition-all"
                    >
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                        edit
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setStudentPendingDelete(student)}
                      aria-label={`Remove ${student.name}`}
                      title="Remove student"
                      className="w-8 h-8 rounded-lg bg-white border border-red-200 text-red-600 shadow-xs hover:bg-red-50 active:scale-[0.96] inline-flex items-center justify-center transition-all"
                    >
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                        delete
                      </span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <AddGradeClassModal open={addClassOpen} onClose={() => setAddClassOpen(false)} />
      <StaffAccessModal open={staffModalOpen} onClose={() => setStaffModalOpen(false)} />
      <StudentFormModal
        open={studentModalOpen}
        student={editingStudent}
        onClose={() => {
          setStudentModalOpen(false);
          setEditingStudent(null);
        }}
      />

      {/* In-App Confirmation Dialog for Student Deletion */}
      {studentPendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-student-title"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => !isDeleting && setStudentPendingDelete(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white border border-slate-200 shadow-xl p-5 flex flex-col gap-4 text-center">
            <div className="mx-auto w-11 h-11 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center">
              <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                person_remove
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <h2 id="delete-student-title" className="font-title text-lg font-bold text-slate-950">
                Remove {studentPendingDelete.name}?
              </h2>
              <p className="font-body text-xs text-slate-600 leading-relaxed">
                This permanently removes their profile ({studentPendingDelete.studentCode}), 3D face embeddings, and attendance logs from Supabase.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setStudentPendingDelete(null)}
                className="rounded-xl border border-slate-200 bg-white text-slate-700 px-4 h-10 font-label text-sm font-semibold hover:bg-slate-50 active:scale-[0.98] transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="rounded-xl bg-red-600 border border-red-700 text-white px-4 h-10 font-label text-sm font-semibold hover:bg-red-700 active:scale-[0.98] transition-all disabled:opacity-60"
              >
                {isDeleting ? 'Removing...' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
