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
  adminOnly?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'kiosk',
    label: 'Gate Kiosk',
    shortLabel: 'Gate Kiosk',
    subtitle: `${APP_CONFIG.gateName} · Entry/Exit Scanner`,
    icon: 'center_focus_strong',
  },
  {
    id: 'teacher',
    label: 'Teacher View',
    shortLabel: 'Teacher',
    subtitle: 'Class Absence Checker',
    icon: 'school',
  },
  {
    id: 'enroll',
    label: 'Enroll Student',
    shortLabel: 'Enroll',
    subtitle: '3D Face Setup',
    icon: 'face_retouching_natural',
    adminOnly: true,
  },
  {
    id: 'admin',
    label: 'Admin Dashboard',
    shortLabel: 'Admin',
    subtitle: 'Students, Keys & Reports',
    icon: 'dashboard',
    adminOnly: true,
  },
];

interface NavigationDrawerProps {
  open: boolean;
  onClose: () => void;
}

export const NavigationDrawer: React.FC<NavigationDrawerProps> = ({ open, onClose }) => {
  const { authUser, isAdmin, isPrimaryAdmin, signOut, activeScreen, navigateTo, refreshData } =
    useAttendance();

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
                <span className="font-label text-xs text-slate-500 truncate">
                  {authUser
                    ? `${authUser.name} · ${isPrimaryAdmin ? 'Primary Admin' : isAdmin ? 'Admin' : 'Member'}`
                    : 'Attendance Suite'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation menu"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 active:scale-95 transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>

          <nav className="flex flex-col gap-1.5" aria-label="Primary application screens">
            {NAV_ITEMS.map((item) => {
              const isActive = activeScreen === item.id;
              const isRestricted = item.adminOnly && !isAdmin;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    navigateTo(item.id);
                    onClose();
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left transition-all active:scale-[0.98] min-h-[46px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    isActive
                      ? 'bg-blue-50/90 border border-blue-200 text-blue-950 shadow-xs'
                      : 'bg-white border border-slate-200/80 text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`material-symbols-outlined text-[18px] shrink-0 ${
                        isActive
                          ? 'material-symbols-filled text-blue-600'
                          : isRestricted
                            ? 'text-slate-400'
                            : 'text-slate-600'
                      }`}
                      aria-hidden="true"
                    >
                      {isRestricted ? 'lock' : item.icon}
                    </span>
                    <div className="flex flex-col min-w-0">
                      <span className="font-label text-sm font-semibold tracking-tight truncate">
                        {item.label}
                      </span>
                      <span className="font-body text-xs text-slate-500 truncate">
                        {item.subtitle}
                      </span>
                    </div>
                  </div>
                  {item.adminOnly && (
                    <span className="inline-flex items-center rounded-md bg-blue-100/90 text-blue-800 px-2 py-0.5 font-label text-[10px] font-semibold shrink-0">
                      Admin
                    </span>
                  )}
                  {!item.adminOnly && item.badge && (
                    <span className="inline-flex items-center rounded-md bg-amber-100 text-amber-900 px-2 py-0.5 font-label text-[10px] font-semibold shrink-0">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-3 border-t border-slate-200 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              refreshData();
              onClose();
            }}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 px-4 h-10 font-label text-sm font-semibold tracking-tight shadow-xs hover:bg-slate-50 active:scale-[0.98] transition-all"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              sync
            </span>
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              signOut();
            }}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 text-red-700 px-4 h-10 font-label text-sm font-semibold tracking-tight hover:bg-red-100 active:scale-[0.98] transition-all"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              logout
            </span>
            <span>Sign Out</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
