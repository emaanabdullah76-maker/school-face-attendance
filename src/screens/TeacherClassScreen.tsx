import React, { useMemo, useState } from 'react';
import { StudentAvatar } from '../components/StudentAvatar';
import { SupabasePermissionBanner } from '../components/SupabasePermissionBanner';
import { useAttendance } from '../context/AttendanceContext';
import { CLASS_COHORTS } from '../data/initialData';

export const TeacherClassScreen: React.FC = () => {
  const { students, currentTime, getClassSummary, toggleTeacherStudentStatus } = useAttendance();
  const [selectedClass, setSelectedClass] = useState<string>('Grade 10-A');
  const [absentOnly, setAbsentOnly] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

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
    <div className="w-full max-w-md mx-auto flex flex-col gap-gutter-md">
      {/* Top Header: Teacher Greeting & Today's Date */}
      <header className="flex items-center justify-between gap-gutter-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-gutter-md py-gutter-md shadow-sm">
        <div className="flex flex-col gap-gutter-xs min-w-0">
          <div className="flex items-center gap-gutter-sm">
            <h1 className="font-headline text-headline-md text-light-on-surface leading-tight">
              Good morning, Mr. Ali
            </h1>
          </div>
          <div className="flex items-center gap-gutter-sm">
            <p className="font-body text-body-md text-light-on-surface-variant">
              {formattedDate}
            </p>
            <span className="inline-flex items-center rounded-full bg-amber-container text-on-amber-container px-gutter-sm py-0.5 font-label text-[11px] shrink-0">
              Phase 2
            </span>
          </div>
        </div>
        <div className="w-10 h-10 rounded-full bg-light-primary-container text-light-on-primary-container flex items-center justify-center shrink-0">
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
            school
          </span>
        </div>
      </header>

      <SupabasePermissionBanner />

      {statusError && (
        <div
          role="alert"
          className="rounded-lg bg-light-error-container text-light-on-error-container px-gutter-md py-gutter-sm font-body text-body-md"
        >
          {statusError}
        </div>
      )}

      {/* Horizontal Scrollable Class Selector Pills */}
      <nav aria-label="Class selector" className="flex items-center gap-gutter-sm overflow-x-auto no-scrollbar">
        {CLASS_COHORTS.map((cohort) => {
          const isSelected = selectedClass === cohort.classKey;
          return (
            <button
              key={cohort.classKey}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelectedClass(cohort.classKey)}
              className={`inline-flex items-center justify-center rounded-full px-gutter-md py-gutter-sm font-label text-label-lg transition-colors duration-150 ease-out shrink-0 min-h-[40px] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                isSelected
                  ? 'bg-light-primary text-light-on-primary shadow-sm'
                  : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <span>{cohort.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Summary Bar: "26 Present · 2 Absent" (Left) + "Absent Only" Toggle Switch (Right) */}
      <section
        aria-label="Class attendance summary"
        className="flex items-center justify-between gap-gutter-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-lg px-gutter-md py-gutter-sm shadow-sm min-h-[52px]"
      >
        <span className="font-label text-label-lg text-light-on-surface tabular-nums">
          {summary.text}
        </span>

        <div className="flex items-center gap-gutter-sm shrink-0">
          <label
            htmlFor="absent-toggle"
            className="font-label text-label-md text-light-on-surface-variant cursor-pointer select-none"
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
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
              absentOnly ? 'bg-light-primary' : 'bg-light-surface-container-high'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-light-surface-bright shadow-sm transition-transform duration-150 ease-out ${
                absentOnly ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </section>

      {/* Main List: Vertical Student Cards */}
      <section aria-label="Class student roster" className="flex-1 flex flex-col gap-gutter-sm">
        {classRoster.length === 0 ? (
          <div className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg text-center flex flex-col items-center gap-gutter-xs">
            <span className="material-symbols-outlined text-[28px] text-success" aria-hidden="true">
              check_circle
            </span>
            <p className="font-body text-body-md text-light-on-surface-variant">
              No absent students in {selectedClass}.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-gutter-sm">
            {classRoster.map((student) => {
              const isAbsent = student.status === 'absent';
              const gateSubtitle = isAbsent
                ? 'Gate Entry · Not arrived'
                : `Gate Entry · ${student.checkInTime ?? '07:58 AM'}`;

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
                      <h2 className="font-body text-title-md text-light-on-surface leading-tight truncate">
                        {student.name}
                      </h2>
                      <span
                        className={`font-body text-body-md tabular-nums truncate ${
                          isAbsent ? 'text-light-outline' : 'text-light-on-surface-variant'
                        }`}
                      >
                        {gateSubtitle}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleStatus(student.id)}
                    title={isAbsent ? 'Mark student present' : 'Mark student absent'}
                    className={`inline-flex items-center rounded-full px-gutter-md py-gutter-xs font-label text-label-md shrink-0 min-h-[32px] transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                      isAbsent
                        ? 'bg-light-error-container text-light-on-error-container'
                        : 'bg-success-container text-on-success-container'
                    }`}
                  >
                    {isAbsent ? 'Absent' : 'Present'}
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
