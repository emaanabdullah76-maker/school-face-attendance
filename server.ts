import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';

type AccountRole = 'admin' | 'staff';
type LoginAsMode = 'member' | 'admin';

interface StoredAccount {
  id: string;
  name: string;
  role: AccountRole;
  isPrimaryAdmin?: boolean;
  salt: string;
  passwordHash: string;
  pinHash: string;
  createdAt: string;
  createdBy: string;
  active: boolean;
}

interface AdminRequestRecord {
  id: string;
  name: string;
  note: string;
  salt: string;
  passwordHash: string;
  pinHash: string;
  createdAt: string;
}

interface AuthStoreData {
  accounts: StoredAccount[];
  adminRequests: AdminRequestRecord[];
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

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'auth-store.json');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const IN_MEMORY_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : IN_MEMORY_SESSION_SECRET;
}

function ensureStoreDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function readAuthStore(): AuthStoreData {
  ensureStoreDir();
  if (!fs.existsSync(STORE_PATH)) {
    return { accounts: [], adminRequests: [] };
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AuthStoreData>;
    const accounts = Array.isArray(parsed.accounts) ? parsed.accounts : [];
    const adminRequests = Array.isArray(parsed.adminRequests) ? parsed.adminRequests : [];

    // Seamless migration: ensure the earliest active Admin is marked as Primary Admin
    const activeAdmins = accounts.filter((a) => a.role === 'admin' && a.active);
    if (activeAdmins.length > 0 && !activeAdmins.some((a) => a.isPrimaryAdmin === true)) {
      const primaryTarget =
        activeAdmins.find((a) => a.createdBy === 'self-setup') ?? activeAdmins[0];
      primaryTarget.isPrimaryAdmin = true;
    }

    return { accounts, adminRequests };
  } catch {
    return { accounts: [], adminRequests: [] };
  }
}

