import { ApiError, type ApiErrorPayload, type AuthResponse, type NoteItem, type PublicUser } from '../types';
import {
  localChangePassword,
  localCreateNote,
  localDeleteNote,
  localFetchMe,
  localFetchNotes,
  localLogin,
  localLogout,
  localRegister,
  localUpdateNote,
  localUpdateProfile,
} from './localStore';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export function isStaticHosting(): boolean {
  if (API_BASE) return false;
  if (import.meta.env.VITE_STATIC_MODE === 'true') return true;
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host.endsWith('.github.io') || host === 'github.io' || window.location.protocol === 'file:') {
      return true;
    }
  }
  return false;
}

let staticFallbackActive = false;

function shouldUseLocalStore(): boolean {
  return staticFallbackActive || isStaticHosting();
}

async function requestWithFallback<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    token?: string | null;
    body?: unknown;
  },
  fallback: () => Promise<T>
): Promise<T> {
  if (shouldUseLocalStore()) {
    return fallback();
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError('Нет соединения с сервером. Попробуйте ещё раз.', 0);
  }

  const contentType = response.headers.get('content-type') ?? '';
  const isJson = contentType.includes('application/json');

  // Static hosts (e.g. GitHub Pages on a custom domain) respond 404/405 HTML to /api/*
  if (!isJson && (response.status === 404 || response.status === 405)) {
    staticFallbackActive = true;
    return fallback();
  }

  let data: (T & ApiErrorPayload) | null = null;
  try {
    data = (await response.json()) as T & ApiErrorPayload;
  } catch {
    data = null;
  }

  if (!response.ok) {
    throw new ApiError(
      data?.error || 'Произошла ошибка при обращении к серверу.',
      response.status,
      data?.fieldErrors
    );
  }

  return data as T;
}

export function registerUser(payload: {
  name: string;
  phone: string;
  email: string;
  password: string;
}): Promise<AuthResponse> {
  return requestWithFallback(
    '/api/auth/register',
    { method: 'POST', body: payload },
    () => localRegister(payload)
  );
}

export function loginUser(payload: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  return requestWithFallback(
    '/api/auth/login',
    { method: 'POST', body: payload },
    () => localLogin(payload)
  );
}

export function logoutUser(token: string): Promise<{ ok: boolean }> {
  return requestWithFallback(
    '/api/auth/logout',
    { method: 'POST', token },
    () => localLogout(token)
  );
}

export function fetchMe(token: string): Promise<{ user: PublicUser; activeSessions: number }> {
  return requestWithFallback(
    '/api/auth/me',
    { method: 'GET', token },
    () => localFetchMe(token)
  );
}

export function updateProfile(
  token: string,
  payload: { name: string; phone: string }
): Promise<{ user: PublicUser }> {
  return requestWithFallback(
    '/api/profile',
    { method: 'PATCH', token, body: payload },
    () => localUpdateProfile(token, payload)
  );
}

export function changePassword(
  token: string,
  payload: { currentPassword: string; newPassword: string }
): Promise<{ ok: boolean }> {
  return requestWithFallback(
    '/api/profile/password',
    { method: 'POST', token, body: payload },
    () => localChangePassword(token, payload)
  );
}

export function fetchNotes(token: string): Promise<{ notes: NoteItem[] }> {
  return requestWithFallback(
    '/api/notes',
    { method: 'GET', token },
    () => localFetchNotes(token)
  );
}

export function createNote(
  token: string,
  payload: { title: string; body: string }
): Promise<{ note: NoteItem }> {
  return requestWithFallback(
    '/api/notes',
    { method: 'POST', token, body: payload },
    () => localCreateNote(token, payload)
  );
}

export function updateNote(
  token: string,
  id: string,
  payload: { title?: string; body?: string; pinned?: boolean }
): Promise<{ note: NoteItem }> {
  return requestWithFallback(
    `/api/notes/${encodeURIComponent(id)}`,
    { method: 'PATCH', token, body: payload },
    () => localUpdateNote(token, id, payload)
  );
}

export function deleteNote(token: string, id: string): Promise<{ ok: boolean }> {
  return requestWithFallback(
    `/api/notes/${encodeURIComponent(id)}`,
    { method: 'DELETE', token },
    () => localDeleteNote(token, id)
  );
}
