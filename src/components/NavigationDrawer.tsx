import React from 'react';
import { APP_CONFIG } from '../config/appConfig';
import { useAttendance } from '../context/AttendanceContext';
import { ScreenId } from '../types/attendance';
import { OakridgeShieldLogo } from './OakridgeShieldLogo';

export interface NavItem {
  id: ScreenId;
  label: string;
  shortLabel: string;
  subtitle: string;
  icon: string;
  badge?: string;
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'kiosk',
    label: 'Gate Kiosk',
    shortLabel: 'Gate Kiosk',
    subtitle: 'North Gate · Entry/Exit Scanner',
    icon: 'center_focus_strong',
  },
  {
    id: 'enroll',
    label: 'Enroll Student',
    shortLabel: 'Enroll',
    subtitle: '5-Angle 3D Face Setup',
    icon: 'face_retouching_natural',
  },
  {
    id: 'admin',
    label: 'Admin Dashboard',
    shortLabel: 'Admin',
    subtitle: 'School KPIs & Daily PDF',
    icon: 'dashboard',
  },
  {
    id: 'teacher',
    label: 'Teacher View',
    shortLabel: 'Teacher',
    subtitle: 'Class Absence Checker',
    icon: 'school',
    badge: 'Phase 2',
  },
];

interface NavigationDrawerProps {
  open: boolean;
  onClose: () => void;
}

export const NavigationDrawer: React.FC<NavigationDrawerProps> = ({ open, onClose }) => {
  const { activeScreen, navigateTo, refreshData } = useAttendance();

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Navigation menu"
    >
      <div
        className="fixed inset-0 bg-slate-950/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 w-80 max-w-[85vw] h-full bg-white border-l border-slate-200 shadow-xl p-5 flex flex-col justify-between">
        <div className="flex flex-col gap-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <OakridgeShieldLogo />
              <div className="flex flex-col min-w-0">
                <span className="font-title text-base font-bold text-slate-900 leading-tight truncate">
                  {APP_CONFIG.schoolName}
                </span>
                <span className="font-label text-xs text-slate-500">Attendance Suite</span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation menu"
              className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-slate-100 text-slate-800 hover:bg-slate-200 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>

          <nav className="flex flex-col gap-2" aria-label="Primary application screens">
            {NAV_ITEMS.map((item) => {
              const isActive = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    navigateTo(item.id);
                    onClose();
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 rounded-xl px-3.5 py-3 text-left transition-colors min-h-[54px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    isActive
                      ? 'bg-blue-50 border border-blue-200 text-blue-800'
                      : 'bg-slate-50 border border-slate-200/70 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`material-symbols-outlined text-[20px] shrink-0 ${
                        isActive ? 'material-symbols-filled text-blue-600' : 'text-slate-600'
                      }`}
                      aria-hidden="true"
                    >
                      {item.icon}
                    </span>
                    <div className="flex flex-col min-w-0">
                      <span className="font-label text-sm font-semibold truncate">{item.label}</span>
                      <span className="font-body text-xs text-slate-500 truncate">
                        {item.subtitle}
                      </span>
                    </div>
                  </div>
                  {item.badge && (
                    <span className="inline-flex items-center rounded-md bg-amber-100 text-amber-900 px-2 py-0.5 font-label text-[11px] font-semibold shrink-0">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-slate-200 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              refreshData();
              onClose();
            }}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-100 text-slate-900 px-4 py-3 font-label text-sm font-semibold hover:bg-slate-200 transition-colors min-h-[48px]"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              sync
            </span>
            <span>Refresh Live Data</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
