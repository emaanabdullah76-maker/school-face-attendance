import React, { useMemo, useState } from 'react';
import { OakridgeShieldLogo } from '../components/OakridgeShieldLogo';
import { StudentAvatar } from '../components/StudentAvatar';
import { SupabasePermissionBanner } from '../components/SupabasePermissionBanner';
import { useAttendance } from '../context/AttendanceContext';
import { downloadAttendanceCsv } from '../lib/attendanceService';
import { StudentRecord } from '../types/attendance';

interface AdminDashboardScreenProps {
  onOpenMenu: () => void;
}

function getTimeSubtitle(student: StudentRecord): string {
  if (student.status === 'present') {
    return `In ${student.checkInTime ?? '—'} · Out —`;
  }
  if (student.status === 'left') {
    return `${student.checkInTime ?? '—'} – ${student.checkOutTime ?? '—'}`;
  }
  return 'In — · Out —';
}

export const AdminDashboardScreen: React.FC<AdminDashboardScreenProps> = ({ onOpenMenu }) => {
  const {
    students,
    kpis,
    isLoading,
    loadError,
    isPermissionError,
    refreshData,
    setStudentStatus,
    dbConnectionStatus,
    runDbConnectionTest,
  } = useAttendance();
  const [searchQuery, setSearchQuery] = useState('');
  const [gradeFilter, setGradeFilter] = useState('all');
  const [exported, setExported] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((student) => {
      const matchesName =
        !q ||
        student.name.toLowerCase().includes(q) ||
        student.studentCode.toLowerCase().includes(q);
      const matchesGrade = gradeFilter === 'all' || student.grade === gradeFilter;
      return matchesName && matchesGrade;
    });
  }, [students, searchQuery, gradeFilter]);

  const handleExportCsv = () => {
    downloadAttendanceCsv(filteredStudents);
    setExported(true);
    window.setTimeout(() => setExported(false), 1500);
  };

  const cycleStatus = async (student: StudentRecord) => {
    setActionError(null);
    try {
      if (student.status === 'present') {
        await setStudentStatus(student.id, 'left');
      } else if (student.status === 'left') {
        await setStudentStatus(student.id, 'absent');
      } else {
        await setStudentStatus(student.id, 'present');
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update student attendance status.',
      );
    }
  };

  return (
    <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-md">
      {/* Top Navigation Bar: App Title (Left) | Hamburger Menu Icon (Right) */}
      <header className="flex items-center justify-between gap-gutter-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-gutter-md py-gutter-sm shadow-sm">
        <div className="flex items-center gap-gutter-sm min-w-0">
          <OakridgeShieldLogo />
          <div className="flex flex-col min-w-0">
            <h1 className="font-title text-title-lg text-light-on-surface leading-tight">
              Oakridge Admin
            </h1>
            <span className="font-label text-label-md text-light-on-surface-variant">
              Attendance Dashboard
            </span>
          </div>
        </div>

        <div className="flex items-center gap-gutter-xs shrink-0">
          <button
            type="button"
            onClick={() => {
              runDbConnectionTest();
              refreshData();
            }}
            aria-label="Test DB connection and refresh data"
            title="Test DB Connection"
            className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container-low text-light-on-surface transition-colors duration-150 ease-out hover:bg-light-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary shrink-0"
          >
            <span className={`material-symbols-outlined text-[20px] ${isLoading ? 'animate-spin' : ''}`}>
              refresh
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Open navigation menu"
            className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container-low text-light-on-surface transition-colors duration-150 ease-out hover:bg-light-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary shrink-0"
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
              className="rounded-lg bg-light-error-container text-light-on-error-container px-gutter-md py-gutter-sm font-body text-body-md flex items-center justify-between gap-gutter-sm"
            >
              <span className="min-w-0 break-words">{loadError}</span>
              <button
                type="button"
                onClick={() => {
                  runDbConnectionTest();
                  refreshData();
                }}
                className="font-label text-label-md underline shrink-0"
              >
                Test DB
              </button>
            </div>
          )}

          {!loadError && dbConnectionStatus.ok === false && (
            <div
              role="status"
              className="rounded-lg bg-amber-container text-on-amber-container px-gutter-md py-gutter-sm font-body text-body-md flex items-center justify-between gap-gutter-sm"
            >
              <span className="min-w-0 break-words">{dbConnectionStatus.message}</span>
              <button
                type="button"
                onClick={() => runDbConnectionTest()}
                className="font-label text-label-md underline shrink-0"
              >
                Test DB Connection
              </button>
            </div>
          )}
        </>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-lg bg-light-error-container text-light-on-error-container px-gutter-md py-gutter-sm font-body text-body-md"
        >
          {actionError}
        </div>
      )}

      {/* KPI Section: Compact 2x2 Grid of 4 Stat Cards */}
      <section aria-label="Attendance summary" className="grid grid-cols-2 gap-gutter-sm items-stretch">
        <article className="h-full rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md shadow-sm flex flex-col justify-between gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Total Students
          </span>
          <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
            {kpis.totalStudents.toLocaleString()}
          </span>
        </article>

        <article className="h-full rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md shadow-sm flex flex-col justify-between gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Checked In Today
          </span>
          <span className="font-headline text-headline-md text-success tabular-nums">
            {kpis.checkedInToday.toLocaleString()}
          </span>
        </article>

        <article className="h-full rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md shadow-sm flex flex-col justify-between gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Not Yet Arrived
          </span>
          <span className="font-headline text-headline-md text-light-error tabular-nums">
            {kpis.notYetArrived.toLocaleString()}
          </span>
        </article>

        <article className="h-full rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md shadow-sm flex flex-col justify-between gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Checked Out
          </span>
          <span className="font-headline text-headline-md text-amber tabular-nums">
            {kpis.checkedOut.toLocaleString()}
          </span>
        </article>
      </section>

      {/* Filter Bar: Full-width Search Input + Grade Filter Dropdown + Compact CSV Export Icon Button */}
      <section aria-label="Filter gate activity" className="flex flex-col gap-gutter-sm">
        <div className="relative w-full">
          <span
            className="material-symbols-outlined text-[20px] text-light-outline absolute left-gutter-md top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          >
            search
          </span>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search students by name"
            placeholder="Search student name or ID..."
            className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest pl-10 pr-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20 min-h-[42px]"
          />
        </div>

        <div className="flex items-center gap-gutter-sm">
          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
            aria-label="Filter by grade"
            className="flex-1 rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20 min-h-[42px]"
          >
            <option value="all">All Grades</option>
            <option value="Grade 9">Grade 9</option>
            <option value="Grade 10">Grade 10</option>
            <option value="Grade 11">Grade 11</option>
            <option value="Grade 12">Grade 12</option>
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            aria-label="Export CSV report"
            title="Export CSV report"
            className={`inline-flex items-center justify-center w-10 h-10 rounded-full transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary shrink-0 ${
              exported
                ? 'bg-success-container text-on-success-container'
                : 'bg-light-surface-container-low text-light-on-surface hover:bg-light-surface-container'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">
              {exported ? 'check' : 'download'}
            </span>
          </button>
        </div>
      </section>

      {/* Main Section: Vertical Scrollable List "Today's Gate Activity" */}
      <section className="flex-1 flex flex-col gap-gutter-sm" aria-label="Today's Gate Activity">
        <div className="flex items-center justify-between gap-gutter-sm">
          <h2 className="font-title text-title-lg text-light-on-surface">
            Today&apos;s Gate Activity
          </h2>
          <span className="font-label text-label-md text-light-on-surface-variant tabular-nums">
            {filteredStudents.length} {filteredStudents.length === 1 ? 'record' : 'records'}
          </span>
        </div>

        {isLoading && students.length === 0 ? (
          <div className="flex flex-col gap-gutter-sm">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-[88px] rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md animate-pulse"
              />
            ))}
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg text-center flex flex-col items-center gap-gutter-sm">
            <span className="material-symbols-outlined text-[32px] text-light-outline" aria-hidden="true">
              person_search
            </span>
            <p className="font-body text-body-md text-light-on-surface-variant">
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
                className="rounded-full bg-light-primary-container text-light-on-primary-container px-gutter-md py-gutter-xs font-label text-label-md"
              >
                Clear Filters
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-gutter-sm overflow-y-auto">
            {filteredStudents.map((student) => {
              const badgeStyle =
                student.status === 'present'
                  ? 'bg-success-container text-on-success-container'
                  : student.status === 'left'
                    ? 'bg-amber-container text-on-amber-container'
                    : 'bg-light-error-container text-light-on-error-container';

              const badgeText =
                student.status === 'present'
                  ? 'Present'
                  : student.status === 'left'
                    ? 'Left School'
                    : 'Absent';

              return (
                <article
                  key={student.id}
                  className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md shadow-sm flex items-center justify-between gap-gutter-sm"
                >
                  <div className="flex items-center gap-gutter-sm min-w-0">
                    <StudentAvatar
                      name={student.name}
                      avatarUrl={student.avatarUrl}
                      sizeClass="w-12 h-12"
                    />
                    <div className="flex flex-col min-w-0">
                      <h3 className="font-body text-title-md text-light-on-surface leading-tight truncate">
                        {student.name}
                      </h3>
                      <span className="font-label text-label-md text-light-on-surface-variant">
                        {student.grade} · {student.section} · {student.studentCode}
                      </span>
                      <span className="font-label text-label-md text-light-outline tabular-nums">
                        {getTimeSubtitle(student)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => cycleStatus(student)}
                    title="Click to update student gate status"
                    className={`inline-flex items-center rounded-full px-gutter-sm py-gutter-xs font-label text-label-md shrink-0 min-h-[30px] transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${badgeStyle}`}
                  >
                    {badgeText}
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
