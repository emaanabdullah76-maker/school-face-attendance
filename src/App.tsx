/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { AppAuthGate } from './components/AppAuthGate';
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
  const { authUser, isAdmin, isPrimaryAdmin, signOut, activeScreen, navigateTo, isMuted, toggleMute } =
    useAttendance();
  const [drawerOpen, setDrawerOpen] = useState(false);

  if (!authUser) {
    return (
      <>
        <AppSplashOverlay />
        <AppAuthGate />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-body antialiased flex flex-col">
      <AppSplashOverlay />
      {/* Unified Apple-Inspired Frosted Top Header */}
      <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-xl border-b border-slate-200/80">
        <div className="max-w-5xl mx-auto px-3 sm:px-4 py-2 flex items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => navigateTo('kiosk')}
            className="flex items-center gap-2 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 rounded-xl min-h-[38px] pr-1 active:scale-[0.98] transition-transform"
          >
            <OakridgeShieldLogo size="sm" />
            <span className="font-title text-sm sm:text-base font-bold text-slate-950 leading-tight tracking-tight truncate">
              {APP_CONFIG.schoolName}
            </span>
          </button>

          {/* Desktop / Tablet Precision Segmented Switcher */}
          <nav
            aria-label="Screen switcher"
            className="hidden md:flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 border border-slate-200/90 shrink-0"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeScreen === item.id;
              const isRestricted = item.adminOnly && !isAdmin;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  title={isRestricted ? 'Admin access required' : item.label}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 h-7 font-label text-xs font-semibold tracking-tight transition-all duration-150 whitespace-nowrap shrink-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${
                    isActive
                      ? 'bg-white text-slate-950 border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                      : isRestricted
                        ? 'text-slate-400 border border-transparent hover:text-slate-700 hover:bg-white/50'
                        : 'text-slate-600 border border-transparent hover:text-slate-950 hover:bg-white/50'
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-[14px] ${
                      isActive ? 'material-symbols-filled text-indigo-600' : ''
                    }`}
                    aria-hidden="true"
                  >
                    {isRestricted ? 'lock' : item.icon}
                  </span>
                  <span>{item.label}</span>
                  {item.badge && (
                    <span className="inline-flex items-center rounded px-1 py-0.5 text-[9px] font-label leading-none bg-amber-100 text-amber-800">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Header Controls: Compact Precision Utility Buttons */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleMute}
              aria-pressed={!isMuted}
              aria-label={isMuted ? 'Unmute voice and chimes' : 'Mute voice and chimes'}
              className={`inline-flex items-center justify-center gap-1 rounded-md px-2 h-7 font-label text-[11px] font-semibold tracking-tight border transition-all duration-150 whitespace-nowrap active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${
                isMuted
                  ? 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 shadow-[0_1px_1px_rgba(15,23,42,0.04)]'
                  : 'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100/70'
              }`}
            >
              <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                {isMuted ? 'volume_off' : 'volume_up'}
              </span>
              <span className="hidden sm:inline">{isMuted ? 'Muted' : 'Sound'}</span>
            </button>

            <button
              type="button"
              onClick={signOut}
              title={`Signed in as ${authUser.name} (${isPrimaryAdmin ? 'Primary Admin' : isAdmin ? 'Admin' : 'Member'}) — Click to Sign Out`}
              className="inline-flex items-center justify-center gap-1 rounded-md bg-white border border-slate-200 text-slate-700 px-2 h-7 font-label text-[11px] font-semibold tracking-tight shadow-[0_1px_1px_rgba(15,23,42,0.04)] hover:bg-slate-50 hover:border-slate-300 active:scale-[0.97] transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
            >
              <span
                className={`inline-block w-1.5 h-1.5 rounded-sm ${
                  isAdmin ? 'bg-indigo-600' : 'bg-emerald-500'
                }`}
                aria-hidden="true"
              />
              <span>{isPrimaryAdmin ? 'Primary Admin' : isAdmin ? 'Admin' : 'Member'}</span>
              <span className="material-symbols-outlined text-[13px] text-slate-400" aria-hidden="true">
                logout
              </span>
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open screen navigation menu"
              className="md:hidden inline-flex items-center justify-center w-7 h-7 rounded-md bg-white border border-slate-200 text-slate-700 shadow-[0_1px_1px_rgba(15,23,42,0.04)] hover:bg-slate-50 active:scale-95 transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
            >
              <span className="material-symbols-outlined text-[16px]">menu</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 px-3 sm:px-4 py-4 sm:py-5 pb-24 md:pb-10">
        {activeScreen === 'kiosk' && <GateKioskScreen />}
        {activeScreen === 'enroll' && <FaceEnrollmentScreen />}
        {activeScreen === 'admin' && (
          <AdminDashboardScreen onOpenMenu={() => setDrawerOpen(true)} />
        )}
        {activeScreen === 'teacher' && <TeacherClassScreen />}
      </main>

      {/* Mobile Frosted Apple Bottom Tab Bar */}
      <nav
        aria-label="Mobile screen switcher"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/88 backdrop-blur-xl border-t border-slate-200/80"
      >
        <div className="max-w-lg mx-auto grid grid-cols-4 items-center h-[60px]">
          {NAV_ITEMS.map((item) => {
            const isActive = activeScreen === item.id;
            const isRestricted = item.adminOnly && !isAdmin;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center h-full gap-0.5 px-1 transition-all duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-600 ${
                  isActive
                    ? 'text-indigo-600'
                    : isRestricted
                      ? 'text-slate-400 hover:text-slate-700'
                      : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <span
                  className={`material-symbols-outlined text-[20px] ${
                    isActive ? 'material-symbols-filled' : ''
                  }`}
                  aria-hidden="true"
                >
                  {isRestricted ? 'lock' : item.icon}
                </span>
                <span className="font-label text-[10px] font-semibold tracking-tight leading-tight whitespace-nowrap truncate max-w-full">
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
