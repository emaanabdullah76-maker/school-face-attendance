import {
  AdminAccessRequestSummary,
  AuthUser,
  GeneratedStaffCredentials,
  LoginAsMode,
  StaffAccountSummary,
} from '../types/attendance';

export function extractErrorMessage(
  err: unknown,
  fallback = 'An unexpected error occurred.',
): string {
  if (typeof err === 'string') {
    const trimmed = err.trim();
    return trimmed && trimmed !== '[object Object]' ? trimmed : fallback;
  }

  if (err instanceof Error) {
    const msg = err.message?.trim();
    return msg && msg !== '[object Object]' ? msg : fallback;
  }

  if (typeof err === 'object' && err !== null) {
    const obj = err as Record<string, unknown>;
    if (obj.error !== undefined) {
      const nested = extractErrorMessage(obj.error, '');
      if (nested) {
        if (
          typeof obj.error === 'object' &&
          obj.error !== null &&
          typeof (obj.error as Record<string, unknown>).code === 'string'
        ) {
          const code = String((obj.error as Record<string, unknown>).code);
          return nested.includes(code) ? nested : `${nested} (${code})`;
        }
        return nested;
      }
    }
    if (typeof obj.message === 'string' && obj.message.trim() && obj.message !== '[object Object]') {
      return obj.message.trim();
    }
    if (typeof obj.msg === 'string' && obj.msg.trim()) {
      return obj.msg.trim();
    }
    if (typeof obj.details === 'string' && obj.details.trim()) {
      return obj.details.trim();
    }
    try {
      const serialized = JSON.stringify(obj);
      if (serialized && serialized !== '{}' && serialized !== '[object Object]') {
        return serialized.length > 220 ? `${serialized.slice(0, 217)}...` : serialized;
      }
    } catch {
      return fallback;
    }
  }

  return fallback;
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const rawText = await res.text().catch(() => '');
  let parsed: unknown = null;

  if (rawText.trim().length > 0) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const looksLikeHtml =
        rawText.trimStart().startsWith('<') ||
        (res.headers.get('content-type') || '').toLowerCase().includes('text/html');
      if (looksLikeHtml) {
        throw new Error(
          `Auth API returned an HTML page instead of JSON (HTTP ${res.status}). Check that Vercel /api routes are deployed.`,
        );
      }
      if (!res.ok) {
        const snippet = rawText.trim().slice(0, 140);
        throw new Error(snippet || `Request failed (HTTP ${res.status}).`);
      }
      throw new Error(`Unexpected non-JSON response from auth server (HTTP ${res.status}).`);
    }
  }

  if (!res.ok) {
    const message = extractErrorMessage(parsed, `Request failed (HTTP ${res.status}).`);
    throw new Error(message);
  }

  if (parsed === null || typeof parsed !== 'object') {
    throw new Error(`Empty response from auth server (HTTP ${res.status}).`);
  }

  return parsed as T;
}

export interface AuthStatusResponse {
  hasAdmin: boolean;
  setupRequired?: boolean;
  sql?: string;
  error?: string;
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const res = await fetch('/api/auth/status', {
    method: 'GET',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  return parseJsonResponse<AuthStatusResponse>(res);
}

export async function setupFirstAdmin(params: {
  name: string;
  password: string;
  pin: string;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch('/api/auth/setup-admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(params),
  });
  return parseJsonResponse<{ token: string; user: AuthUser }>(res);
}

export async function loginWithPasswordPin(params: {
  password: string;
  pin: string;
  loginAs?: LoginAsMode;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(params),
  });
  return parseJsonResponse<{ token: string; user: AuthUser }>(res);
}

export async function submitAdminAccountRequest(params: {
  name: string;
  note?: string;
  password: string;
  pin: string;
}): Promise<{ requested: boolean; request: AdminAccessRequestSummary }> {
  const res = await fetch('/api/auth/request-admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(params),
  });
  return parseJsonResponse<{ requested: boolean; request: AdminAccessRequestSummary }>(res);
}

export async function fetchAdminRequests(token: string): Promise<AdminAccessRequestSummary[]> {
  const res = await fetch('/api/auth/admin-requests', {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  const data = await parseJsonResponse<{ requests: AdminAccessRequestSummary[] }>(res);
  return data.requests;
}

export async function approveAdminRequest(token: string, requestId: string): Promise<void> {
  const res = await fetch(`/api/auth/admin-requests/${encodeURIComponent(requestId)}/approve`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  await parseJsonResponse<{ approved: boolean }>(res);
}

export async function declineAdminRequest(token: string, requestId: string): Promise<void> {
  const res = await fetch(`/api/auth/admin-requests/${encodeURIComponent(requestId)}`, {
    method: 'DELETE',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  await parseJsonResponse<{ declined: boolean }>(res);
}

export async function fetchStaffAccounts(token: string): Promise<StaffAccountSummary[]> {
  const res = await fetch('/api/auth/staff', {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  const data = await parseJsonResponse<{ accounts: StaffAccountSummary[] }>(res);
  return data.accounts;
}

export async function createStaffAccount(
  token: string,
  params: {
    name: string;
    role?: 'staff' | 'admin';
    customPassword?: string;
    customPin?: string;
  },
): Promise<GeneratedStaffCredentials> {
  const res = await fetch('/api/auth/staff', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });
  return parseJsonResponse<GeneratedStaffCredentials>(res);
}

export async function regenerateStaffCredentials(
  token: string,
  accountId: string,
): Promise<GeneratedStaffCredentials> {
  const res = await fetch(`/api/auth/staff/${encodeURIComponent(accountId)}/regenerate`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  return parseJsonResponse<GeneratedStaffCredentials>(res);
}

export async function deleteStaffAccount(token: string, accountId: string): Promise<void> {
  const res = await fetch(`/api/auth/staff/${encodeURIComponent(accountId)}`, {
    method: 'DELETE',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  await parseJsonResponse<{ removed: boolean }>(res);
}
