import React, { useEffect, useMemo, useState } from 'react';
import { StudentAvatar } from '../components/StudentAvatar';
import { SupabasePermissionBanner } from '../components/SupabasePermissionBanner';
import { useAttendance } from '../context/AttendanceContext';
import { CLASS_COHORTS } from '../data/initialData';
import { extractErrorMessage } from '../lib/authClient';

export const TeacherClassScreen: React.FC = () => {
  const { authUser, students, classes, isLoading, currentTime, getClassSummary, toggleTeacherStudentStatus } =
    useAttendance();
  const [selectedClass, setSelectedClass] = useState<string>('Grade 10-A');
  const [absentOnly, setAbsentOnly] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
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

  useEffect(() => {
    if (classes.length > 0 && !classes.some((c) => c.classKey === selectedClass)) {
      setSelectedClass(classes[0].classKey);
    }
  }, [classes, selectedClass]);

  const handleToggleStatus = async (studentId: string) => {
    if (updatingId === studentId) return;
    setStatusError(null);
    setUpdatingId(studentId);
    try {
      await toggleTeacherStudentStatus(studentId);
    } catch (err) {
      setStatusError(extractErrorMessage(err, 'Unable to update student attendance status.'));
    } finally {
      setUpdatingId((curr) => (curr === studentId ? null : curr));
    }
  };

  const summary = getClassSummary(selectedClass);

  const hour = currentTime.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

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
    <div className="w-full max-w-2xl mx-auto flex flex-col gap-3">
      {/* Compact Header */}
      <header className="flex items-center justify-between gap-2.5 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 shadow-sm">
        <div className="flex flex-col gap-0.5 min-w-0">
          <h1 className="font-title text-base sm:text-lg font-bold text-slate-900 leading-tight truncate">
            {greeting}, {authUser?.name || 'Teacher'}
          </h1>
          <p className="font-body text-xs text-slate-500">{formattedDate}</p>
        </div>
        <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
            school
          </span>
        </div>
      </header>

      <SupabasePermissionBanner />

      {statusError && (
        <div
          role="alert"
          className="rounded-lg bg-red-50 border border-red-200 text-red-800 px-3 py-2 font-body text-xs"
        >
          {statusError}
        </div>
      )}

      {/* Horizontal Class Selector */}
      <nav aria-label="Class selector" className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {isLoading && students.length === 0
          ? [0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                aria-hidden="true"
                className="h-9 w-24 rounded-lg bg-white border border-slate-200 shrink-0 animate-pulse"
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
                  className={`inline-flex items-center justify-center rounded-lg px-3 h-9 font-label text-xs sm:text-sm font-semibold tracking-tight transition-all duration-150 shrink-0 whitespace-nowrap active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    isSelected
                      ? 'bg-blue-600 border border-blue-700 text-white shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{cohort.label}</span>
                </button>
              );
            })}
      </nav>

      {/* Compact Summary & Absent Only Filter Bar */}
      <section
        aria-label="Class attendance summary"
        className="flex items-center justify-between gap-2.5 bg-white border border-slate-200/90 rounded-xl px-3.5 py-2.5 shadow-sm min-h-[44px]"
      >
        {isLoading && students.length === 0 ? (
          <>
            <div className="h-3.5 w-36 rounded bg-slate-200 animate-pulse" aria-hidden="true" />
            <div className="h-5 w-24 rounded bg-blue-100/80 animate-pulse" aria-hidden="true" />
          </>
        ) : (
          <>
            <span className="font-label text-xs sm:text-sm font-semibold text-slate-900 tabular-nums">
              {summary.text}
            </span>

            <div className="flex items-center gap-2 shrink-0">
              <label
                htmlFor="absent-toggle"
                className="font-label text-xs font-medium text-slate-700 cursor-pointer select-none"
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
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  absentOnly ? 'bg-blue-600' : 'bg-slate-300/90'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                    absentOnly ? 'translate-x-[19px]' : 'translate-x-[3px]'
                  }`}
                />
              </button>
            </div>
          </>
        )}
      </section>

      {/* Compact Class Roster Cards */}
      <section aria-label="Class student roster" className="flex-1 flex flex-col gap-1.5">
        {isLoading && students.length === 0 ? (
          <div className="flex flex-col gap-1.5" aria-label="Loading class roster">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                aria-hidden="true"
                className="rounded-xl bg-white border border-slate-200 px-3 py-2.5 shadow-sm flex items-center justify-between gap-2.5 animate-pulse"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-full bg-slate-200 shrink-0" />
                  <div className="flex flex-col gap-1.5 flex-1 min-w-0">
                    <div className="h-3.5 w-32 max-w-full rounded bg-slate-200" />
                    <div className="h-2.5 w-40 max-w-full rounded bg-slate-100" />
                  </div>
                </div>
                <div className="h-7 w-20 rounded-lg bg-blue-100/80 shrink-0" />
              </div>
            ))}
          </div>
        ) : classRoster.length === 0 ? (
          <div className="rounded-xl bg-white border border-slate-200 p-6 text-center flex flex-col items-center gap-1.5 shadow-sm">
            <span className="material-symbols-outlined text-[24px] text-emerald-600" aria-hidden="true">
              check_circle
            </span>
            <p className="font-body text-xs sm:text-sm text-slate-600">
              {absentOnly
                ? `No absent students in ${selectedClass}.`
                : `No students enrolled in ${selectedClass} yet.`}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {classRoster.map((student) => {
              const isAbsent = student.status === 'absent';
              const isFullPresent = student.status === 'present';
              const isNoMorning = student.status === 'no_morning';
              const isUpdating = updatingId === student.id;

              return (
                <article
                  key={student.id}
                  className="rounded-xl bg-white border border-slate-200/90 px-3 py-2.5 shadow-sm flex items-center justify-between gap-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <StudentAvatar
                      name={student.name}
                      avatarUrl={student.avatarUrl}
                      sizeClass="w-9 h-9"
                      borderClass="border border-slate-200"
                    />
                    <div className="flex flex-col min-w-0 gap-0.5">
                      <h2 className="font-body text-sm font-semibold text-slate-900 leading-tight truncate">
                        {student.name}
                      </h2>
                      <div className="flex items-center flex-wrap gap-x-2.5 gap-y-0.5 font-label text-[11px] tabular-nums">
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

                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => handleToggleStatus(student.id)}
                    title={
                      isAbsent
                        ? 'Mark student checked in'
                        : "Clear today's attendance (mark absent)"
                    }
                    className={`inline-flex items-center justify-center rounded-lg px-3 h-8 font-label text-xs font-semibold tracking-tight shrink-0 transition-all hover:opacity-90 active:scale-[0.97] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isAbsent
                        ? 'bg-red-100 text-red-800 border border-red-200'
                        : isFullPresent
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                          : isNoMorning
                            ? 'bg-orange-100 text-orange-900 border border-orange-200'
                            : 'bg-amber-100 text-amber-900 border border-amber-200'
                    }`}
                  >
                    {isUpdating
                      ? 'Saving...'
                      : isAbsent
                        ? 'Absent'
                        : isFullPresent
                          ? 'Present'
                          : isNoMorning
                            ? 'Exit Only'
                            : 'Checked In'}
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
