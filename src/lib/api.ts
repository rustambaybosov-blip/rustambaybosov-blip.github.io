import { ApiError, type ApiErrorPayload, type AuthResponse, type NoteItem, type PublicUser } from '../types';

async function request<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    token?: string | null;
    body?: unknown;
  } = {}
): Promise<T> {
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
    response = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError('Нет соединения с сервером. Попробуйте ещё раз.', 0);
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
  return request<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: payload,
  });
}

export function loginUser(payload: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  return request<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: payload,
  });
}

export function logoutUser(token: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>('/api/auth/logout', {
    method: 'POST',
    token,
  });
}

export function fetchMe(token: string): Promise<{ user: PublicUser; activeSessions: number }> {
  return request<{ user: PublicUser; activeSessions: number }>('/api/auth/me', {
    method: 'GET',
    token,
  });
}

export function updateProfile(
  token: string,
  payload: { name: string; phone: string }
): Promise<{ user: PublicUser }> {
  return request<{ user: PublicUser }>('/api/profile', {
    method: 'PATCH',
    token,
    body: payload,
  });
}

export function changePassword(
  token: string,
  payload: { currentPassword: string; newPassword: string }
): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>('/api/profile/password', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function fetchNotes(token: string): Promise<{ notes: NoteItem[] }> {
  return request<{ notes: NoteItem[] }>('/api/notes', {
    method: 'GET',
    token,
  });
}

export function createNote(
  token: string,
  payload: { title: string; body: string }
): Promise<{ note: NoteItem }> {
  return request<{ note: NoteItem }>('/api/notes', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function updateNote(
  token: string,
  id: string,
  payload: { title?: string; body?: string; pinned?: boolean }
): Promise<{ note: NoteItem }> {
  return request<{ note: NoteItem }>(`/api/notes/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    token,
    body: payload,
  });
}

export function deleteNote(token: string, id: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/notes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token,
  });
}
