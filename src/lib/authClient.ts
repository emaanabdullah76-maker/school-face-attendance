import {
  AdminAccessRequestSummary,
  AuthUser,
  GeneratedStaffCredentials,
  LoginAsMode,
  StaffAccountSummary,
} from '../types/attendance';

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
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
