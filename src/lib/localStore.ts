import { ApiError, type AuthResponse, type NoteItem, type PublicUser } from '../types';

interface LocalUserRecord {
  id: string;
  name: string;
  phone: string;
  email: string;
  passwordHash: string;
  createdAt: string;
  lastLoginAt: string;
}

interface LocalDb {
  users: LocalUserRecord[];
  notes: NoteItem[];
}

interface LocalSession {
  userId: string;
  expiresAt: number;
}

const STORAGE_KEY = 'potok_static_db_v1';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 100_000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_ALLOWED_REGEX = /^[+\d\s().-]+$/;

// Session tokens stay strictly in memory (never written to localStorage/sessionStorage).
const activeSessions = new Map<string, LocalSession>();

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const length = Math.floor(hex.length / 2);
  const buffer = new ArrayBuffer(length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const buf = new Uint8Array(16);
  crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

function randomToken(): string {
  const buf = new Uint8Array(32);
  crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

async function hashPassword(password: string): Promise<string> {
  if (!crypto.subtle) {
    throw new ApiError(
      'Безопасное хеширование недоступно. Откройте сайт по HTTPS.',
      500
    );
  }
  const salt = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `${bytesToHex(salt)}:${bytesToHex(new Uint8Array(derived))}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2 || !crypto.subtle) return false;
  const [saltHex, expectedHex] = parts;
  const salt = hexToBytes(saltHex);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return constantTimeEqual(bytesToHex(new Uint8Array(derived)), expectedHex);
}

function readDb(): LocalDb {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { users: [], notes: [] };
    const parsed = JSON.parse(raw) as Partial<LocalDb>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
    };
  } catch {
    return { users: [], notes: [] };
  }
}

function writeDb(db: LocalDb): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    throw new ApiError('Не удалось сохранить данные в браузере (хранилище заполнено).', 500);
  }
}

function toPublicUser(user: LocalUserRecord): PublicUser {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    email: user.email,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

function createSession(userId: string): { token: string; expiresAt: string } {
  const now = Date.now();
  for (const [k, s] of activeSessions.entries()) {
    if (s.expiresAt <= now) activeSessions.delete(k);
  }
  const token = randomToken();
  const expiresAtMs = now + SESSION_TTL_MS;
  activeSessions.set(token, { userId, expiresAt: expiresAtMs });
  return { token, expiresAt: new Date(expiresAtMs).toISOString() };
}

function requireUser(token: string): { db: LocalDb; user: LocalUserRecord } {
  const session = activeSessions.get(token);
  if (!session || session.expiresAt <= Date.now()) {
    if (session) activeSessions.delete(token);
    throw new ApiError('Сессия истекла. Войдите снова.', 401);
  }
  const db = readDb();
  const user = db.users.find((u) => u.id === session.userId);
  if (!user) {
    activeSessions.delete(token);
    throw new ApiError('Пользователь не найден.', 401);
  }
  return { db, user };
}

function validateName(value: string): string | null {
  const trimmed = value.trim().replace(/\s+/g, ' ');
  return trimmed.length >= 2 && trimmed.length <= 80 ? trimmed : null;
}

function validatePhone(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length < 7 || trimmed.length > 25) return null;
  if (!PHONE_ALLOWED_REGEX.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15 ? trimmed : null;
}

function validateEmail(value: string): string | null {
  const normalized = value.trim().toLowerCase();
  if (normalized.length < 5 || normalized.length > 160) return null;
  return EMAIL_REGEX.test(normalized) ? normalized : null;
}

export async function localRegister(payload: {
  name: string;
  phone: string;
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const name = validateName(payload.name);
  const phone = validatePhone(payload.phone);
  const email = validateEmail(payload.email);
  const password = payload.password.length >= 8 && payload.password.length <= 128 ? payload.password : null;

  const fieldErrors: Record<string, string> = {};
  if (!name) fieldErrors.name = 'Введите имя (от 2 до 80 символов).';
  if (!phone) fieldErrors.phone = 'Введите корректный номер телефона (от 7 до 15 цифр).';
  if (!email) fieldErrors.email = 'Введите корректный email.';
  if (!password) fieldErrors.password = 'Пароль должен содержать от 8 до 128 символов.';

  if (Object.keys(fieldErrors).length > 0 || !name || !phone || !email || !password) {
    throw new ApiError('Проверьте правильность заполнения полей.', 400, fieldErrors);
  }

  const db = readDb();
  if (db.users.some((u) => u.email === email)) {
    throw new ApiError('Аккаунт с таким email уже зарегистрирован.', 409, {
      email: 'Этот email уже используется.',
    });
  }

  const nowIso = new Date().toISOString();
  const user: LocalUserRecord = {
    id: randomId(),
    name,
    phone,
    email,
    passwordHash: await hashPassword(password),
    createdAt: nowIso,
    lastLoginAt: nowIso,
  };
  db.users.push(user);
  writeDb(db);

  const { token, expiresAt } = createSession(user.id);
  return { token, expiresAt, user: toPublicUser(user) };
}

export async function localLogin(payload: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const email = validateEmail(payload.email);
  if (!email || !payload.password || payload.password.length > 128) {
    throw new ApiError('Введите email и пароль.', 400);
  }

  const db = readDb();
  const user = db.users.find((u) => u.email === email);
  if (!user) {
    throw new ApiError('Неверный email или пароль.', 401);
  }

  const ok = await verifyPassword(payload.password, user.passwordHash);
  if (!ok) {
    throw new ApiError('Неверный email или пароль.', 401);
  }

  user.lastLoginAt = new Date().toISOString();
  writeDb(db);

  const { token, expiresAt } = createSession(user.id);
  return { token, expiresAt, user: toPublicUser(user) };
}

export async function localLogout(token: string): Promise<{ ok: boolean }> {
  activeSessions.delete(token);
  return { ok: true };
}

export async function localFetchMe(
  token: string
): Promise<{ user: PublicUser; activeSessions: number }> {
  const { user } = requireUser(token);
  const now = Date.now();
  let count = 0;
  for (const s of activeSessions.values()) {
    if (s.userId === user.id && s.expiresAt > now) count += 1;
  }
  return { user: toPublicUser(user), activeSessions: count };
}

export async function localUpdateProfile(
  token: string,
  payload: { name: string; phone: string }
): Promise<{ user: PublicUser }> {
  const { db, user } = requireUser(token);
  const name = validateName(payload.name);
  const phone = validatePhone(payload.phone);

  const fieldErrors: Record<string, string> = {};
  if (!name) fieldErrors.name = 'Введите имя (от 2 до 80 символов).';
  if (!phone) fieldErrors.phone = 'Введите корректный номер телефона (от 7 до 15 цифр).';
  if (Object.keys(fieldErrors).length > 0 || !name || !phone) {
    throw new ApiError('Проверьте заполненные поля.', 400, fieldErrors);
  }

  user.name = name;
  user.phone = phone;
  writeDb(db);
  return { user: toPublicUser(user) };
}

export async function localChangePassword(
  token: string,
  payload: { currentPassword: string; newPassword: string }
): Promise<{ ok: boolean }> {
  const { db, user } = requireUser(token);
  if (!payload.currentPassword) {
    throw new ApiError('Введите текущий пароль.', 400);
  }
  if (payload.newPassword.length < 8 || payload.newPassword.length > 128) {
    throw new ApiError('Новый пароль должен содержать от 8 до 128 символов.', 400);
  }

  const valid = await verifyPassword(payload.currentPassword, user.passwordHash);
  if (!valid) {
    throw new ApiError('Текущий пароль указан неверно.', 401);
  }

  user.passwordHash = await hashPassword(payload.newPassword);
  writeDb(db);

  for (const [k, s] of activeSessions.entries()) {
    if (s.userId === user.id && k !== token) activeSessions.delete(k);
  }
  return { ok: true };
}

export async function localFetchNotes(token: string): Promise<{ notes: NoteItem[] }> {
  const { db, user } = requireUser(token);
  const notes = db.notes
    .filter((n) => n.userId === user.id)
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  return { notes };
}

export async function localCreateNote(
  token: string,
  payload: { title: string; body: string }
): Promise<{ note: NoteItem }> {
  const { db, user } = requireUser(token);
  const title = payload.title.trim();
  const body = payload.body.trim();

  if (title.length < 1 || title.length > 120) {
    throw new ApiError('Заголовок заметки должен быть от 1 до 120 символов.', 400);
  }
  if (body.length > 2000) {
    throw new ApiError('Текст заметки не может превышать 2000 символов.', 400);
  }
  if (db.notes.filter((n) => n.userId === user.id).length >= 200) {
    throw new ApiError('Достигнут лимит в 200 заметок.', 400);
  }

  const nowIso = new Date().toISOString();
  const note: NoteItem = {
    id: randomId(),
    userId: user.id,
    title,
    body,
    pinned: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  db.notes.push(note);
  writeDb(db);
  return { note };
}

export async function localUpdateNote(
  token: string,
  id: string,
  payload: { title?: string; body?: string; pinned?: boolean }
): Promise<{ note: NoteItem }> {
  const { db, user } = requireUser(token);
  const note = db.notes.find((n) => n.id === id && n.userId === user.id);
  if (!note) {
    throw new ApiError('Заметка не найдена.', 404);
  }

  if (typeof payload.pinned === 'boolean') note.pinned = payload.pinned;
  if (typeof payload.title === 'string') {
    const title = payload.title.trim();
    if (title.length < 1 || title.length > 120) {
      throw new ApiError('Заголовок заметки должен быть от 1 до 120 символов.', 400);
    }
    note.title = title;
  }
  if (typeof payload.body === 'string') {
    const body = payload.body.trim();
    if (body.length > 2000) {
      throw new ApiError('Текст заметки не может превышать 2000 символов.', 400);
    }
    note.body = body;
  }

  note.updatedAt = new Date().toISOString();
  writeDb(db);
  return { note };
}

export async function localDeleteNote(token: string, id: string): Promise<{ ok: boolean }> {
  const { db, user } = requireUser(token);
  const idx = db.notes.findIndex((n) => n.id === id && n.userId === user.id);
  if (idx === -1) {
    throw new ApiError('Заметка не найдена.', 404);
  }
  db.notes.splice(idx, 1);
  writeDb(db);
  return { ok: true };
}
