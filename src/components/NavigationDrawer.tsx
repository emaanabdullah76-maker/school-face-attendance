import React from 'react';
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
    shortLabel: 'Enroll Student',
    subtitle: '5-Angle 3D Face Setup',
    icon: 'face_retouching_natural',
  },
  {
    id: 'admin',
    label: 'Admin Dashboard',
    shortLabel: 'Admin Dashboard',
    subtitle: 'School KPIs & Gate Activity',
    icon: 'dashboard',
  },
  {
    id: 'teacher',
    label: 'Teacher View',
    shortLabel: 'Teacher View',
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
        className="fixed inset-0 bg-light-inverse-surface/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 w-80 max-w-[85vw] h-full bg-light-surface-container-lowest border-l border-light-outline-variant shadow-xl p-gutter-lg flex flex-col justify-between">
        <div className="flex flex-col gap-gutter-lg">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              <OakridgeShieldLogo />
              <div className="flex flex-col">
                <span className="font-title text-title-md text-light-on-surface leading-tight">
                  Oakridge Academy
                </span>
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Attendance Suite
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation menu"
              className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container-low text-light-on-surface hover:bg-light-surface-container transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>

          <nav className="flex flex-col gap-gutter-sm" aria-label="Primary application screens">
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
                  className={`w-full flex items-center justify-between gap-gutter-sm rounded-md px-gutter-md py-gutter-sm text-left transition-colors duration-150 ease-out min-h-[52px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                    isActive
                      ? 'bg-light-primary-container text-light-on-primary-container'
                      : 'bg-light-surface-container-low/60 text-light-on-surface hover:bg-light-surface-container'
                  }`}
                >
                  <div className="flex items-center gap-gutter-md min-w-0">
                    <span
                      className={`material-symbols-outlined text-[20px] shrink-0 ${
                        isActive ? 'material-symbols-filled' : ''
                      }`}
                      aria-hidden="true"
                    >
                      {item.icon}
                    </span>
                    <div className="flex flex-col min-w-0">
                      <span className="font-label text-label-lg truncate">{item.label}</span>
                      <span className="font-body text-label-md opacity-80 truncate">
                        {item.subtitle}
                      </span>
                    </div>
                  </div>
                  {item.badge && (
                    <span className="inline-flex items-center rounded-full bg-amber-container text-on-amber-container px-gutter-sm py-0.5 font-label text-[11px] shrink-0">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-sm">
          <button
            type="button"
            onClick={() => {
              refreshData();
              onClose();
            }}
            className="w-full inline-flex items-center justify-center gap-gutter-sm rounded-md border border-light-outline-variant bg-light-surface-container-low text-light-on-surface px-gutter-md py-gutter-sm font-label text-label-md hover:bg-light-surface-container transition-colors min-h-[44px]"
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
