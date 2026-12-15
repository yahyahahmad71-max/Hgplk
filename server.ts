import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const BASE_PATH = '/yahyahahmad71-max';
const TOKEN_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_FAILED_ATTEMPTS = 8;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;

const SESSION_SECRET =
  process.env.SUPERVISOR_SESSION_SECRET?.trim() ||
  crypto.randomBytes(32).toString('hex');

interface ClaimedAdminCredential {
  salt: string;
  hashHex: string;
}

// In-memory first-run credential fallback when SUPERVISOR_PASSCODE is not set in env
let claimedAdminCredential: ClaimedAdminCredential | null = null;

// In-memory failed login rate limiter keyed by client IP
const failedAttemptsByIp = new Map<
  string,
  { count: number; resetAt: number }
>();

interface DriverLiveLocationRecord {
  phone: string;
  name: string;
  vehicleType: string;
  lat: number;
  lng: number;
  accuracyMeters?: number;
  heading?: number | null;
  speedKmh?: number | null;
  activeOrderId?: string;
  activeOrderStage?: string;
  restaurantName?: string;
  customerZone?: string;
  isOnline: boolean;
  updatedAtIso: string;
}

const MAX_TRACKED_DRIVERS = 500;
const driverLocationsByPhone = new Map<string, DriverLiveLocationRecord>();
const supervisorStreamClients = new Set<Response>();

function broadcastSupervisorEvent(eventName: string, payload: unknown): void {
  if (supervisorStreamClients.size === 0) return;
  const serialized = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of supervisorStreamClients) {
    try {
      client.write(serialized);
    } catch {
      supervisorStreamClients.delete(client);
    }
  }
}

function getConfiguredEnvPasscode(): string {
  return process.env.SUPERVISOR_PASSCODE?.trim() || '';
}

function getAuthMode(): 'env' | 'claimed' | 'unclaimed' {
  if (getConfiguredEnvPasscode().length > 0) return 'env';
  if (claimedAdminCredential) return 'claimed';
  return 'unclaimed';
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = failedAttemptsByIp.get(ip);
  if (!entry) return true;
  if (now > entry.resetAt) {
    failedAttemptsByIp.delete(ip);
    return true;
  }
  return entry.count < MAX_FAILED_ATTEMPTS;
}

function recordFailedAttempt(ip: string): void {
  const now = Date.now();
  const existing = failedAttemptsByIp.get(ip);
  if (!existing || now > existing.resetAt) {
    failedAttemptsByIp.set(ip, {
      count: 1,
      resetAt: now + RATE_LIMIT_WINDOW_MS,
    });
    return;
  }
  existing.count += 1;
}

function clearFailedAttempts(ip: string): void {
  failedAttemptsByIp.delete(ip);
}

function verifyPasscodeAgainstEnv(input: string, envPasscode: string): boolean {
  const inputDigest = crypto.createHash('sha256').update(input).digest();
  const expectedDigest = crypto
    .createHash('sha256')
    .update(envPasscode)
    .digest();
  return crypto.timingSafeEqual(inputDigest, expectedDigest);
}

function hashPasscodeScrypt(
  passcode: string,
  salt: string = crypto.randomBytes(16).toString('hex')
): ClaimedAdminCredential {
  const derived = crypto.scryptSync(passcode, salt, 64);
  return { salt, hashHex: derived.toString('hex') };
}

function verifyPasscodeAgainstClaimed(
  input: string,
  cred: ClaimedAdminCredential
): boolean {
  const derived = crypto.scryptSync(input, cred.salt, 64);
  const expected = Buffer.from(cred.hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function issueSupervisorToken(): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  const payload = {
    role: 'supervisor',
    iat: Date.now(),
    exp: expiresAt,
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return {
    token: `${encodedPayload}.${signature}`,
    expiresAt,
  };
}

function verifySupervisorToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encodedPayload, receivedSig] = parts;
  if (!encodedPayload || !receivedSig) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const a = Buffer.from(receivedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return false;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as { role?: string; exp?: number };
    if (parsed.role !== 'supervisor') return false;
    if (typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function requireSupervisorAuth(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'غير مصرح بالوصول. يلزم تسجيل دخول المشرف.',
    });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!verifySupervisorToken(token)) {
    res.status(401).json({
      error: 'انتهت صلاحية جلسة المشرف أو الرمز غير صالح.',
    });
    return;
  }
  next();
}

