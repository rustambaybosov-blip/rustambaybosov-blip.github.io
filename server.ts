import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';

interface StoredUser {
  id: string;
  name: string;
  phone: string;
  email: string;
  passwordHash: string;
  createdAt: string;
  lastLoginAt: string;
}

interface PublicUser {
  id: string;
  name: string;
  phone: string;
  email: string;
  createdAt: string;
  lastLoginAt: string;
}

interface StoredNote {
  id: string;
  userId: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

interface StoreData {
  users: StoredUser[];
  notes: StoredNote[];
}

interface SessionRecord {
  userId: string;
  expiresAt: number;
  createdAt: string;
}

interface AuthenticatedRequest extends Request {
  authUser?: StoredUser;
  tokenHash?: string;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid store path configuration');
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const DUMMY_SALT = crypto.randomBytes(16).toString('hex');
const sessions = new Map<string, SessionRecord>();

const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_ATTEMPTS = 25;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_ALLOWED_REGEX = /^[+\d\s().-]+$/;

let writeQueue: Promise<void> = Promise.resolve();
let memoryStore: StoreData = { users: [], notes: [] };

function hashToken(rawToken: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(rawToken).digest('hex');
}

function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) {
      resolve(false);
      return;
    }
    const [salt, keyHex] = parts;
    const expected = Buffer.from(keyHex, 'hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      if (derivedKey.length !== expected.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(derivedKey, expected));
    });
  });
}

function runDummyScrypt(password: string): Promise<void> {
  return new Promise((resolve) => {
    crypto.scrypt(password, DUMMY_SALT, 64, () => resolve());
  });
}

function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    email: user.email,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

async function loadStore(): Promise<void> {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const raw = await fs.readFile(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    memoryStore = {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
    };
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code !== 'ENOENT') {
      console.error('Failed to read store, initializing empty store:', code ?? 'unknown');
    }
    memoryStore = { users: [], notes: [] };
  }
}

function persistStore(): Promise<void> {
  const snapshot = JSON.stringify(memoryStore, null, 2);
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmpPath = path.resolve(DATA_DIR, `store.${crypto.randomUUID()}.tmp`);
    if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
      throw new Error('Invalid temp store path');
    }
    await fs.writeFile(tmpPath, snapshot, { encoding: 'utf8', mode: 0o600 });
    await fs.rename(tmpPath, STORE_PATH);
  });
  return writeQueue;
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [key, record] of sessions.entries()) {
    if (record.expiresAt <= now) {
      sessions.delete(key);
    }
  }
}

function createSession(userId: string): { token: string; tokenHash: string; expiresAt: string } {
  pruneExpiredSessions();
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  const expiresAtMs = Date.now() + SESSION_TTL_MS;
  sessions.set(tokenHash, {
    userId,
    expiresAt: expiresAtMs,
    createdAt: new Date().toISOString(),
  });
  return { token, tokenHash, expiresAt: new Date(expiresAtMs).toISOString() };
}

function rateLimitAuth(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const bucket = rateBuckets.get(ip);

  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    next();
    return;
  }

  if (bucket.count >= RATE_MAX_ATTEMPTS) {
    res.status(429).json({
      error: 'Слишком много попыток. Повторите через несколько минут.',
    });
    return;
  }

  bucket.count += 1;
  next();
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Требуется авторизация.' });
    return;
  }

  const rawToken = header.slice('Bearer '.length).trim();
  if (!rawToken || rawToken.length > 256) {
    res.status(401).json({ error: 'Недействительный токен сессии.' });
    return;
  }

  const tokenHash = hashToken(rawToken);
  const session = sessions.get(tokenHash);
  if (!session || session.expiresAt <= Date.now()) {
    if (session) sessions.delete(tokenHash);
    res.status(401).json({ error: 'Сессия истекла. Войдите снова.' });
    return;
  }

  const user = memoryStore.users.find((u) => u.id === session.userId);
  if (!user) {
    sessions.delete(tokenHash);
    res.status(401).json({ error: 'Пользователь не найден.' });
    return;
  }

  req.authUser = user;
  req.tokenHash = tokenHash;
  next();
}

