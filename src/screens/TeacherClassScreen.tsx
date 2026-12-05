import React, { useMemo, useState } from 'react';
import { StudentAvatar } from '../components/StudentAvatar';
import { SupabasePermissionBanner } from '../components/SupabasePermissionBanner';
import { useAttendance } from '../context/AttendanceContext';
import { CLASS_COHORTS } from '../data/initialData';

export const TeacherClassScreen: React.FC = () => {
  const { authUser, students, classes, isLoading, currentTime, getClassSummary, toggleTeacherStudentStatus } =
    useAttendance();
  const [selectedClass, setSelectedClass] = useState<string>('Grade 10-A');
  const [absentOnly, setAbsentOnly] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const classTabs = useMemo(() => {
    const seen = new Set<string>();
    const tabs: Array<{ classKey: string; label: string }> = [];
    for (const c of classes) {
      if (!seen.has(c.classKey)) {
        seen.add(c.classKey);
        tabs.push({ classKey: c.classKey, label: c.label });
      }
    }
    for (const cohort of CLASS_COHORTS) {
      if (!seen.has(cohort.classKey)) {
        seen.add(cohort.classKey);
        tabs.push({ classKey: cohort.classKey, label: cohort.label });
      }
    }
    return tabs;
  }, [classes]);

  const handleToggleStatus = async (studentId: string) => {
    setStatusError(null);
    try {
      await toggleTeacherStudentStatus(studentId);
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Unable to update student attendance status.',
      );
    }
  };

  const summary = getClassSummary(selectedClass);

  const formattedDate = currentTime.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const classRoster = useMemo(() => {
    const inClass = students.filter((s) => s.classKey === selectedClass);
    if (absentOnly) {
      return inClass.filter((s) => s.status === 'absent');
    }
    return inClass;
  }, [students, selectedClass, absentOnly]);

  return (
    <div className="w-full max-w-2xl mx-auto flex flex-col gap-4">
      {/* Top Header */}
      <header className="flex items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl px-4 py-4 shadow-sm">
        <div className="flex flex-col gap-0.5 min-w-0">
          <h1 className="font-headline text-2xl font-bold text-slate-900 leading-tight truncate">
            Good morning, {authUser?.name || 'Teacher'}
          </h1>
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-body text-sm text-slate-600">{formattedDate}</p>
            <span className="inline-flex items-center rounded-md bg-amber-100 text-amber-900 px-2 py-0.5 font-label text-[11px] font-semibold shrink-0">
              Phase 2
            </span>
          </div>
        </div>
        <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
          <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
            school
          </span>
        </div>
      </header>

      <SupabasePermissionBanner />

      {statusError && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 border border-red-200 text-red-800 px-4 py-3 font-body text-sm"
        >
          {statusError}
        </div>
      )}

      {/* Horizontal Class Selector */}
      <nav aria-label="Class selector" className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {isLoading && students.length === 0
          ? [0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                aria-hidden="true"
                className="h-10 w-32 rounded-full bg-white border border-slate-200 shrink-0 animate-pulse"
              />
            ))
          : classTabs.map((cohort) => {
              const isSelected = selectedClass === cohort.classKey;
              return (
                <button
                  key={cohort.classKey}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedClass(cohort.classKey)}
                  className={`inline-flex items-center justify-center rounded-md px-3 h-7 font-label text-xs font-semibold tracking-tight transition-all duration-150 shrink-0 whitespace-nowrap active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${
                    isSelected
                      ? 'bg-indigo-600 border border-indigo-700 text-white shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{cohort.label}</span>
                </button>
              );
            })}
      </nav>

      {/* Summary & Absent Only Filter Bar */}
      <section
        aria-label="Class attendance summary"
        className="flex items-center justify-between gap-3 bg-white border border-slate-200/90 rounded-2xl px-4 py-3 shadow-sm min-h-[56px]"
      >
        {isLoading && students.length === 0 ? (
          <>
            <div className="h-4 w-40 rounded-md bg-slate-200 animate-pulse" aria-hidden="true" />
            <div className="h-7 w-28 rounded-full bg-indigo-100/80 animate-pulse" aria-hidden="true" />
          </>
        ) : (
          <>
            <span className="font-label text-sm font-semibold text-slate-900 tabular-nums">
              {summary.text}
            </span>

            <div className="flex items-center gap-2.5 shrink-0">
              <label
                htmlFor="absent-toggle"
                className="font-label text-xs sm:text-sm font-medium text-slate-700 cursor-pointer select-none"
              >
                Absent Only
              </label>
              <button
                id="absent-toggle"
                type="button"
                role="switch"
                aria-checked={absentOnly}
                aria-label="Show absent students only"
                onClick={() => setAbsentOnly((prev) => !prev)}
                className={`relative inline-flex h-[30px] w-[52px] items-center rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${
                  absentOnly ? 'bg-indigo-600' : 'bg-slate-300/90'
                }`}
              >
                <span
                  className={`inline-block h-6 w-6 rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,0.2)] transition-transform duration-200 ${
                    absentOnly ? 'translate-x-[24px]' : 'translate-x-[3px]'
                  }`}
                />
              </button>
            </div>
          </>
        )}
      </section>

      {/* Class Roster Cards */}
      <section aria-label="Class student roster" className="flex-1 flex flex-col gap-2.5">
        {isLoading && students.length === 0 ? (
          <div className="flex flex-col gap-2.5" aria-label="Loading class roster">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                aria-hidden="true"
                className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-pulse"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-12 h-12 rounded-full bg-slate-200 shrink-0" />
                  <div className="flex flex-col gap-2 flex-1 min-w-0">
                    <div className="h-4 w-36 max-w-full rounded-md bg-slate-200" />
                    <div className="h-3 w-44 max-w-full rounded-md bg-slate-100" />
                  </div>
                </div>
                <div className="h-10 w-24 rounded-xl bg-indigo-100/80 shrink-0" />
              </div>
            ))}
          </div>
        ) : classRoster.length === 0 ? (
          <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center flex flex-col items-center gap-2 shadow-sm">
            <span className="material-symbols-outlined text-[30px] text-emerald-600" aria-hidden="true">
              check_circle
            </span>
            <p className="font-body text-sm text-slate-600">
              {absentOnly
                ? `No absent students in ${selectedClass}.`
                : `No students enrolled in ${selectedClass} yet.`}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {classRoster.map((student) => {
              const isAbsent = student.status === 'absent';
              const gateSubtitle = isAbsent
                ? 'Gate Entry · Not arrived'
                : `Gate Entry · ${student.checkInTime ?? 'Checked In'}`;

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
                    <div className="flex flex-col min-w-0">
                      <h2 className="font-body text-base font-semibold text-slate-900 leading-tight truncate">
                        {student.name}
                      </h2>
                      <span
                        className={`font-body text-sm tabular-nums truncate ${
                          isAbsent ? 'text-slate-400' : 'text-slate-600'
                        }`}
                      >
                        {gateSubtitle}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleStatus(student.id)}
                    title={isAbsent ? 'Mark student checked in' : 'Mark student absent'}
                    className={`inline-flex items-center justify-center rounded-md px-2.5 h-7 font-label text-[11px] font-semibold tracking-tight shrink-0 self-start sm:self-auto transition-all hover:opacity-90 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${
                      isAbsent
                        ? 'bg-red-100 text-red-800 border border-red-200'
                        : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                    }`}
                  >
                    {isAbsent ? 'Absent' : 'Checked In'}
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
