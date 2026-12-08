export function formatPhoneInput(raw: string): string {
  const cleaned = raw.replace(/[^\d+]/g, '');
  if (!cleaned) return '';

  const startsWithPlus7 = cleaned.startsWith('+7');
  const startsWith8 = cleaned.startsWith('8') && !cleaned.startsWith('+');
  const startsWith7 = cleaned.startsWith('7') && !cleaned.startsWith('+');

  if (startsWithPlus7 || startsWith8 || startsWith7) {
    const digits = cleaned.replace(/\D/g, '').slice(0, 11);
    const local = digits.slice(1);
    let result = '+7';
    if (local.length > 0) result += ` (${local.slice(0, 3)}`;
    if (local.length >= 3) result += ')';
    if (local.length > 3) result += ` ${local.slice(3, 6)}`;
    if (local.length > 6) result += `-${local.slice(6, 8)}`;
    if (local.length > 8) result += `-${local.slice(8, 10)}`;
    return result;
  }

  if (cleaned.startsWith('+')) {
    return '+' + cleaned.slice(1).replace(/\D/g, '').slice(0, 15);
  }

  return cleaned.replace(/\D/g, '').slice(0, 15);
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'П';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  barClass: string;
  textClass: string;
}

export function evaluatePasswordStrength(password: string): PasswordStrength {
  if (!password) {
    return {
      score: 0,
      label: 'Минимум 8 символов',
      barClass: 'bg-slate-200',
      textClass: 'text-slate-500',
    };
  }

  let points = 0;
  if (password.length >= 8) points += 1;
  if (password.length >= 12) points += 1;
  if (/[a-zа-яё]/i.test(password) && /\d/.test(password)) points += 1;
  if (/[^a-zа-яё0-9\s]/i.test(password) || (/[A-ZА-ЯЁ]/.test(password) && /[a-zа-яё]/.test(password))) {
    points += 1;
  }

  if (password.length < 8) {
    return {
      score: 1,
      label: 'Слишком короткий (нужно от 8 символов)',
      barClass: 'bg-red-600',
      textClass: 'text-red-700',
    };
  }

  if (points <= 2) {
    return {
      score: 2,
      label: 'Средняя надёжность',
      barClass: 'bg-amber-600',
      textClass: 'text-amber-700',
    };
  }

  if (points === 3) {
    return {
      score: 3,
      label: 'Хороший пароль',
      barClass: 'bg-blue-700',
      textClass: 'text-blue-800',
    };
  }

  return {
    score: 4,
    label: 'Надёжный пароль',
    barClass: 'bg-emerald-700',
    textClass: 'text-emerald-800',
  };
}