function validateName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 2 || trimmed.length > 80) return null;
  return trimmed;
}

function validatePhone(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length < 7 || trimmed.length > 25) return null;
  if (!PHONE_ALLOWED_REGEX.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  return trimmed;
}

function validateEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (normalized.length < 5 || normalized.length > 160) return null;
  if (!EMAIL_REGEX.test(normalized)) return null;
  return normalized;
}

function validatePassword(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (value.length < 8 || value.length > 128) return null;
  return value;
}

async function startServer(): Promise<void> {
  await loadStore();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.post('/api/auth/register', rateLimitAuth, async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = validateName(body.name);
      const phone = validatePhone(body.phone);
      const email = validateEmail(body.email);
      const password = validatePassword(body.password);

      const fieldErrors: Record<string, string> = {};
      if (!name) fieldErrors.name = 'Введите имя (от 2 до 80 символов).';
      if (!phone) fieldErrors.phone = 'Введите корректный номер телефона (от 7 до 15 цифр).';
      if (!email) fieldErrors.email = 'Введите корректный email.';
      if (!password) fieldErrors.password = 'Пароль должен содержать от 8 до 128 символов.';

      if (Object.keys(fieldErrors).length > 0 || !name || !phone || !email || !password) {
        res.status(400).json({
          error: 'Проверьте правильность заполнения полей.',
          fieldErrors,
        });
        return;
      }

      const existing = memoryStore.users.find((u) => u.email === email);
      if (existing) {
        res.status(409).json({
          error: 'Аккаунт с таким email уже зарегистрирован.',
          fieldErrors: { email: 'Этот email уже используется.' },
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const passwordHash = await hashPassword(password);
      const user: StoredUser = {
        id: crypto.randomUUID(),
        name,
        phone,
        email,
        passwordHash,
        createdAt: nowIso,
        lastLoginAt: nowIso,
      };

      memoryStore.users.push(user);
      await persistStore();

      const { token, expiresAt } = createSession(user.id);
      res.status(201).json({
        token,
        expiresAt,
        user: toPublicUser(user),
      });
    } catch {
      res.status(500).json({ error: 'Не удалось завершить регистрацию. Попробуйте позже.' });
    }
  });

  app.post('/api/auth/login', rateLimitAuth, async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const email = validateEmail(body.email);
      const password = typeof body.password === 'string' && body.password.length > 0 && body.password.length <= 128
        ? body.password
        : null;

      if (!email || !password) {
        res.status(400).json({ error: 'Введите email и пароль.' });
        return;
      }

      const user = memoryStore.users.find((u) => u.email === email);
      if (!user) {
        await runDummyScrypt(password);
        res.status(401).json({ error: 'Неверный email или пароль.' });
        return;
      }

      const ok = await verifyPassword(password, user.passwordHash);
      if (!ok) {
        res.status(401).json({ error: 'Неверный email или пароль.' });
        return;
      }

      user.lastLoginAt = new Date().toISOString();
      await persistStore();

      const { token, expiresAt } = createSession(user.id);
      res.json({
        token,
        expiresAt,
        user: toPublicUser(user),
      });
    } catch {
      res.status(500).json({ error: 'Не удалось выполнить вход. Попробуйте позже.' });
    }
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.tokenHash) {
      sessions.delete(req.tokenHash);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    let activeSessions = 0;
    const now = Date.now();
    for (const s of sessions.values()) {
      if (s.userId === user.id && s.expiresAt > now) {
        activeSessions += 1;
      }
    }
    res.json({ user: toPublicUser(user), activeSessions });
  });

  app.patch('/api/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = validateName(body.name);
      const phone = validatePhone(body.phone);

      const fieldErrors: Record<string, string> = {};
      if (!name) fieldErrors.name = 'Введите имя (от 2 до 80 символов).';
      if (!phone) fieldErrors.phone = 'Введите корректный номер телефона (от 7 до 15 цифр).';

      if (Object.keys(fieldErrors).length > 0 || !name || !phone) {
        res.status(400).json({ error: 'Проверьте заполненные поля.', fieldErrors });
        return;
      }

      user.name = name;
      user.phone = phone;
      await persistStore();

      res.json({ user: toPublicUser(user) });
    } catch {
      res.status(500).json({ error: 'Не удалось обновить профиль.' });
    }
  });

  app.post('/api/profile/password', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const currentPassword =
        typeof body.currentPassword === 'string' && body.currentPassword.length <= 128
          ? body.currentPassword
          : '';
      const newPassword = validatePassword(body.newPassword);

      if (!currentPassword) {
        res.status(400).json({ error: 'Введите текущий пароль.' });
        return;
      }
      if (!newPassword) {
        res.status(400).json({ error: 'Новый пароль должен содержать от 8 до 128 символов.' });
        return;
      }

      const valid = await verifyPassword(currentPassword, user.passwordHash);
      if (!valid) {
        res.status(401).json({ error: 'Текущий пароль указан неверно.' });
        return;
      }

      user.passwordHash = await hashPassword(newPassword);
      await persistStore();

      for (const [key, record] of sessions.entries()) {
        if (record.userId === user.id && key !== req.tokenHash) {
          sessions.delete(key);
        }
      }

      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Не удалось изменить пароль.' });
    }
  });

  app.get('/api/notes', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.authUser!.id;
    const notes = memoryStore.notes
      .filter((n) => n.userId === userId)
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
    res.json({ notes });
  });

  app.post('/api/notes', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.authUser!.id;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const content = typeof body.body === 'string' ? body.body.trim() : '';

      if (title.length < 1 || title.length > 120) {
        res.status(400).json({ error: 'Заголовок заметки должен быть от 1 до 120 символов.' });
        return;
      }
      if (content.length > 2000) {
        res.status(400).json({ error: 'Текст заметки не может превышать 2000 символов.' });
        return;
      }

      const userNotesCount = memoryStore.notes.filter((n) => n.userId === userId).length;
      if (userNotesCount >= 200) {
        res.status(400).json({ error: 'Достигнут лимит в 200 заметок.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const note: StoredNote = {
        id: crypto.randomUUID(),
        userId,
        title,
        body: content,
        pinned: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      memoryStore.notes.push(note);
      await persistStore();

      res.status(201).json({ note });
    } catch {
      res.status(500).json({ error: 'Не удалось сохранить заметку.' });
    }
  });

  app.patch('/api/notes/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.authUser!.id;
      const noteId = String(req.params.id ?? '');
      const note = memoryStore.notes.find((n) => n.id === noteId && n.userId === userId);
      if (!note) {
        res.status(404).json({ error: 'Заметка не найдена.' });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      if (typeof body.pinned === 'boolean') {
        note.pinned = body.pinned;
      }
      if (typeof body.title === 'string') {
        const trimmed = body.title.trim();
        if (trimmed.length < 1 || trimmed.length > 120) {
          res.status(400).json({ error: 'Заголовок заметки должен быть от 1 до 120 символов.' });
          return;
        }
        note.title = trimmed;
      }
      if (typeof body.body === 'string') {
        const trimmed = body.body.trim();
        if (trimmed.length > 2000) {
          res.status(400).json({ error: 'Текст заметки не может превышать 2000 символов.' });
          return;
        }
        note.body = trimmed;
      }

      note.updatedAt = new Date().toISOString();
      await persistStore();

      res.json({ note });
    } catch {
      res.status(500).json({ error: 'Не удалось обновить заметку.' });
    }
  });

  app.delete('/api/notes/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.authUser!.id;
      const noteId = String(req.params.id ?? '');
      const idx = memoryStore.notes.findIndex((n) => n.id === noteId && n.userId === userId);
      if (idx === -1) {
        res.status(404).json({ error: 'Заметка не найдена.' });
        return;
      }
      memoryStore.notes.splice(idx, 1);
      await persistStore();
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Не удалось удалить заметку.' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