function writeAuthStore(data: AuthStoreData): void {
  ensureStoreDir();
  const tmpPath = `${STORE_PATH}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, STORE_PATH);
}

function hashSecret(value: string, salt: string): string {
  return crypto.scryptSync(value, salt, 64).toString('hex');
}

function verifySecret(candidate: string, salt: string, expectedHex: string): boolean {
  const candidateBuf = crypto.scryptSync(candidate, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (candidateBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(candidateBuf, expectedBuf);
}

function signSessionToken(account: StoredAccount): string {
  const now = Date.now();
  const payload: TokenPayload = {
    sub: account.id,
    role: account.role,
    isPrimaryAdmin: Boolean(account.isPrimaryAdmin),
    name: account.name,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

function verifySessionToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.sub || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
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

function generateFourDigitPin(existingAccounts: StoredAccount[]): string {
  for (let attempt = 0; attempt < 30; attempt++) {
    const pin = String(crypto.randomInt(1000, 10000));
    const matchesExistingPin = existingAccounts.some(
      (acc) => acc.active && verifySecret(pin, acc.salt, acc.pinHash),
    );
    if (!matchesExistingPin) {
      return pin;
    }
  }
  return String(crypto.randomInt(1000, 10000));
}

// In-memory brute-force throttle for login & admin-request endpoints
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
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }

  const store = readAuthStore();
  const account = store.accounts.find((acc) => acc.id === payload.sub && acc.active);
  if (!account) {
    res.status(401).json({ error: 'Account is no longer active.' });
    return;
  }

  req.authUser = {
    id: account.id,
    name: account.name,
    role: account.role,
    isPrimaryAdmin: Boolean(account.isPrimaryAdmin),
  };
  next();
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
        error: 'Only the Primary Admin (first administrator) can approve or manage Admin accounts.',
      });
      return;
    }
    next();
  });
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // Check whether first-time Primary Admin account setup is needed
  app.get('/api/auth/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const store = readAuthStore();
    const hasAdmin = store.accounts.some((acc) => acc.role === 'admin' && acc.active);
    res.json({ hasAdmin });
  });

  // One-time atomic creation of the very first (Primary) Admin account
  app.post('/api/auth/setup-admin', (req: Request, res: Response) => {
    const store = readAuthStore();
    const hasAdmin = store.accounts.some((acc) => acc.role === 'admin' && acc.active);
    if (hasAdmin) {
      res.status(409).json({
        error: 'A Primary Admin account is already registered. Please sign in or request Admin approval.',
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
    const adminAccount: StoredAccount = {
      id: crypto.randomUUID(),
      name,
      role: 'admin',
      isPrimaryAdmin: true,
      salt,
      passwordHash: hashSecret(password, salt),
      pinHash: hashSecret(pin, salt),
      createdAt: new Date().toISOString(),
      createdBy: 'self-setup',
      active: true,
    };

    store.accounts.push(adminAccount);
    writeAuthStore(store);

    const token = signSessionToken(adminAccount);
    res.status(201).json({
      token,
      user: {
        id: adminAccount.id,
        name: adminAccount.name,
        role: adminAccount.role,
        isPrimaryAdmin: true,
      },
    });
  });

  // Sign in as Member (teacher/staff) or Admin using Password + 4-digit PIN
  app.post('/api/auth/login', (req: Request, res: Response) => {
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

    const store = readAuthStore();
    const candidates = store.accounts.filter((acc) => {
      if (!acc.active) return false;
      if (loginAs === 'member') return acc.role === 'staff';
      if (loginAs === 'admin') return acc.role === 'admin';
      return true;
    });

    let matchedAccount: StoredAccount | null = null;
    for (const acc of candidates) {
      const pinMatches = verifySecret(pin, acc.salt, acc.pinHash);
      const passMatches = verifySecret(password, acc.salt, acc.passwordHash);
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
    const token = signSessionToken(matchedAccount);
    res.json({
      token,
      user: {
        id: matchedAccount.id,
        name: matchedAccount.name,
        role: matchedAccount.role,
        isPrimaryAdmin: Boolean(matchedAccount.isPrimaryAdmin),
      },
    });
  });

  // Submit a request for an Admin account (must be approved by the Primary Admin)
  app.post('/api/auth/request-admin', (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    const throttle = checkThrottle(adminRequestsByIp, clientIp, 10);
    if (!throttle.allowed) {
      res.status(429).json({
        error: `Too many requests. Please try again in ${throttle.retryAfterSec ?? 60} seconds.`,
      });
      return;
    }

    const store = readAuthStore();
    const hasAdmin = store.accounts.some((acc) => acc.role === 'admin' && acc.active);
    if (!hasAdmin) {
      res.status(400).json({ error: 'No Primary Admin exists yet. Create the first Admin account directly.' });
      return;
    }

    if (store.adminRequests.length >= 30) {
      res.status(429).json({
        error: 'Pending Admin request queue is full. Ask the Primary Admin to review existing requests.',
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

    const salt = crypto.randomBytes(16).toString('hex');
    const requestRecord: AdminRequestRecord = {
      id: crypto.randomUUID(),
      name,
      note,
      salt,
      passwordHash: hashSecret(password, salt),
      pinHash: hashSecret(pin, salt),
      createdAt: new Date().toISOString(),
    };

    store.adminRequests.push(requestRecord);
    writeAuthStore(store);

    res.status(201).json({
      requested: true,
      request: {
        id: requestRecord.id,
        name: requestRecord.name,
        note: requestRecord.note,
        createdAt: requestRecord.createdAt,
      },
    });
  });

  // Verify current Bearer session
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.authUser });
  });

  // List pending Admin account requests (Primary Admin ONLY)
  app.get(
    '/api/auth/admin-requests',
    requirePrimaryAdmin,
    (_req: AuthenticatedRequest, res: Response) => {
      const store = readAuthStore();
      const requests = store.adminRequests.map((r) => ({
        id: r.id,
        name: r.name,
        note: r.note,
        createdAt: r.createdAt,
      }));
      res.json({ requests });
    },
  );

  // Approve a pending Admin account request (Primary Admin ONLY)
  app.post(
    '/api/auth/admin-requests/:id/approve',
    requirePrimaryAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const requestId = req.params.id;
      const store = readAuthStore();
      const idx = store.adminRequests.findIndex((r) => r.id === requestId);
      if (idx === -1) {
        res.status(404).json({ error: 'Admin request not found or already handled.' });
        return;
      }

      const pending = store.adminRequests[idx];
      const newAdmin: StoredAccount = {
        id: crypto.randomUUID(),
        name: pending.name,
        role: 'admin',
        isPrimaryAdmin: false,
        salt: pending.salt,
        passwordHash: pending.passwordHash,
        pinHash: pending.pinHash,
        createdAt: new Date().toISOString(),
        createdBy: req.authUser?.id || 'primary-admin',
        active: true,
      };

      store.adminRequests.splice(idx, 1);
      store.accounts.push(newAdmin);
      writeAuthStore(store);

      res.json({
        approved: true,
        account: {
          id: newAdmin.id,
          name: newAdmin.name,
          role: newAdmin.role,
          isPrimaryAdmin: false,
          createdAt: newAdmin.createdAt,
          active: true,
        },
      });
    },
  );

  // Decline a pending Admin account request (Primary Admin ONLY)
  app.delete(
    '/api/auth/admin-requests/:id',
    requirePrimaryAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const requestId = req.params.id;
      const store = readAuthStore();
      const exists = store.adminRequests.some((r) => r.id === requestId);
      if (!exists) {
        res.status(404).json({ error: 'Admin request not found.' });
        return;
      }
      store.adminRequests = store.adminRequests.filter((r) => r.id !== requestId);
      writeAuthStore(store);
      res.json({ declined: true, id: requestId });
    },
  );

  // List all accounts (Admin only — never exposes hashes or salts)
  app.get('/api/auth/staff', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const store = readAuthStore();
    const accounts = store.accounts.map((acc) => ({
      id: acc.id,
      name: acc.name,
      role: acc.role,
      isPrimaryAdmin: Boolean(acc.isPrimaryAdmin),
      createdAt: acc.createdAt,
      active: acc.active,
    }));
    res.json({ accounts });
  });

  // Admin generates (or sets) Member or Admin Password + 4-digit PIN
  app.post('/api/auth/staff', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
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

    const store = readAuthStore();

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

    const password = customPassword ?? generateReadablePassword();
    const pin = customPin ?? generateFourDigitPin(store.accounts);

    const hasCollision = store.accounts.some(
      (acc) =>
        acc.active &&
        verifySecret(pin, acc.salt, acc.pinHash) &&
        verifySecret(password, acc.salt, acc.passwordHash),
    );
    if (hasCollision) {
      res.status(409).json({
        error: 'Another active account already uses this exact password and PIN combination.',
      });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const newAccount: StoredAccount = {
      id: crypto.randomUUID(),
      name,
      role: requestedRole,
      isPrimaryAdmin: false,
      salt,
      passwordHash: hashSecret(password, salt),
      pinHash: hashSecret(pin, salt),
      createdAt: new Date().toISOString(),
      createdBy: req.authUser?.id || 'admin',
      active: true,
    };

    store.accounts.push(newAccount);
    writeAuthStore(store);

    res.status(201).json({
      account: {
        id: newAccount.id,
        name: newAccount.name,
        role: newAccount.role,
        isPrimaryAdmin: false,
        createdAt: newAccount.createdAt,
        active: newAccount.active,
      },
      credentials: {
        password,
        pin,
      },
    });
  });

  // Regenerate a Member account's Password + PIN (Admin only)
  app.post(
    '/api/auth/staff/:id/regenerate',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const targetId = req.params.id;
      const store = readAuthStore();
      const idx = store.accounts.findIndex((acc) => acc.id === targetId);
      if (idx === -1) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      const target = store.accounts[idx];
      if (target.isPrimaryAdmin) {
        res.status(400).json({ error: 'Primary Admin credentials cannot be reset here.' });
        return;
      }
      if (target.role === 'admin' && !req.authUser?.isPrimaryAdmin) {
        res.status(403).json({ error: 'Only the Primary Admin can reset another Admin account.' });
        return;
      }

      const password = generateReadablePassword();
      const pin = generateFourDigitPin(store.accounts.filter((a) => a.id !== targetId));
      const salt = crypto.randomBytes(16).toString('hex');

      store.accounts[idx] = {
        ...target,
        salt,
        passwordHash: hashSecret(password, salt),
        pinHash: hashSecret(pin, salt),
        active: true,
      };
      writeAuthStore(store);

      res.json({
        account: {
          id: target.id,
          name: target.name,
          role: target.role,
          isPrimaryAdmin: false,
          createdAt: target.createdAt,
          active: true,
        },
        credentials: {
          password,
          pin,
        },
      });
    },
  );

  // Revoke / Remove a Member account (any Admin) or secondary Admin (Primary Admin ONLY)
  app.delete('/api/auth/staff/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const targetId = req.params.id;
    const store = readAuthStore();
    const target = store.accounts.find((acc) => acc.id === targetId);
    if (!target) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (target.isPrimaryAdmin) {
      res.status(400).json({ error: 'Cannot remove the Primary Admin account.' });
      return;
    }
    if (target.role === 'admin' && !req.authUser?.isPrimaryAdmin) {
      res.status(403).json({ error: 'Only the Primary Admin can remove another Admin account.' });
      return;
    }

    store.accounts = store.accounts.filter((acc) => acc.id !== targetId);
    writeAuthStore(store);
    res.json({ removed: true, id: targetId });
  });

  const isProduction = process.env.NODE_ENV === 'production';
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Emaan Attendance sys] Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
