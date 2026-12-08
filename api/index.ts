import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import express, { type NextFunction, type Request, type Response, type Router } from 'express';

export type AccountRole = 'admin' | 'staff';
export type LoginAsMode = 'member' | 'admin';

interface DbAccountRow {
  id: string;
  name: string;
  role: AccountRole;
  is_primary_admin: boolean;
  salt: string;
  password_hash: string;
  pin_hash: string;
  active: boolean;
  created_by: string;
  created_at: string;
}

interface DbAdminRequestRow {
  id: string;
  name: string;
  note: string;
  salt: string;
  password_hash: string;
  pin_hash: string;
  created_at: string;
}

interface TokenPayload {
  sub: string;
  role: AccountRole;
  isPrimaryAdmin: boolean;
  name: string;
  iat: number;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: {
    id: string;
    name: string;
    role: AccountRole;
    isPrimaryAdmin: boolean;
  };
}

// Public project URL & publishable key fallback (mirrors src/lib/supabase.ts)
const FALLBACK_SUPABASE_URL = 'https://ccswzrgavbumxkzuzfah.supabase.co';
const FALLBACK_SUPABASE_KEY = 'sb_publishable_KAIO3r8wtCab2-jsCMUMjA_5uBD74ow';

export const SUPABASE_AUTH_SQL = `CREATE TABLE IF NOT EXISTS public.app_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'staff')),
  is_primary_admin boolean NOT NULL DEFAULT false,
  salt text NOT NULL,
  password_hash text NOT NULL,
  pin_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_by text NOT NULL DEFAULT 'self-setup',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.app_sessions (
  token_hash text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES public.app_accounts(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  note text NOT NULL DEFAULT '',
  salt text NOT NULL,
  password_hash text NOT NULL,
  pin_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_accounts, public.app_sessions, public.admin_requests TO anon, authenticated, service_role;`;

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const IN_MEMORY_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

let primaryEnvClient: SupabaseClient | null = null;
let fallbackPublicClient: SupabaseClient | null = null;
let resolvedClient: SupabaseClient | null = null;

