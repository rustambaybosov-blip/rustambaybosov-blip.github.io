import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Home,
  Loader2,
  LogOut,
  Menu,
  Pin,
  Plus,
  Search,
  Shield,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  changePassword,
  createNote,
  deleteNote,
  fetchMe,
  fetchNotes,
  isStaticHosting,
  logoutUser,
  updateNote,
  updateProfile,
} from '../lib/api';
import {
  evaluatePasswordStrength,
  formatDateTime,
  formatPhoneInput,
  formatShortDate,
  getInitials,
} from '../lib/format';
import { ApiError, type HomeSection, type NoteItem, type PublicUser } from '../types';
import homeDeskImg from '../assets/images/home_minimal_desk_1796477488671.jpg';

const BANNER_IMAGE_SRC = homeDeskImg;

const SECTION_LABELS: Record<HomeSection, string> = {
  overview: 'Главная',
  profile: 'Профиль',
  notes: 'Заметки',
  security: 'Безопасность',
};

interface HomeWorkspaceProps {
  token: string;
  user: PublicUser;
  justRegistered: boolean;
  onUserUpdated: (user: PublicUser) => void;
  onSignedOut: (notice?: string) => void;
}

export function HomeWorkspace({
  token,
  user,
  justRegistered,
  onUserUpdated,
  onSignedOut,
}: HomeWorkspaceProps) {
  const [section, setSection] = useState<HomeSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showWelcomeBanner, setShowWelcomeBanner] = useState(justRegistered);
  const [bannerImageFailed, setBannerImageFailed] = useState(false);

  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [notesLoading, setNotesLoading] = useState(true);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [activeSessions, setActiveSessions] = useState<number>(1);

  // Quick note on overview
  const [quickTitle, setQuickTitle] = useState('');
  const [quickSaving, setQuickSaving] = useState(false);

  // Full notes page
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteSearch, setNoteSearch] = useState('');
  const [noteFilter, setNoteFilter] = useState<'all' | 'pinned'>('all');

  // Profile form
  const [profileName, setProfileName] = useState(user.name);
  const [profilePhone, setProfilePhone] = useState(user.phone);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Security password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    setProfileName(user.name);
    setProfilePhone(user.phone);
  }, [user.name, user.phone]);

  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      setNotesLoading(true);
      setNotesError(null);
      try {
        const [notesRes, meRes] = await Promise.all([fetchNotes(token), fetchMe(token)]);
        if (cancelled) return;
        setNotes(notesRes.notes);
        setActiveSessions(meRes.activeSessions);
        onUserUpdated(meRes.user);
      } catch (err: unknown) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          onSignedOut('Сессия истекла. Пожалуйста, войдите снова.');
          return;
        }
        setNotesError(err instanceof Error ? err.message : 'Не удалось загрузить данные.');
      } finally {
        if (!cancelled) setNotesLoading(false);
      }
    }

    loadInitial();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const filteredNotes = useMemo(() => {
    const q = noteSearch.trim().toLowerCase();
    return notes.filter((n) => {
      if (noteFilter === 'pinned' && !n.pinned) return false;
      if (!q) return true;
      return n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q);
    });
  }, [notes, noteSearch, noteFilter]);

  const firstName = user.name.split(/\s+/)[0] || user.name;
  const initials = getInitials(user.name);
  const newPasswordStrength = evaluatePasswordStrength(newPassword);

  function handleUnauthorized(err: unknown): boolean {
    if (err instanceof ApiError && err.status === 401) {
      onSignedOut('Сессия истекла. Пожалуйста, войдите снова.');
      return true;
    }
    return false;
  }

  async function handleLogout() {
    setSigningOut(true);
    try {
      await logoutUser(token);
    } catch {
      // Clear local session regardless of network response
    } finally {
      setSigningOut(false);
      onSignedOut();
    }
  }

  async function handleQuickAddNote(e: FormEvent) {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title) return;
    setQuickSaving(true);
    setNotesError(null);
    try {
      const res = await createNote(token, { title, body: '' });
      setNotes((prev) => [res.note, ...prev]);
      setQuickTitle('');
    } catch (err: unknown) {
      if (handleUnauthorized(err)) return;
      setNotesError(err instanceof Error ? err.message : 'Не удалось создать заметку.');
    } finally {
      setQuickSaving(false);
    }
  }

  async function handleCreateNote(e: FormEvent) {
    e.preventDefault();
    const title = noteTitle.trim();
    if (!title) return;
    setNoteSaving(true);
    setNotesError(null);
    try {
      const res = await createNote(token, { title, body: noteBody.trim() });
      setNotes((prev) => [res.note, ...prev]);
      setNoteTitle('');
      setNoteBody('');
    } catch (err: unknown) {
      if (handleUnauthorized(err)) return;
      setNotesError(err instanceof Error ? err.message : 'Не удалось создать заметку.');
    } finally {
      setNoteSaving(false);
    }
  }

  async function handleTogglePin(note: NoteItem) {
    try {
      const res = await updateNote(token, note.id, { pinned: !note.pinned });
      setNotes((prev) =>
        prev
          .map((item) => (item.id === note.id ? res.note : item))
          .sort((a, b) => {
            if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
            return b.updatedAt.localeCompare(a.updatedAt);
          })
      );
    } catch (err: unknown) {
      if (handleUnauthorized(err)) return;
      setNotesError(err instanceof Error ? err.message : 'Не удалось обновить заметку.');
    }
  }

  async function handleDeleteNote(noteId: string) {
    try {
      await deleteNote(token, noteId);
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
    } catch (err: unknown) {
      if (handleUnauthorized(err)) return;
      setNotesError(err instanceof Error ? err.message : 'Не удалось удалить заметку.');
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setProfileMessage(null);
    const name = profileName.trim().replace(/\s+/g, ' ');
    const phone = profilePhone.trim();
    if (name.length < 2) {
      setProfileMessage({ type: 'error', text: 'Введите имя (минимум 2 символа).' });
      return;
    }
    if (phone.replace(/\D/g, '').length < 7) {
      setProfileMessage({ type: 'error', text: 'Введите корректный номер телефона.' });
      return;
    }

    setProfileSaving(true);
    try {
      const res = await updateProfile(token, { name, phone });
      onUserUpdated(res.user);
      setProfileMessage({ type: 'success', text: 'Изменения профиля сохранены.' });
    } catch (err: unknown) {
      if (handleUnauthorized(err)) return;
      setProfileMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Не удалось сохранить изменения.',
      });
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleSavePassword(e: FormEvent) {
    e.preventDefault();
    setPasswordMessage(null);

    if (!currentPassword) {
      setPasswordMessage({ type: 'error', text: 'Введите текущий пароль.' });
      return;
    }
    if (newPassword.length < 8) {
      setPasswordMessage({
        type: 'error',
        text: 'Новый пароль должен содержать минимум 8 символов.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMessage({ type: 'error', text: 'Новые пароли не совпадают.' });
      return;
    }

    setPasswordSaving(true);
    try {
      await changePassword(token, { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setActiveSessions(1);
      setPasswordMessage({
        type: 'success',
        text: 'Пароль обновлён. Остальные активные сессии завершены.',
      });
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 401 && err.message.includes('Сессия')) {
        onSignedOut('Сессия истекла. Пожалуйста, войдите снова.');
        return;
      }
      setPasswordMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Не удалось изменить пароль.',
      });
    } finally {
      setPasswordSaving(false);
    }
  }

  const navItems: { id: HomeSection; label: string; icon: typeof Home }[] = [
    { id: 'overview', label: 'Главная', icon: Home },
    { id: 'profile', label: 'Профиль', icon: User },
    { id: 'notes', label: 'Заметки', icon: FileText },
    { id: 'security', label: 'Безопасность', icon: Shield },
  ];

  function selectSection(next: HomeSection) {
    setSection(next);
    setMobileMenuOpen(false);
  }

  return (
    <div className="min-h-screen flex bg-[#F8F9FB] text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col justify-between border-r border-slate-200 bg-white">
        <div>
          <div className="h-16 flex items-center px-6 border-b border-slate-200">
            <span className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              Поток
            </span>
          </div>

          <nav aria-label="Разделы кабинета" className="p-4 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectSection(item.id)}
                  className={`w-full h-10 flex items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                  {item.id === 'notes' && notes.length > 0 && (
                    <span className="ml-auto text-xs font-mono tabular-nums text-slate-500">
                      {notes.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200">
          <div className="flex items-center gap-3 px-2 py-1.5">
            <div className="h-9 w-9 shrink-0 rounded-lg bg-slate-900 text-white font-display text-xs font-semibold flex items-center justify-center">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900 truncate">{user.name}</p>
              <p className="text-xs text-slate-500 truncate">{user.email}</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex w-72 max-w-[85vw] flex-col justify-between bg-white border-r border-slate-200">
            <div>
              <div className="h-16 flex items-center justify-between px-5 border-b border-slate-200">
                <span className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
                  Поток
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Закрыть меню"
                  className="h-10 w-10 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <nav aria-label="Разделы кабинета" className="p-4 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectSection(item.id)}
                      className={`w-full h-11 flex items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-blue-50 text-blue-800'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <div className="p-4 border-t border-slate-200">
              <p className="text-sm font-medium text-slate-900 truncate">{user.name}</p>
              <p className="text-xs text-slate-500 truncate">{user.email}</p>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, single action on right */}
        <header className="h-16 shrink-0 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-10 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Открыть меню"
              className="lg:hidden h-10 w-10 -ml-1 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 whitespace-nowrap shrink-0">Поток</span>
              <span className="text-slate-300" aria-hidden="true">/</span>
              <span className="font-medium text-slate-900 truncate">
                {SECTION_LABELS[section]}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={signingOut}
            className="h-10 inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{signingOut ? 'Выход…' : 'Выйти'}</span>
          </button>
        </header>

        <main className="flex-1 w-full max-w-[1120px] mx-auto px-4 sm:px-6 lg:px-10 py-8 lg:py-10">
          {showWelcomeBanner && section === 'overview' && (
            <div className="mb-6 flex items-start justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 px-5 py-4 text-sm text-emerald-900">
              <div className="flex items-start gap-3">
                <CheckCircle2
                  className="h-5 w-5 shrink-0 text-emerald-700 mt-0.5"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-medium">Регистрация прошла успешно</p>
                  <p className="mt-0.5 text-emerald-800/90">
                    Аккаунт создан для <span className="font-medium">{user.email}</span>. Вы вошли
                    на главную страницу.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWelcomeBanner(false)}
                aria-label="Скрыть уведомление"
                className="h-8 w-8 shrink-0 flex items-center justify-center rounded-md text-emerald-800 hover:bg-emerald-100 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {section === 'overview' && (
            <motion.div
              key="overview"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-8"
            >
              {/* Hero banner */}
              <section className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-900 text-white min-h-[220px] flex flex-col justify-end p-6 sm:p-8 lg:p-10">
                {!bannerImageFailed ? (
                  <img
                    src={BANNER_IMAGE_SRC}
                    alt="Минималистичный рабочий стол с блокнотом и ручкой"
                    referrerPolicy="no-referrer"
                    onError={() => setBannerImageFailed(true)}
                    className="absolute inset-0 h-full w-full object-cover object-center"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-r from-slate-900 via-slate-800 to-blue-950"
                  />
                )}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-slate-950/15"
                />
                <div className="relative z-10 max-w-2xl">
                  <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
                    Добро пожаловать, {firstName}
                  </h1>
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-200">
                    <span>{user.email}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{user.phone}</span>
                  </div>
                </div>
              </section>

              {/* Flat 3-column metric strip with hairline dividers */}
              <section className="grid grid-cols-1 sm:grid-cols-3 rounded-xl border border-slate-200 bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                <div className="p-6">
                  <p className="text-xs text-slate-500">Дата регистрации</p>
                  <p className="mt-2 font-display text-lg font-semibold text-slate-900 tabular-nums">
                    {formatShortDate(user.createdAt)}
                  </p>
                </div>
                <div className="p-6">
                  <p className="text-xs text-slate-500">Номер телефона</p>
                  <p className="mt-2 font-mono text-base font-medium text-slate-900 tabular-nums">
                    {user.phone}
                  </p>
                </div>
                <div className="p-6">
                  <p className="text-xs text-slate-500">Личных заметок</p>
                  <p className="mt-2 font-display text-lg font-semibold text-slate-900 tabular-nums">
                    {notesLoading ? '—' : notes.length}
                  </p>
                </div>
              </section>

              {/* Two-column content split */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                {/* Account summary */}
                <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6">
                  <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
                    <h2 className="font-display text-lg font-semibold text-slate-900">
                      Данные аккаунта
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSection('profile')}
                      className="text-sm font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Изменить
                    </button>
                  </div>

                  <dl className="divide-y divide-slate-100 text-sm">
                    <div className="py-3.5 flex items-baseline justify-between gap-4">
                      <dt className="text-slate-500 shrink-0">Имя</dt>
                      <dd className="font-medium text-slate-900 text-right truncate">
                        {user.name}
                      </dd>
                    </div>
                    <div className="py-3.5 flex items-baseline justify-between gap-4">
                      <dt className="text-slate-500 shrink-0">Телефон</dt>
                      <dd className="font-mono tabular-nums text-slate-900 text-right truncate">
                        {user.phone}
                      </dd>
                    </div>
                    <div className="py-3.5 flex items-baseline justify-between gap-4">
                      <dt className="text-slate-500 shrink-0">Email</dt>
                      <dd className="text-slate-900 text-right truncate">{user.email}</dd>
                    </div>
                    <div className="py-3.5 flex items-baseline justify-between gap-4">
                      <dt className="text-slate-500 shrink-0">Последний вход</dt>
                      <dd className="font-mono text-xs tabular-nums text-slate-700 text-right">
                        {formatDateTime(user.lastLoginAt)}
                      </dd>
                    </div>
                  </dl>
                </section>

                {/* Quick notes */}
                <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6">
                  <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
                    <h2 className="font-display text-lg font-semibold text-slate-900">
                      Быстрые заметки
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSection('notes')}
                      className="text-sm font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Все заметки
                    </button>
                  </div>

                  <form onSubmit={handleQuickAddNote} className="mt-4 flex items-center gap-2.5">
                    <input
                      type="text"
                      maxLength={120}
                      value={quickTitle}
                      onChange={(e) => setQuickTitle(e.target.value)}
                      placeholder="Записать задачу или мысль…"
                      aria-label="Новая заметка"
                      className="h-10 flex-1 min-w-0 rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-700 transition-colors"
                    />
                    <button
                      type="submit"
                      disabled={quickSaving || !quickTitle.trim()}
                      className="h-10 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {quickSaving ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>Добавить</span>
                    </button>
                  </form>

                  {notesError && (
                    <p role="alert" className="mt-3 text-xs text-red-700">
                      {notesError}
                    </p>
                  )}

                  <div className="mt-4 divide-y divide-slate-100">
                    {notesLoading ? (
                      <div className="space-y-3 py-2">
                        <div className="h-10 rounded-md bg-slate-100 animate-pulse" />
                        <div className="h-10 rounded-md bg-slate-100 animate-pulse" />
                      </div>
                    ) : notes.length === 0 ? (
                      <div className="py-8 text-center">
                        <p className="text-sm font-medium text-slate-700">Пока нет заметок</p>
                        <p className="mt-1 text-xs text-slate-500">
                          Добавьте первую запись выше — она сохранится в вашем аккаунте.
                        </p>
                      </div>
                    ) : (
                      notes.slice(0, 5).map((note) => (
                        <div
                          key={note.id}
                          className="py-3 flex items-start justify-between gap-3 group"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {note.title}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
                              {note.pinned ? 'Закреплено · ' : ''}
                              {formatDateTime(note.updatedAt)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleTogglePin(note)}
                              aria-label={note.pinned ? 'Открепить заметку' : 'Закрепить заметку'}
                              className={`h-8 w-8 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                                note.pinned
                                  ? 'text-blue-700 bg-blue-50'
                                  : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteNote(note.id)}
                              aria-label="Удалить заметку"
                              className="h-8 w-8 flex items-center justify-center rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>
            </motion.div>
          )}

          {section === 'profile' && (
            <motion.section
              key="profile"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-xl rounded-xl border border-slate-200 bg-white p-6 sm:p-8"
            >
              <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                Профиль пользователя
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Обновите имя и контактный номер телефона.
              </p>

              {profileMessage && (
                <div
                  role="alert"
                  className={`mt-6 flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm ${
                    profileMessage.type === 'success'
                      ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900'
                      : 'border-red-200 bg-red-50/80 text-red-800'
                  }`}
                >
                  {profileMessage.type === 'success' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
                  )}
                  <span>{profileMessage.text}</span>
                </div>
              )}

              <form onSubmit={handleSaveProfile} className="mt-6 space-y-5">
                <div>
                  <label
                    htmlFor="profile-name"
                    className="block text-sm font-medium text-slate-800 mb-1.5"
                  >
                    Имя
                  </label>
                  <input
                    id="profile-name"
                    type="text"
                    required
                    maxLength={80}
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 hover:border-slate-400 focus:border-blue-700 transition-colors"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-phone"
                    className="block text-sm font-medium text-slate-800 mb-1.5"
                  >
                    Номер телефона
                  </label>
                  <input
                    id="profile-phone"
                    type="tel"
                    required
                    maxLength={25}
                    value={profilePhone}
                    onChange={(e) => setProfilePhone(formatPhoneInput(e.target.value))}
                    className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-mono tabular-nums text-slate-900 hover:border-slate-400 focus:border-blue-700 transition-colors"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-email"
                    className="block text-sm font-medium text-slate-800 mb-1.5"
                  >
                    Email
                  </label>
                  <input
                    id="profile-email"
                    type="email"
                    readOnly
                    value={user.email}
                    className="h-11 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-500 cursor-not-allowed"
                  />
                  <p className="mt-1.5 text-xs text-slate-500">
                    Email используется для входа в аккаунт и не изменяется.
                  </p>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={profileSaving}
                    className="h-11 inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {profileSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    <span>{profileSaving ? 'Сохранение…' : 'Сохранить изменения'}</span>
                  </button>
                </div>
              </form>
            </motion.section>
          )}

          {section === 'notes' && (
            <motion.div
              key="notes"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-6"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                    Личные заметки
                  </h1>
                  <p className="mt-1 text-sm text-slate-600">
                    {isStaticHosting()
                      ? 'Видны только вам и сохраняются локально в этом браузере.'
                      : 'Видны только вам и сохраняются на сервере.'}
                  </p>
                </div>

                <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 self-start">
                  <button
                    type="button"
                    onClick={() => setNoteFilter('all')}
                    className={`h-8 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      noteFilter === 'all'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Все ({notes.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoteFilter('pinned')}
                    className={`h-8 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      noteFilter === 'pinned'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Закреплённые ({notes.filter((n) => n.pinned).length})
                  </button>
                </div>
              </div>

              {/* Create form */}
              <form
                onSubmit={handleCreateNote}
                className="rounded-xl border border-slate-200 bg-white p-6 space-y-3"
              >
                <input
                  type="text"
                  maxLength={120}
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder="Заголовок заметки"
                  aria-label="Заголовок заметки"
                  className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 placeholder:font-normal placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-700 transition-colors"
                />
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  placeholder="Текст заметки (необязательно)"
                  aria-label="Текст заметки"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-700 transition-colors resize-y"
                />
                <div className="flex items-center justify-between gap-4 pt-1">
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    {noteBody.length} / 2000
                  </span>
                  <button
                    type="submit"
                    disabled={noteSaving || !noteTitle.trim()}
                    className="h-10 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {noteSaving ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>Сохранить заметку</span>
                  </button>
                </div>
              </form>

              {/* Search */}
              <div className="relative">
                <Search
                  className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={noteSearch}
                  onChange={(e) => setNoteSearch(e.target.value)}
                  placeholder="Поиск по заголовку или тексту…"
                  aria-label="Поиск заметок"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 hover:border-slate-300 focus:border-blue-700 transition-colors"
                />
              </div>

              {notesError && (
                <p role="alert" className="text-sm text-red-700">
                  {notesError}
                </p>
              )}

              {/* Notes table/list */}
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-200">
                {notesLoading ? (
                  <div className="p-6 space-y-3">
                    <div className="h-14 rounded-md bg-slate-100 animate-pulse" />
                    <div className="h-14 rounded-md bg-slate-100 animate-pulse" />
                  </div>
                ) : filteredNotes.length === 0 ? (
                  <div className="p-10 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      {notes.length === 0 ? 'У вас пока нет заметок' : 'Ничего не найдено'}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {notes.length === 0
                        ? 'Создайте первую заметку в форме выше.'
                        : 'Попробуйте изменить поисковый запрос или фильтр.'}
                    </p>
                  </div>
                ) : (
                  filteredNotes.map((note) => (
                    <article
                      key={note.id}
                      className="p-5 sm:p-6 flex items-start justify-between gap-4"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <h3 className="font-display text-base font-semibold text-slate-900 break-words">
                          {note.title}
                        </h3>
                        {note.body && (
                          <p className="text-sm leading-relaxed text-slate-600 whitespace-pre-wrap break-words max-w-2xl">
                            {note.body}
                          </p>
                        )}
                        <p className="pt-1 text-xs text-slate-500 font-mono tabular-nums">
                          {note.pinned ? 'Закреплено · ' : ''}
                          Обновлено {formatDateTime(note.updatedAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleTogglePin(note)}
                          aria-label={note.pinned ? 'Открепить заметку' : 'Закрепить заметку'}
                          className={`h-9 w-9 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                            note.pinned
                              ? 'text-blue-700 bg-blue-50'
                              : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <Pin className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteNote(note.id)}
                          aria-label="Удалить заметку"
                          className="h-9 w-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </motion.div>
          )}

          {section === 'security' && (
            <motion.div
              key="security"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-xl space-y-6"
            >
              <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                  Смена пароля
                </h1>
                <p className="mt-1.5 text-sm text-slate-600">
                  После смены пароля все остальные активные сессии будут завершены.
                </p>

                {passwordMessage && (
                  <div
                    role="alert"
                    className={`mt-6 flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm ${
                      passwordMessage.type === 'success'
                        ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900'
                        : 'border-red-200 bg-red-50/80 text-red-800'
                    }`}
                  >
                    {passwordMessage.type === 'success' ? (
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700"
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertCircle
                        className="h-4 w-4 shrink-0 mt-0.5 text-red-600"
                        aria-hidden="true"
                      />
                    )}
                    <span>{passwordMessage.text}</span>
                  </div>
                )}

                <form onSubmit={handleSavePassword} className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="sec-current"
                      className="block text-sm font-medium text-slate-800 mb-1.5"
                    >
                      Текущий пароль
                    </label>
                    <input
                      id="sec-current"
                      type="password"
                      autoComplete="current-password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 hover:border-slate-400 focus:border-blue-700 transition-colors"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="sec-new"
                      className="block text-sm font-medium text-slate-800 mb-1.5"
                    >
                      Новый пароль
                    </label>
                    <input
                      id="sec-new"
                      type="password"
                      autoComplete="new-password"
                      required
                      maxLength={128}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 hover:border-slate-400 focus:border-blue-700 transition-colors"
                    />
                    <p className={`mt-1.5 text-xs ${newPasswordStrength.textClass}`}>
                      {newPasswordStrength.label}
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="sec-confirm"
                      className="block text-sm font-medium text-slate-800 mb-1.5"
                    >
                      Повторите новый пароль
                    </label>
                    <input
                      id="sec-confirm"
                      type="password"
                      autoComplete="new-password"
                      required
                      maxLength={128}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 hover:border-slate-400 focus:border-blue-700 transition-colors"
                    />
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={passwordSaving}
                      className="h-11 inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {passwordSaving && (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      )}
                      <span>{passwordSaving ? 'Обновление…' : 'Обновить пароль'}</span>
                    </button>
                  </div>
                </form>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Текущая сессия
                </h2>
                <dl className="mt-4 divide-y divide-slate-100 text-sm">
                  <div className="py-3 flex items-baseline justify-between gap-4">
                    <dt className="text-slate-500">Активных сессий</dt>
                    <dd className="font-mono tabular-nums text-slate-900">{activeSessions}</dd>
                  </div>
                  <div className="py-3 flex items-baseline justify-between gap-4">
                    <dt className="text-slate-500">Последний вход</dt>
                    <dd className="font-mono text-xs tabular-nums text-slate-700">
                      {formatDateTime(user.lastLoginAt)}
                    </dd>
                  </div>
                </dl>
                <p className="mt-3 text-xs text-slate-500 leading-relaxed">
                  Токен сессии хранится только в оперативной памяти вкладки и не записывается в
                  localStorage. При перезагрузке страницы потребуется повторный вход.
                </p>
              </section>
            </motion.div>
          )}
        </main>
      </div>
    </div>
  );
}
