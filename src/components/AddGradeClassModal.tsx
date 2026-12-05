import React, { useState } from 'react';
import { useAttendance } from '../context/AttendanceContext';

interface AddGradeClassModalProps {
  open: boolean;
  onClose: () => void;
}

export const AddGradeClassModal: React.FC<AddGradeClassModalProps> = ({ open, onClose }) => {
  const { addClass } = useAttendance();
  const [gradeName, setGradeName] = useState('');
  const [section, setSection] = useState('');
  const [room, setRoom] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradeName.trim()) {
      setError('Please enter a grade or class name (for example, Grade 6).');
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      await addClass({ gradeName, section, room });
      setGradeName('');
      setSection('');
      setRoom('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save grade/class to Supabase.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-grade-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 id="add-grade-title" className="font-title text-xl font-bold text-slate-900">
              Add Grade / Class
            </h2>
            <p className="font-body text-xs text-slate-500">
              Saved to Supabase and synced to Admin & Enrollment dropdowns
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 inline-flex items-center justify-center transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-red-50 border border-red-200 text-red-800 px-4 py-3 font-body text-sm"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="new-grade-name" className="font-label text-sm font-semibold text-slate-800">
              Grade / Class Name
            </label>
            <input
              id="new-grade-name"
              type="text"
              value={gradeName}
              onChange={(e) => setGradeName(e.target.value)}
              placeholder="e.g. Grade 6, Grade 7, Grade 8"
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-body text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 min-h-[48px]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="new-grade-section"
                className="font-label text-sm font-semibold text-slate-800"
              >
                Section (optional)
              </label>
              <input
                id="new-grade-section"
                type="text"
                value={section}
                onChange={(e) => setSection(e.target.value)}
                placeholder="e.g. Section A"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 font-body text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 min-h-[48px]"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="new-grade-room"
                className="font-label text-sm font-semibold text-slate-800"
              >
                Room (optional)
              </label>
              <input
                id="new-grade-room"
                type="text"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder="e.g. 104"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 font-body text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 min-h-[48px]"
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-200 bg-slate-100 text-slate-800 px-4 py-3 font-label text-sm font-semibold hover:bg-slate-200 transition-colors min-h-[48px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 text-white px-4 py-3 font-label text-sm font-semibold shadow-sm hover:bg-blue-700 transition-colors min-h-[48px] disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                add_circle
              </span>
              <span>{isSaving ? 'Saving...' : 'Save Grade'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
