/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { NAV_ITEMS, NavigationDrawer } from './components/NavigationDrawer';
import { OakridgeShieldLogo } from './components/OakridgeShieldLogo';
import { AttendanceProvider, useAttendance } from './context/AttendanceContext';
import { AdminDashboardScreen } from './screens/AdminDashboardScreen';
import { FaceEnrollmentScreen } from './screens/FaceEnrollmentScreen';
import { GateKioskScreen } from './screens/GateKioskScreen';
import { TeacherClassScreen } from './screens/TeacherClassScreen';

const AppShell: React.FC = () => {
  const { activeScreen, navigateTo } = useAttendance();
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="min-h-screen bg-light-background text-light-on-background font-body antialiased flex flex-col">
      {/* Unified Top Screen Switcher Bar (Desktop / Tablet) */}
      <header className="sticky top-0 z-30 bg-light-surface-container-lowest/95 backdrop-blur-md border-b border-light-outline-variant">
        <div className="max-w-5xl mx-auto px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-md">
          <button
            type="button"
            onClick={() => navigateTo('kiosk')}
            className="flex items-center gap-gutter-sm shrink-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-md"
          >
            <OakridgeShieldLogo size="sm" />
            <span className="font-title text-title-md text-light-on-surface leading-tight whitespace-nowrap">
              Oakridge Academy
            </span>
          </button>

          {/* Clean 4-Screen Switcher */}
          <nav
            aria-label="Screen switcher"
            className="hidden md:flex items-center gap-gutter-xs p-gutter-xs rounded-full bg-light-surface-container-low border border-light-outline-variant"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex items-center gap-gutter-xs rounded-full px-gutter-md py-1.5 font-label text-label-md transition-colors duration-150 ease-out whitespace-nowrap shrink-0 min-h-[36px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                    isActive
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-[16px] ${
                      isActive ? 'material-symbols-filled' : ''
                    }`}
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                  <span>{item.shortLabel}</span>
                  {item.badge && (
                    <span
                      className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-label leading-none ${
                        isActive
                          ? 'bg-light-on-primary/20 text-light-on-primary'
                          : 'bg-amber-container text-on-amber-container'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Mobile Quick Drawer Button */}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open screen navigation menu"
            className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low text-light-on-surface hover:bg-light-surface-container transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <span className="material-symbols-outlined text-[20px]">menu</span>
          </button>
        </div>
      </header>

      {/* Portrait-Friendly Screen Canvas */}
      <main className="flex-1 px-gutter-md py-gutter-md pb-24 md:pb-gutter-xl">
        {activeScreen === 'kiosk' && <GateKioskScreen />}
        {activeScreen === 'enroll' && <FaceEnrollmentScreen />}
        {activeScreen === 'admin' && (
          <AdminDashboardScreen onOpenMenu={() => setDrawerOpen(true)} />
        )}
        {activeScreen === 'teacher' && <TeacherClassScreen />}
      </main>

      {/* Mobile Fixed Bottom Screen Switcher */}
      <nav
        aria-label="Mobile screen switcher"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-light-surface-container-lowest/95 backdrop-blur-md border-t border-light-outline-variant"
      >
        <div className="max-w-md mx-auto grid grid-cols-4 items-center h-16">
          {NAV_ITEMS.map((item) => {
            const isActive = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center h-full gap-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-light-primary ${
                  isActive
                    ? 'text-light-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {item.badge && (
                  <span className="absolute top-1 right-1.5 rounded-full bg-amber-container text-on-amber-container px-1 text-[9px] font-label leading-tight">
                    P2
                  </span>
                )}
                <span
                  className={`material-symbols-outlined text-[22px] ${
                    isActive ? 'material-symbols-filled' : ''
                  }`}
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
                <span className="font-label text-[10px] leading-tight tracking-tight whitespace-nowrap truncate max-w-[82px]">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <NavigationDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </div>
  );
};

export default function App() {
  return (
    <AttendanceProvider>
      <AppShell />
    </AttendanceProvider>
  );
}
