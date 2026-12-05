import React, { useMemo, useState } from 'react';
import { AddGradeClassModal } from '../components/AddGradeClassModal';
import { AdminLockScreen } from '../components/AdminLockScreen';
import { OakridgeShieldLogo } from '../components/OakridgeShieldLogo';
import { StudentAvatar } from '../components/StudentAvatar';
import { SupabasePermissionBanner } from '../components/SupabasePermissionBanner';
import { useAttendance } from '../context/AttendanceContext';
import { downloadDailyAttendancePdf } from '../lib/pdfReport';
import { AttendanceStatus, StudentRecord } from '../types/attendance';

interface AdminDashboardScreenProps {
  onOpenMenu: () => void;
}

function getTimeSubtitle(student: StudentRecord): string {
  const inPart = `In ${student.checkInTime ?? '—'}`;
  const outPart = `Out ${student.checkOutTime ?? '—'}`;
  return `${inPart} · ${outPart}`;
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
        label: 'No Afternoon Scan',
        classes: 'bg-amber-100 text-amber-900 border border-amber-200',
        icon: 'schedule',
      };
    case 'no_morning':
      return {
        label: 'No Morning Scan',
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
    students,
    classes,
    kpis,
    isLoading,
    loadError,
    isPermissionError,
    refreshData,
    setStudentStatus,
    dbConnectionStatus,
    runDbConnectionTest,
    adminUnlocked,
    lockAdmin,
    currentTime,
  } = useAttendance();

  const [searchQuery, setSearchQuery] = useState('');
  const [gradeFilter, setGradeFilter] = useState('all');
  const [addClassOpen, setAddClassOpen] = useState(false);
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
        student.rawGradeLabel.toLowerCase().includes(gradeFilter.toLowerCase());
      return matchesName && matchesGrade;
    });
  }, [students, searchQuery, gradeFilter]);

  if (!adminUnlocked) {
    return <AdminLockScreen />;
  }

  const handleDownloadPdf = () => {
    downloadDailyAttendancePdf(filteredStudents, currentTime);
    setExportedPdf(true);
    window.setTimeout(() => setExportedPdf(false), 1800);
  };

  const cycleStatus = async (student: StudentRecord) => {
    setActionError(null);
    const order: AttendanceStatus[] = ['present', 'no_afternoon', 'no_morning', 'absent'];
    const currentIdx = order.indexOf(student.status);
    const nextStatus = order[(currentIdx + 1) % order.length];
    try {
      await setStudentStatus(student.id, nextStatus);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update student attendance status.',
      );
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto flex flex-col gap-4">
      {/* Top Header */}
      <header className="flex items-center justify-between gap-2 sm:gap-3 bg-white border border-slate-200 rounded-2xl px-4 py-3.5 shadow-sm flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <OakridgeShieldLogo />
          <div className="flex flex-col min-w-0">
            <h1 className="font-title text-xl font-bold text-slate-900 leading-tight truncate">
              Emaan Attendance sys Admin
            </h1>
            <span className="font-label text-xs text-slate-500">
              Daily Attendance &amp; Grade Management
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={lockAdmin}
            aria-label="Lock admin dashboard"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-800 px-3 min-h-[44px] font-label text-xs font-semibold hover:bg-slate-200 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              lock
            </span>
            <span>Lock</span>
          </button>

          <button
            type="button"
            onClick={() => {
              runDbConnectionTest();
              refreshData();
            }}
            aria-label="Refresh attendance data"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-900 px-3 min-h-[44px] font-label text-xs font-semibold hover:bg-slate-200 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0"
          >
            <span
              className={`material-symbols-outlined text-[18px] ${isLoading ? 'animate-spin' : ''}`}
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
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 text-slate-900 hover:bg-slate-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0"
          >
            <span className="material-symbols-outlined text-[22px]">menu</span>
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

      {/* KPI Section: 4-State Daily Summary (with animate-pulse skeletons while loading) */}
      <section aria-label="Attendance summary" className="grid grid-cols-2 md:grid-cols-4 gap-3 items-stretch">
        {isLoading && students.length === 0 ? (
          [0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              aria-hidden="true"
              className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm flex flex-col justify-between gap-2.5 animate-pulse"
            >
              <div className="h-3.5 w-24 rounded-md bg-slate-200" />
              <div className="h-8 w-16 rounded-lg bg-indigo-100/90" />
            </div>
          ))
        ) : (
          <>
            <article className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm flex flex-col justify-between gap-1">
              <span className="font-label text-xs font-semibold text-slate-500">
                Total Students
              </span>
              <span className="font-headline text-3xl font-bold text-slate-900 tabular-nums">
                {kpis.totalStudents.toLocaleString()}
              </span>
            </article>

            <article className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm flex flex-col justify-between gap-1">
              <span className="font-label text-xs font-semibold text-slate-500">
                Present (Both Scans)
              </span>
              <span className="font-headline text-3xl font-bold text-emerald-700 tabular-nums">
                {kpis.presentFullDay.toLocaleString()}
              </span>
            </article>

            <article className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm flex flex-col justify-between gap-1">
              <span className="font-label text-xs font-semibold text-slate-500">
                Partial Scan
              </span>
              <span className="font-headline text-3xl font-bold text-amber-700 tabular-nums">
                {kpis.partialScan.toLocaleString()}
              </span>
            </article>

            <article className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm flex flex-col justify-between gap-1">
              <span className="font-label text-xs font-semibold text-slate-500">
                Absent
              </span>
              <span className="font-headline text-3xl font-bold text-red-700 tabular-nums">
                {kpis.absentCount.toLocaleString()}
              </span>
            </article>
          </>
        )}
      </section>

      {/* Filter & Actions Card */}
      <section aria-label="Filter and actions" className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm flex flex-col gap-3">
        <div className="relative w-full">
          <span
            className="material-symbols-outlined text-[20px] text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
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
            className="w-full rounded-xl border border-slate-300 bg-white pl-11 pr-4 py-2.5 font-body text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 min-h-[48px]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
            aria-label="Filter by grade"
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-body text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 min-h-[48px]"
          >
            <option value="all">All Grades</option>
            {gradeOptions.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setAddClassOpen(true)}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 px-4 py-2.5 font-label text-sm font-semibold hover:bg-slate-100 transition-colors min-h-[48px] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              add
            </span>
            <span>Add Grade / Class</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className={`w-full inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 font-label text-sm font-semibold shadow-sm transition-colors min-h-[48px] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              exportedPdf
                ? 'bg-emerald-600 text-white'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              {exportedPdf ? 'check' : 'picture_as_pdf'}
            </span>
            <span>{exportedPdf ? 'PDF Downloaded' : 'Download Daily PDF'}</span>
          </button>
        </div>
      </section>

      {/* Main List: Today's Gate Activity */}
      <section className="flex-1 flex flex-col gap-3" aria-label="Today's Gate Activity">
        <div className="flex items-center justify-between gap-2 px-1">
          <h2 className="font-title text-xl font-bold text-slate-900">
            Today&apos;s Gate Activity
          </h2>
          <span className="font-label text-xs font-semibold text-slate-500 tabular-nums">
            {filteredStudents.length} {filteredStudents.length === 1 ? 'student' : 'students'}
          </span>
        </div>

        {isLoading && students.length === 0 ? (
          <div className="flex flex-col gap-2.5" aria-label="Loading student attendance rows">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                aria-hidden="true"
                className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-pulse"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-12 h-12 rounded-full bg-slate-200 shrink-0" />
                  <div className="flex flex-col gap-2 flex-1 min-w-0">
                    <div className="h-4 w-40 max-w-full rounded-md bg-slate-200" />
                    <div className="h-3 w-52 max-w-full rounded-md bg-slate-100" />
                    <div className="h-3 w-32 rounded-md bg-slate-100" />
                  </div>
                </div>
                <div className="h-10 w-28 rounded-xl bg-indigo-100/80 shrink-0" />
              </div>
            ))}
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center flex flex-col items-center gap-3 shadow-sm">
            <span className="material-symbols-outlined text-[34px] text-slate-400" aria-hidden="true">
              person_search
            </span>
            <p className="font-body text-sm text-slate-600 max-w-sm">
              {students.length === 0
                ? 'No students enrolled in Supabase yet. Use Enroll Student to register a 3D face profile.'
                : 'No students match your current search or grade filter.'}
            </p>
            {(searchQuery || gradeFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setGradeFilter('all');
                }}
                className="rounded-xl bg-blue-50 text-blue-700 border border-blue-200 px-4 py-2.5 font-label text-sm font-semibold min-h-[44px]"
              >
                Clear Filters
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {filteredStudents.map((student) => {
              const badge = getStatusBadgeConfig(student.status);

              return (
                <article
                  key={student.id}
                  className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <StudentAvatar
                      name={student.name}
                      avatarUrl={student.avatarUrl}
                      sizeClass="w-12 h-12"
                      borderClass="border border-slate-200"
                    />
                    <div className="flex flex-col min-w-0 gap-0.5">
                      <h3 className="font-body text-base font-semibold text-slate-900 leading-tight truncate">
                        {student.name}
                      </h3>
                      <span className="font-label text-xs text-slate-600 truncate">
                        {student.rawGradeLabel || `${student.grade} · ${student.section}`} · {student.studentCode}
                      </span>
                      <span className="font-label text-xs text-slate-500 tabular-nums">
                        {getTimeSubtitle(student)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => cycleStatus(student)}
                    title="Tap to cycle daily status"
                    className={`self-start sm:self-center inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 font-label text-xs font-semibold shrink-0 min-h-[40px] transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap ${badge.classes}`}
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      {badge.icon}
                    </span>
                    <span>{badge.label}</span>
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <AddGradeClassModal open={addClassOpen} onClose={() => setAddClassOpen(false)} />
    </div>
  );
};
