/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { AppSplashOverlay } from './components/AppSplashOverlay';
import { NAV_ITEMS, NavigationDrawer } from './components/NavigationDrawer';
import { OakridgeShieldLogo } from './components/OakridgeShieldLogo';
import { APP_CONFIG } from './config/appConfig';
import { AttendanceProvider, useAttendance } from './context/AttendanceContext';
import { AdminDashboardScreen } from './screens/AdminDashboardScreen';
import { FaceEnrollmentScreen } from './screens/FaceEnrollmentScreen';
import { GateKioskScreen } from './screens/GateKioskScreen';
import { TeacherClassScreen } from './screens/TeacherClassScreen';

const AppShell: React.FC = () => {
  const { activeScreen, navigateTo, isMuted, toggleMute } = useAttendance();
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-body antialiased flex flex-col">
      <AppSplashOverlay />
      {/* Unified High-Contrast Top Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => navigateTo('kiosk')}
            className="flex items-center gap-2.5 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-lg min-h-[44px] pr-1"
          >
            <OakridgeShieldLogo size="sm" />
            <span className="font-title text-base sm:text-lg font-bold text-slate-900 leading-tight truncate">
              {APP_CONFIG.schoolName}
            </span>
          </button>

          {/* Desktop / Tablet 4-Screen Switcher */}
          <nav
            aria-label="Screen switcher"
            className="hidden md:flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200 shrink-0"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-label text-[13px] font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 min-h-[40px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-[18px] ${
                      isActive ? 'material-symbols-filled' : ''
                    }`}
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                  {item.badge && (
                    <span
                      className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-label leading-none ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Header Controls: Visible Sound Toggle + Mobile Menu */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleMute}
              aria-pressed={!isMuted}
              aria-label={isMuted ? 'Unmute voice and chimes' : 'Mute voice and chimes'}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 min-h-[44px] font-label text-xs font-semibold border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                isMuted
                  ? 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200/70'
                  : 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {isMuted ? 'volume_off' : 'volume_up'}
              </span>
              <span>{isMuted ? 'Muted' : 'Sound On'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open screen navigation menu"
              className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 text-slate-900 hover:bg-slate-200/70 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <span className="material-symbols-outlined text-[22px]">menu</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 px-3 sm:px-4 py-5 pb-24 md:pb-10">
        {activeScreen === 'kiosk' && <GateKioskScreen />}
        {activeScreen === 'enroll' && <FaceEnrollmentScreen />}
        {activeScreen === 'admin' && (
          <AdminDashboardScreen onOpenMenu={() => setDrawerOpen(true)} />
        )}
        {activeScreen === 'teacher' && <TeacherClassScreen />}
      </main>

      {/* Mobile Fixed Bottom Screen Switcher (clean centered icon + label, no corner badges) */}
      <nav
        aria-label="Mobile screen switcher"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200"
      >
        <div className="max-w-lg mx-auto grid grid-cols-4 items-center h-[68px]">
          {NAV_ITEMS.map((item) => {
            const isActive = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center h-full gap-1 px-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${
                  isActive ? 'text-blue-600' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span
                  className={`material-symbols-outlined text-[22px] ${
                    isActive ? 'material-symbols-filled' : ''
                  }`}
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
                <span className="font-label text-[11px] font-semibold leading-tight whitespace-nowrap truncate max-w-full">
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
