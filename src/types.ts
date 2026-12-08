export interface PublicUser {
  id: string;
  name: string;
  phone: string;
  email: string;
  createdAt: string;
  lastLoginAt: string;
}

export interface NoteItem {
  id: string;
  userId: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export type AuthMode = 'login' | 'register';

export type HomeSection = 'overview' | 'profile' | 'notes' | 'security';

export interface AuthResponse {
  token: string;
  expiresAt: string;
  user: PublicUser;
}

export interface ApiErrorPayload {
  error?: string;
  fieldErrors?: Record<string, string>;
}

export class ApiError extends Error {
  status: number;
  fieldErrors?: Record<string, string>;

  constructor(message: string, status: number, fieldErrors?: Record<string, string>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}