function createSupervisorApiRouter(): express.Router {
  const router = express.Router();

  router.get('/status', (_req: Request, res: Response) => {
    const mode = getAuthMode();
    res.json({
      configured: mode !== 'unclaimed',
      mode,
    });
  });

  router.post('/setup', (req: Request, res: Response) => {
    if (getAuthMode() !== 'unclaimed') {
      res.status(403).json({
        error: 'تم تعيين رمز المشرف مسبقاً. يرجى تسجيل الدخول بالرمز المعتمد.',
      });
      return;
    }

    const passcode =
      typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({
        error: 'يرجى اختيار رمز مرور للمشرف لا يقل عن 6 أحرف أو أرقام.',
      });
      return;
    }

    claimedAdminCredential = hashPasscodeScrypt(passcode);
    const issued = issueSupervisorToken();
    res.status(201).json({
      token: issued.token,
      expiresAt: issued.expiresAt,
      mode: 'claimed',
    });
  });

  router.post('/login', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(ip)) {
      res.status(429).json({
        error:
          'تم تجاوز عدد محاولات الدخول المسموح بها. يرجى الانتظار بضع دقائق ثم المحاولة.',
      });
      return;
    }

    const passcode =
      typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode) {
      res.status(400).json({ error: 'يرجى إدخال رمز المشرف.' });
      return;
    }

    const envPasscode = getConfiguredEnvPasscode();
    let valid = false;
    if (envPasscode.length > 0) {
      valid = verifyPasscodeAgainstEnv(passcode, envPasscode);
    } else if (claimedAdminCredential) {
      valid = verifyPasscodeAgainstClaimed(passcode, claimedAdminCredential);
    } else {
      res.status(409).json({
        error: 'لم يتم إعداد رمز المشرف بعد. يرجى إعداده أولاً.',
      });
      return;
    }

    if (!valid) {
      recordFailedAttempt(ip);
      res.status(401).json({
        error: 'غير مسموح بالدخول: رمز المشرف غير صحيح.',
      });
      return;
    }

    clearFailedAttempts(ip);
    const issued = issueSupervisorToken();
    res.json({
      token: issued.token,
      expiresAt: issued.expiresAt,
    });
  });

  router.get('/verify', requireSupervisorAuth, (_req: Request, res: Response) => {
    res.json({ authorized: true });
  });

  router.post(
    '/settlements',
    requireSupervisorAuth,
    (req: Request, res: Response) => {
      const driverPhone =
        typeof req.body?.driverPhone === 'string'
          ? req.body.driverPhone.trim()
          : '';
      const driverName =
        typeof req.body?.driverName === 'string'
          ? req.body.driverName.trim()
          : '';
      const cashCollectedSettled = Number(req.body?.cashCollectedSettled ?? 0);
      const driverBalanceSettled = Number(req.body?.driverBalanceSettled ?? 0);
      const orderIds = Array.isArray(req.body?.orderIds)
        ? req.body.orderIds.filter(
            (id: unknown): id is string => typeof id === 'string'
          )
        : [];

      if (
        !driverPhone ||
        !driverName ||
        Number.isNaN(cashCollectedSettled) ||
        cashCollectedSettled < 0 ||
        Number.isNaN(driverBalanceSettled) ||
        driverBalanceSettled < 0
      ) {
        res.status(400).json({
          error: 'بيانات تسجيل الاستلام وتصفية الرصيد غير مكتملة.',
        });
        return;
      }

      if (cashCollectedSettled === 0 && driverBalanceSettled === 0) {
        res.status(400).json({
          error: 'رصيد المندوب والتحصيل النقدي مصفّى بالفعل.',
        });
        return;
      }

      const receipt = {
        id: `STL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        driverPhone,
        driverName,
        cashCollectedSettled: Number(cashCollectedSettled.toFixed(2)),
        driverBalanceSettled: Number(driverBalanceSettled.toFixed(2)),
        ordersCount: orderIds.length,
        settledAtIso: new Date().toISOString(),
      };

      res.status(201).json({ receipt });
    }
  );

  router.get(
    '/drivers/locations',
    requireSupervisorAuth,
    (_req: Request, res: Response) => {
      res.json({
        drivers: Array.from(driverLocationsByPhone.values()),
        serverTimeIso: new Date().toISOString(),
      });
    }
  );

  router.get(
    '/drivers/stream',
    requireSupervisorAuth,
    (req: Request, res: Response) => {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      supervisorStreamClients.add(res);

      const snapshotPayload = {
        drivers: Array.from(driverLocationsByPhone.values()),
        serverTimeIso: new Date().toISOString(),
      };
      res.write(`event: snapshot\ndata: ${JSON.stringify(snapshotPayload)}\n\n`);

      const heartbeatId = setInterval(() => {
        try {
          res.write(': heartbeat\n\n');
        } catch {
          clearInterval(heartbeatId);
          supervisorStreamClients.delete(res);
        }
      }, 20000);

      req.on('close', () => {
        clearInterval(heartbeatId);
        supervisorStreamClients.delete(res);
      });
    }
  );

  return router;
}

function createDriversApiRouter(): express.Router {
  const router = express.Router();

  router.post('/location', (req: Request, res: Response) => {
    const phone =
      typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 32) : '';
    const name =
      typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    const vehicleType =
      typeof req.body?.vehicleType === 'string' && req.body.vehicleType.trim()
        ? req.body.vehicleType.trim().slice(0, 50)
        : 'دراجة نارية';
    const isOnline = req.body?.isOnline !== false;

    if (!phone || !name) {
      res.status(400).json({ error: 'بيانات المندوب مطلوبة لتحديث الموقع.' });
      return;
    }

    const existing = driverLocationsByPhone.get(phone);
    if (!isOnline && req.body?.lat == null && req.body?.lng == null) {
      if (existing) {
        const offlineRecord: DriverLiveLocationRecord = {
          ...existing,
          isOnline: false,
          activeOrderId: undefined,
          activeOrderStage: undefined,
          restaurantName: undefined,
          customerZone: undefined,
          updatedAtIso: new Date().toISOString(),
        };
        driverLocationsByPhone.set(phone, offlineRecord);
        broadcastSupervisorEvent('driver:location', offlineRecord);
        res.json({ driver: offlineRecord });
        return;
      }
      res.json({ ok: true });
      return;
    }

    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      res.status(400).json({ error: 'إحداثيات الموقع غير صالحة.' });
      return;
    }

    const accuracyNum = Number(req.body?.accuracyMeters);
    const headingNum = Number(req.body?.heading);
    const speedNum = Number(req.body?.speedKmh);

    const record: DriverLiveLocationRecord = {
      phone,
      name,
      vehicleType,
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      accuracyMeters:
        Number.isFinite(accuracyNum) && accuracyNum >= 0
          ? Math.round(accuracyNum)
          : undefined,
      heading:
        req.body?.heading != null && Number.isFinite(headingNum)
          ? Math.round(headingNum)
          : null,
      speedKmh:
        req.body?.speedKmh != null && Number.isFinite(speedNum) && speedNum >= 0
          ? Number(speedNum.toFixed(1))
          : null,
      activeOrderId:
        typeof req.body?.activeOrderId === 'string' && req.body.activeOrderId.trim()
          ? req.body.activeOrderId.trim().slice(0, 32)
          : undefined,
      activeOrderStage:
        typeof req.body?.activeOrderStage === 'string' &&
        req.body.activeOrderStage.trim()
          ? req.body.activeOrderStage.trim().slice(0, 40)
          : undefined,
      restaurantName:
        typeof req.body?.restaurantName === 'string' && req.body.restaurantName.trim()
          ? req.body.restaurantName.trim().slice(0, 80)
          : undefined,
      customerZone:
        typeof req.body?.customerZone === 'string' && req.body.customerZone.trim()
          ? req.body.customerZone.trim().slice(0, 80)
          : undefined,
      isOnline,
      updatedAtIso: new Date().toISOString(),
    };

    if (!driverLocationsByPhone.has(phone) && driverLocationsByPhone.size >= MAX_TRACKED_DRIVERS) {
      const oldestKey = driverLocationsByPhone.keys().next().value;
      if (oldestKey) driverLocationsByPhone.delete(oldestKey);
    }

    driverLocationsByPhone.set(phone, record);
    broadcastSupervisorEvent('driver:location', record);
    res.json({ driver: record });
  });

  return router;
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '64kb' }));

  const supervisorRouter = createSupervisorApiRouter();
  app.use('/api/supervisor', supervisorRouter);
  app.use(`${BASE_PATH}/api/supervisor`, supervisorRouter);

  const driversRouter = createDriversApiRouter();
  app.use('/api/drivers', driversRouter);
  app.use(`${BASE_PATH}/api/drivers`, driversRouter);

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.use(BASE_PATH, express.static(distDir));
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