function getFallbackPublicSupabase(): SupabaseClient {
  if (!fallbackPublicClient) {
    fallbackPublicClient = createClient(FALLBACK_SUPABASE_URL, FALLBACK_SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return fallbackPublicClient;
}

function getPrimaryEnvSupabase(): SupabaseClient | null {
  const envUrl = process.env.SUPABASE_URL?.trim();
  const envKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_KEY?.trim();
  if (!envKey) {
    return null;
  }
  const targetUrl = envUrl || FALLBACK_SUPABASE_URL;
  if (targetUrl === FALLBACK_SUPABASE_URL && envKey === FALLBACK_SUPABASE_KEY) {
    return null;
  }
  if (!primaryEnvClient) {
    primaryEnvClient = createClient(targetUrl, envKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return primaryEnvClient;
}

function isKeyOrPermissionError(err: { code?: string | null; message?: string | null } | null): boolean {
  if (!err) return false;
  const code = err.code || '';
  const msg = (err.message || '').toLowerCase();
  return (
    code === '42501' ||
    code === 'PGRST301' ||
    msg.includes('permission denied') ||
    msg.includes('invalid api key') ||
    msg.includes('jwt') ||
    msg.includes('unauthorized')
  );
}

async function getServerSupabase(): Promise<SupabaseClient> {
  if (resolvedClient) {
    return resolvedClient;
  }

  const fallback = getFallbackPublicSupabase();
  let primary: SupabaseClient | null = null;
  try {
    primary = getPrimaryEnvSupabase();
  } catch {
    primary = null;
  }

  if (!primary) {
    resolvedClient = fallback;
    return fallback;
  }

  try {
    const { error: primaryErr } = await primary.from('app_accounts').select('id').limit(1);
    if (!primaryErr) {
      resolvedClient = primary;
      return primary;
    }

    if (isKeyOrPermissionError(primaryErr)) {
      const { error: fallbackErr } = await fallback.from('app_accounts').select('id').limit(1);
      if (!fallbackErr) {
        resolvedClient = fallback;
        return fallback;
      }
      return fallback;
    }

    return primary;
  } catch {
    resolvedClient = fallback;
    return fallback;
  }
}

function getConfiguredSessionSecret(): string | null {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : null;
}

function normalizeAccountName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function isValidUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

function isMissingOrDeniedTableError(err: { code?: string | null; message?: string | null } | null): boolean {
  if (!err) return false;
  const code = err.code || '';
  const msg = (err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42501' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('permission denied')
  );
}

function hashSecret(value: string, salt: string): string {
  return crypto.scryptSync(value, salt, 64).toString('hex');
}

function verifySecret(candidate: string, salt: string, expectedHex: string): boolean {
  try {
    const candidateBuf = crypto.scryptSync(candidate, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (candidateBuf.length !== expectedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(candidateBuf, expectedBuf);
  } catch {
    return false;
  }
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function signHmacToken(account: DbAccountRow, secret: string): string {
  const now = Date.now();
  const payload: TokenPayload = {
    sub: account.id,
    role: account.role,
    isPrimaryAdmin: Boolean(account.is_primary_admin),
    name: account.name,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

function verifyHmacToken(token: string, secret: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', secret)
      .update(encodedPayload)
      .digest('base64url');

    const providedBuf = Buffer.from(providedSig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (providedBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.sub || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function issueSessionToken(account: DbAccountRow): Promise<string> {
  const configuredSecret = getConfiguredSessionSecret();
  if (configuredSecret) {
    return signHmacToken(account, configuredSecret);
  }

  const opaqueToken = `s.${crypto.randomBytes(32).toString('base64url')}`;
  const tokenHash = sha256Hex(opaqueToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

  try {
    const db = await getServerSupabase();
    const { error } = await db.from('app_sessions').insert({
      token_hash: tokenHash,
      account_id: account.id,
      expires_at: expiresAt,
    });

    if (error) {
      return signHmacToken(account, IN_MEMORY_SESSION_SECRET);
    }

    return opaqueToken;
  } catch {
    return signHmacToken(account, IN_MEMORY_SESSION_SECRET);
  }
}

async function resolveAuthenticatedAccount(token: string): Promise<DbAccountRow | null> {
  const db = await getServerSupabase();

  if (token.startsWith('s.')) {
    const tokenHash = sha256Hex(token);
    const { data: sessionRow, error: sessionErr } = await db
      .from('app_sessions')
      .select('account_id, expires_at')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (sessionErr || !sessionRow) {
      return null;
    }

    const expiresMs = Date.parse(String((sessionRow as { expires_at: string }).expires_at));
    if (!Number.isFinite(expiresMs) || Date.now() > expiresMs) {
      void db.from('app_sessions').delete().eq('token_hash', tokenHash);
      return null;
    }

    const { data: acc, error: accErr } = await db
      .from('app_accounts')
      .select('*')
      .eq('id', (sessionRow as { account_id: string }).account_id)
      .eq('active', true)
      .maybeSingle();

    if (accErr || !acc) return null;
    return acc as DbAccountRow;
  }

  const secret = getConfiguredSessionSecret() || IN_MEMORY_SESSION_SECRET;
  const payload = verifyHmacToken(token, secret);
  if (!payload) return null;

  const { data: acc, error: accErr } = await db
    .from('app_accounts')
    .select('*')
    .eq('id', payload.sub)
    .eq('active', true)
    .maybeSingle();

  if (accErr || !acc) return null;
  return acc as DbAccountRow;
}

function generateReadablePassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  let partA = '';
  let partB = '';
  for (let i = 0; i < 4; i++) {
    partA += letters[crypto.randomInt(0, letters.length)];
  }
  for (let i = 0; i < 4; i++) {
    partB += digits[crypto.randomInt(0, digits.length)];
  }
  return `${partA}-${partB}`;
}

function generateFourDigitPin(existingAccounts: DbAccountRow[]): string {
  for (let attempt = 0; attempt < 30; attempt++) {
    const pin = String(crypto.randomInt(1000, 10000));
    const matchesExistingPin = existingAccounts.some(
      (acc) => acc.active && verifySecret(pin, acc.salt, acc.pin_hash),
    );
    if (!matchesExistingPin) {
      return pin;
    }
  }
  return String(crypto.randomInt(1000, 10000));
}

const loginFailuresByIp = new Map<string, { count: number; resetAt: number }>();
const adminRequestsByIp = new Map<string, { count: number; resetAt: number }>();

function checkThrottle(
  map: Map<string, { count: number; resetAt: number }>,
  ip: string,
  maxAttempts: number,
): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const entry = map.get(ip);
  if (!entry) return { allowed: true };
  if (now > entry.resetAt) {
    map.delete(ip);
    return { allowed: true };
  }
  if (entry.count >= maxAttempts) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true };
}

function recordThrottleHit(
  map: Map<string, { count: number; resetAt: number }>,
  ip: string,
  windowMs: number,
): void {
  const now = Date.now();
  const entry = map.get(ip);
  if (!entry || now > entry.resetAt) {
    map.set(ip, { count: 1, resetAt: now + windowMs });
  } else {
    entry.count += 1;
  }
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  resolveAuthenticatedAccount(token)
    .then((account) => {
      if (!account) {
        res.status(401).json({ error: 'Session expired. Please sign in again.' });
        return;
      }
      req.authUser = {
        id: account.id,
        name: account.name,
        role: account.role,
        isPrimaryAdmin: Boolean(account.is_primary_admin),
      };
      next();
    })
    .catch((err) => {
      const msg = err instanceof Error ? err.message : 'Unable to verify session.';
      res.status(500).json({ error: msg });
    });
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.authUser?.role !== 'admin') {
      res.status(403).json({ error: 'Administrator access required for this action.' });
      return;
    }
    next();
  });
}

function requirePrimaryAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  requireAdmin(req, res, () => {
    if (!req.authUser?.isPrimaryAdmin) {
      res.status(403).json({
        error: 'Only the Primary Admin (first administrator) can perform this action.',
      });
      return;
    }
    next();
  });
}

function serializeAccount(acc: DbAccountRow) {
  return {
    id: acc.id,
    name: acc.name,
    role: acc.role,
    isPrimaryAdmin: Boolean(acc.is_primary_admin),
    createdAt: acc.created_at,
    active: acc.active,
  };
}

function asyncRoute(
  handler: (req: AuthenticatedRequest, res: Response) => Promise<void>,
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    Promise.resolve(handler(req, res)).catch(next);
  };
}

export function createAuthRouter(): Router {
  const router = express.Router();

  // Check whether first-time Primary Admin account setup is needed in Supabase
  router.get(
    '/api/auth/status',
    asyncRoute(async (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const db = await getServerSupabase();
      const { data, error } = await db
        .from('app_accounts')
        .select('id')
        .eq('role', 'admin')
        .eq('active', true)
        .limit(1);

      if (error) {
        if (isMissingOrDeniedTableError(error)) {
          res.json({
            hasAdmin: false,
            setupRequired: true,
            sql: SUPABASE_AUTH_SQL,
            error: error.message,
          });
          return;
        }
        res.status(500).json({ error: `Failed to check auth status: ${error.message}` });
        return;
      }

      res.json({
        hasAdmin: Array.isArray(data) && data.length > 0,
        setupRequired: false,
      });
    }),
  );

  // One-time creation of the very first (Primary) Admin account in Supabase
  router.post(
    '/api/auth/setup-admin',
    asyncRoute(async (req: Request, res: Response) => {
      const db = await getServerSupabase();
      const { data: existingAdmins, error: checkErr } = await db
        .from('app_accounts')
        .select('id')
        .eq('role', 'admin')
        .eq('active', true)
        .limit(1);

      if (checkErr) {
        if (isMissingOrDeniedTableError(checkErr)) {
          res.status(503).json({
            error: 'Run the Supabase Auth SQL setup first before creating the Admin account.',
            setupRequired: true,
            sql: SUPABASE_AUTH_SQL,
          });
          return;
        }
        res.status(500).json({ error: `Database error: ${checkErr.message}` });
        return;
      }

      if (Array.isArray(existingAdmins) && existingAdmins.length > 0) {
        res.status(409).json({
          error: 'An Admin account is already registered. Please sign in.',
        });
        return;
      }

      const body = (req.body || {}) as { name?: unknown; password?: unknown; pin?: unknown };
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const pin = typeof body.pin === 'string' ? body.pin.trim() : '';

      if (name.length < 2 || name.length > 60) {
        res.status(400).json({ error: 'Enter an Admin name between 2 and 60 characters.' });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({ error: 'Admin password must be at least 6 characters.' });
        return;
      }
      if (!/^\d{4}$/.test(pin)) {
        res.status(400).json({ error: 'Admin PIN must be exactly 4 digits.' });
        return;
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const { data: inserted, error: insertErr } = await db
        .from('app_accounts')
        .insert({
          name,
          role: 'admin',
          is_primary_admin: true,
          salt,
          password_hash: hashSecret(password, salt),
          pin_hash: hashSecret(pin, salt),
          created_by: 'self-setup',
          active: true,
        })
        .select('*')
        .single();

      if (insertErr || !inserted) {
        res.status(500).json({
          error: `Failed to save Admin account to Supabase: ${insertErr?.message || 'Unknown error'}`,
        });
        return;
      }

      const adminAccount = inserted as DbAccountRow;
      const token = await issueSessionToken(adminAccount);

      res.status(201).json({
        token,
        user: {
          id: adminAccount.id,
          name: adminAccount.name,
          role: adminAccount.role,
          isPrimaryAdmin: true,
        },
      });
    }),
  );

  // Sign in as Member (teacher/staff) or Admin using Password + 4-digit PIN
  router.post(
    '/api/auth/login',
    asyncRoute(async (req: Request, res: Response) => {
      const clientIp = req.ip || 'unknown';
      const throttle = checkThrottle(loginFailuresByIp, clientIp, 20);
      if (!throttle.allowed) {
        res.status(429).json({
          error: `Too many failed attempts. Please wait ${throttle.retryAfterSec ?? 60} seconds.`,
        });
        return;
      }

      const body = (req.body || {}) as {
        password?: unknown;
        pin?: unknown;
        loginAs?: unknown;
      };
      const password = typeof body.password === 'string' ? body.password : '';
      const pin = typeof body.pin === 'string' ? body.pin.trim() : '';
      const loginAs: LoginAsMode | null =
        body.loginAs === 'member' || body.loginAs === 'admin' ? body.loginAs : null;

      if (!password || !/^\d{4}$/.test(pin)) {
        res.status(400).json({ error: 'Enter your password and 4-digit numeric PIN.' });
        return;
      }

      const db = await getServerSupabase();
      let query = db.from('app_accounts').select('*').eq('active', true);
      if (loginAs === 'member') {
        query = query.eq('role', 'staff');
      } else if (loginAs === 'admin') {
        query = query.eq('role', 'admin');
      }

      const { data: candidates, error: fetchErr } = await query;
      if (fetchErr) {
        if (isMissingOrDeniedTableError(fetchErr)) {
          res.status(503).json({
            error: 'Supabase auth tables are not configured yet. Run the Auth SQL setup first.',
            setupRequired: true,
            sql: SUPABASE_AUTH_SQL,
          });
          return;
        }
        res.status(500).json({ error: `Login check failed: ${fetchErr.message}` });
        return;
      }

      let matchedAccount: DbAccountRow | null = null;
      for (const acc of (candidates || []) as DbAccountRow[]) {
        const pinMatches = verifySecret(pin, acc.salt, acc.pin_hash);
        const passMatches = verifySecret(password, acc.salt, acc.password_hash);
        if (pinMatches && passMatches) {
          matchedAccount = acc;
          break;
        }
      }

      if (!matchedAccount) {
        recordThrottleHit(loginFailuresByIp, clientIp, 5 * 60 * 1000);
        const roleWord = loginAs === 'member' ? 'Member' : loginAs === 'admin' ? 'Admin' : '';
        res.status(401).json({
          error: roleWord
            ? `Incorrect ${roleWord} password or 4-digit PIN.`
            : 'Incorrect password or 4-digit PIN.',
        });
        return;
      }

      loginFailuresByIp.delete(clientIp);
      const token = await issueSessionToken(matchedAccount);
      res.json({
        token,
        user: {
          id: matchedAccount.id,
          name: matchedAccount.name,
          role: matchedAccount.role,
          isPrimaryAdmin: Boolean(matchedAccount.is_primary_admin),
        },
      });
    }),
  );

  // Submit a request for an Admin account (stored in Supabase)
  router.post(
    '/api/auth/request-admin',
    asyncRoute(async (req: Request, res: Response) => {
      const clientIp = req.ip || 'unknown';
      const throttle = checkThrottle(adminRequestsByIp, clientIp, 10);
      if (!throttle.allowed) {
        res.status(429).json({
          error: `Too many requests. Please try again in ${throttle.retryAfterSec ?? 60} seconds.`,
        });
        return;
      }

      const db = await getServerSupabase();
      const { data: admins } = await db
        .from('app_accounts')
        .select('id')
        .eq('role', 'admin')
        .eq('active', true)
        .limit(1);

      if (!admins || admins.length === 0) {
        res.status(400).json({
          error: 'No Primary Admin exists yet. Create the first Admin account directly.',
        });
        return;
      }

      const body = (req.body || {}) as {
        name?: unknown;
        note?: unknown;
        password?: unknown;
        pin?: unknown;
      };
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 120) : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const pin = typeof body.pin === 'string' ? body.pin.trim() : '';

      if (name.length < 2 || name.length > 60) {
        res.status(400).json({ error: 'Enter your full name (2–60 characters).' });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({ error: 'Choose a password of at least 6 characters.' });
        return;
      }
      if (!/^\d{4}$/.test(pin)) {
        res.status(400).json({ error: 'Choose a 4-digit numeric PIN.' });
        return;
      }

      recordThrottleHit(adminRequestsByIp, clientIp, 10 * 60 * 1000);

      const { data: existingAccountsForReq } = await db.from('app_accounts').select('name');
      const normalizedReqName = normalizeAccountName(name);
      if (
        (existingAccountsForReq || []).some(
          (acc) => normalizeAccountName(String((acc as { name: string }).name || '')) === normalizedReqName,
        )
      ) {
        res.status(409).json({ error: `An account named "${name}" is already registered.` });
        return;
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const { data: createdReq, error: reqErr } = await db
        .from('admin_requests')
        .insert({
          name,
          note,
          salt,
          password_hash: hashSecret(password, salt),
          pin_hash: hashSecret(pin, salt),
        })
        .select('id, name, note, created_at')
        .single();

      if (reqErr || !createdReq) {
        res.status(500).json({ error: `Unable to submit request: ${reqErr?.message || 'Unknown error'}` });
        return;
      }

      res.status(201).json({
        requested: true,
        request: {
          id: createdReq.id,
          name: createdReq.name,
          note: createdReq.note,
          createdAt: createdReq.created_at,
        },
      });
    }),
  );

  // Verify current Bearer session
  router.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.authUser });
  });

  // List pending Admin account requests (Primary Admin ONLY)
  router.get(
    '/api/auth/admin-requests',
    requirePrimaryAdmin,
    asyncRoute(async (_req: AuthenticatedRequest, res: Response) => {
      const db = await getServerSupabase();
      const { data, error } = await db
        .from('admin_requests')
        .select('id, name, note, created_at')
        .order('created_at', { ascending: true });

      if (error) {
        if (isMissingOrDeniedTableError(error)) {
          res.json({ requests: [] });
          return;
        }
        res.status(500).json({ error: `Failed to fetch requests: ${error.message}` });
        return;
      }

      res.json({
        requests: (data || []).map((r) => ({
          id: r.id,
          name: r.name,
          note: r.note,
          createdAt: r.created_at,
        })),
      });
    }),
  );

  // Approve a pending Admin account request (Primary Admin ONLY)
  router.post(
    '/api/auth/admin-requests/:id/approve',
    requirePrimaryAdmin,
    asyncRoute(async (req: AuthenticatedRequest, res: Response) => {
      const requestId = req.params.id;
      if (!isValidUuid(requestId)) {
        res.status(400).json({ error: 'Invalid admin request identifier.' });
        return;
      }
      const db = await getServerSupabase();
      const { data: pending, error: findErr } = await db
        .from('admin_requests')
        .select('*')
        .eq('id', requestId)
        .maybeSingle();

      if (findErr || !pending) {
        res.status(404).json({ error: 'Admin request not found or already handled.' });
        return;
      }

      const row = pending as DbAdminRequestRow;
      const { data: createdAcc, error: insertErr } = await db
        .from('app_accounts')
        .insert({
          name: row.name,
          role: 'admin',
          is_primary_admin: false,
          salt: row.salt,
          password_hash: row.password_hash,
          pin_hash: row.pin_hash,
          created_by: req.authUser?.id || 'primary-admin',
          active: true,
        })
        .select('*')
        .single();

      if (insertErr || !createdAcc) {
        res.status(500).json({ error: `Unable to approve request: ${insertErr?.message || 'Unknown error'}` });
        return;
      }

      await db.from('admin_requests').delete().eq('id', requestId);

      res.json({
        approved: true,
        account: serializeAccount(createdAcc as DbAccountRow),
      });
    }),
  );

  // Decline a pending Admin account request (Primary Admin ONLY)
  router.delete(
    '/api/auth/admin-requests/:id',
    requirePrimaryAdmin,
    asyncRoute(async (req: AuthenticatedRequest, res: Response) => {
      const requestId = req.params.id;
      if (!isValidUuid(requestId)) {
        res.status(400).json({ error: 'Invalid admin request identifier.' });
        return;
      }
      const db = await getServerSupabase();
      const { error } = await db.from('admin_requests').delete().eq('id', requestId);
      if (error) {
        res.status(500).json({ error: `Unable to decline request: ${error.message}` });
        return;
      }
      res.json({ declined: true, id: requestId });
    }),
  );

  // List all accounts from Supabase (Admin only — never exposes hashes or salts)
  router.get(
    '/api/auth/staff',
    requireAdmin,
    asyncRoute(async (_req: AuthenticatedRequest, res: Response) => {
      const db = await getServerSupabase();
      const { data, error } = await db
        .from('app_accounts')
        .select('id, name, role, is_primary_admin, created_at, active')
        .order('created_at', { ascending: true });

      if (error) {
        res.status(500).json({ error: `Failed to fetch accounts: ${error.message}` });
        return;
      }

      res.json({
        accounts: ((data || []) as DbAccountRow[]).map(serializeAccount),
      });
    }),
  );

  // Admin generates (or sets) Member or Admin Password + 4-digit PIN in Supabase
  router.post(
    '/api/auth/staff',
    requireAdmin,
    asyncRoute(async (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as {
        name?: unknown;
        role?: unknown;
        customPassword?: unknown;
        customPin?: unknown;
      };

      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (name.length < 2 || name.length > 60) {
        res.status(400).json({ error: 'Enter a name between 2 and 60 characters.' });
        return;
      }

      if (body.role !== undefined && body.role !== 'staff' && body.role !== 'admin') {
        res.status(400).json({ error: 'Invalid account role.' });
        return;
      }
      const requestedRole: AccountRole = body.role === 'admin' ? 'admin' : 'staff';

      if (requestedRole === 'admin' && !req.authUser?.isPrimaryAdmin) {
        res.status(403).json({
          error: 'Only the Primary Admin can issue Admin credentials.',
        });
        return;
      }

      const customPassword =
        typeof body.customPassword === 'string' && body.customPassword.trim().length > 0
          ? body.customPassword.trim()
          : null;
      const customPin =
        typeof body.customPin === 'string' && body.customPin.trim().length > 0
          ? body.customPin.trim()
          : null;

      const minPassLen = requestedRole === 'admin' ? 6 : 4;
      if (customPassword !== null && (customPassword.length < minPassLen || customPassword.length > 128)) {
        res.status(400).json({
          error: `${requestedRole === 'admin' ? 'Admin' : 'Member'} password must be at least ${minPassLen} characters.`,
        });
        return;
      }
      if (customPin !== null && !/^\d{4}$/.test(customPin)) {
        res.status(400).json({ error: 'PIN must be exactly 4 digits.' });
        return;
      }

      const db = await getServerSupabase();
      const { data: existingRows, error: fetchErr } = await db
        .from('app_accounts')
        .select('*')
        .eq('active', true);

      if (fetchErr) {
        res.status(500).json({ error: `Failed to verify existing accounts: ${fetchErr.message}` });
        return;
      }

      const existingAccounts = (existingRows || []) as DbAccountRow[];
      const normalizedTargetName = normalizeAccountName(name);
      const duplicateAccountByName = existingAccounts.find(
        (acc) => normalizeAccountName(acc.name) === normalizedTargetName,
      );
      if (duplicateAccountByName) {
        res.status(409).json({
          error: `An account named "${duplicateAccountByName.name}" is already registered. The same name cannot be registered twice.`,
        });
        return;
      }

      const password = customPassword ?? generateReadablePassword();
      const pin = customPin ?? generateFourDigitPin(existingAccounts);

      const hasCollision = existingAccounts.some(
        (acc) =>
          verifySecret(pin, acc.salt, acc.pin_hash) &&
          verifySecret(password, acc.salt, acc.password_hash),
      );
      if (hasCollision) {
        res.status(409).json({
          error: 'Another active account already uses this exact password and PIN combination.',
        });
        return;
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const { data: inserted, error: insertErr } = await db
        .from('app_accounts')
        .insert({
          name,
          role: requestedRole,
          is_primary_admin: false,
          salt,
          password_hash: hashSecret(password, salt),
          pin_hash: hashSecret(pin, salt),
          created_by: req.authUser?.id || 'admin',
          active: true,
        })
        .select('*')
        .single();

      if (insertErr || !inserted) {
        res.status(500).json({
          error: `Failed to save account to Supabase: ${insertErr?.message || 'Unknown error'}`,
        });
        return;
      }

      res.status(201).json({
        account: serializeAccount(inserted as DbAccountRow),
        credentials: {
          password,
          pin,
        },
      });
    }),
  );

  // Regenerate an account's Password + PIN in Supabase
  router.post(
    '/api/auth/staff/:id/regenerate',
    requireAdmin,
    asyncRoute(async (req: AuthenticatedRequest, res: Response) => {
      const targetId = req.params.id;
      if (!isValidUuid(targetId)) {
        res.status(400).json({ error: 'Invalid account identifier.' });
        return;
      }
      const db = await getServerSupabase();

      const { data: targetRow, error: findErr } = await db
        .from('app_accounts')
        .select('*')
        .eq('id', targetId)
        .maybeSingle();

      if (findErr || !targetRow) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      const target = targetRow as DbAccountRow;
      if (target.is_primary_admin) {
        res.status(400).json({ error: 'Primary Admin credentials cannot be reset here.' });
        return;
      }
      if (target.role === 'admin' && !req.authUser?.isPrimaryAdmin) {
        res.status(403).json({ error: 'Only the Primary Admin can reset another Admin account.' });
        return;
      }

      const { data: otherRows } = await db
        .from('app_accounts')
        .select('*')
        .neq('id', targetId)
        .eq('active', true);

      const password = generateReadablePassword();
      const pin = generateFourDigitPin((otherRows || []) as DbAccountRow[]);
      const salt = crypto.randomBytes(16).toString('hex');

      const { data: updated, error: updateErr } = await db
        .from('app_accounts')
        .update({
          salt,
          password_hash: hashSecret(password, salt),
          pin_hash: hashSecret(pin, salt),
          active: true,
        })
        .eq('id', targetId)
        .select('*')
        .single();

      if (updateErr || !updated) {
        res.status(500).json({
          error: `Failed to update credentials: ${updateErr?.message || 'Unknown error'}`,
        });
        return;
      }

      await db.from('app_sessions').delete().eq('account_id', targetId);

      res.json({
        account: serializeAccount(updated as DbAccountRow),
        credentials: {
          password,
          pin,
        },
      });
    }),
  );

  // Revoke / Remove a Member account (any Admin) or secondary Admin (Primary Admin ONLY)
  router.delete(
    '/api/auth/staff/:id',
    requireAdmin,
    asyncRoute(async (req: AuthenticatedRequest, res: Response) => {
      const targetId = req.params.id;
      if (!isValidUuid(targetId)) {
        res.status(400).json({ error: 'Invalid account identifier.' });
        return;
      }
      const db = await getServerSupabase();

      const { data: targetRow, error: findErr } = await db
        .from('app_accounts')
        .select('*')
        .eq('id', targetId)
        .maybeSingle();

      if (findErr || !targetRow) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      const target = targetRow as DbAccountRow;
      if (target.is_primary_admin) {
        res.status(400).json({ error: 'Cannot remove the Primary Admin account.' });
        return;
      }
      if (target.role === 'admin' && !req.authUser?.isPrimaryAdmin) {
        res.status(403).json({ error: 'Only the Primary Admin can remove another Admin account.' });
        return;
      }

      const { error: delErr } = await db.from('app_accounts').delete().eq('id', targetId);
      if (delErr) {
        res.status(500).json({ error: `Failed to revoke account: ${delErr.message}` });
        return;
      }

      res.json({ removed: true, id: targetId });
    }),
  );

  return router;
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const jsonParser = express.json({ limit: '64kb' });
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      try {
        req.body = req.body.trim() ? JSON.parse(req.body) : {};
      } catch {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
    }
    if (typeof req.body === 'object' && req.body !== null) {
      next();
      return;
    }
  }
  jsonParser(req, res, next);
});

app.use((req: Request, _res: Response, next: NextFunction) => {
  if (req.url && !req.url.startsWith('/api/')) {
    req.url = req.url.startsWith('/') ? `/api${req.url}` : `/api/${req.url}`;
  }
  next();
});

try {
  app.use(createAuthRouter());
} catch (initErr) {
  const initMessage = initErr instanceof Error ? initErr.message : 'Auth router initialization failed.';
  app.use((_req: Request, res: Response) => {
    res.status(500).json({ error: initMessage });
  });
}

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'API route not found.' });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const errObj = typeof err === 'object' && err !== null ? (err as { status?: number; statusCode?: number }) : {};
  const statusCode =
    typeof errObj.status === 'number'
      ? errObj.status
      : typeof errObj.statusCode === 'number'
        ? errObj.statusCode
        : 500;
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : 'Internal server error.';
  res.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).json({ error: message });
});

export default app;
