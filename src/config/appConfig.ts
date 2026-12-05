/**
 * Central application configuration.
 * Override Admin credentials via environment variables (VITE_ADMIN_PASSWORD, VITE_ADMIN_PIN)
 * or adjust the fallback defaults below.
 */
const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};

export const APP_CONFIG = {
  schoolName: 'Emaan Attendance sys',
  gateName: 'North Gate',
  adminPassword: env.VITE_ADMIN_PASSWORD?.trim() || 'oakridge-admin',
  adminPin: env.VITE_ADMIN_PIN?.trim() || '2026',
  adminSessionStorageKey: 'oakridge_admin_unlocked_v1',
};
