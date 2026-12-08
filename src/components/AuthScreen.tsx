import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react';
import { loginUser, registerUser } from '../lib/api';
import { evaluatePasswordStrength, formatPhoneInput } from '../lib/format';
import { ApiError, type AuthMode, type PublicUser } from '../types';
import authArchImg from '../assets/images/auth_architecture_light_1796477488490.jpg';

const AUTH_IMAGE_SRC = authArchImg;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

interface AuthScreenProps {
  initialNotice?: string | null;
  onAuthenticated: (payload: {
    token: string;
    user: PublicUser;
    justRegistered: boolean;
  }) => void;
}

export function AuthScreen({ initialNotice, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [imageFailed, setImageFailed] = useState(false);

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Register fields
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(initialNotice ?? null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const passwordStrength = evaluatePasswordStrength(regPassword);

  function switchMode(nextMode: AuthMode) {
    if (nextMode === mode) return;
    setMode(nextMode);
    setFormError(null);
    setFieldErrors({});
  }

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    const errors: Record<string, string> = {};
    const email = loginEmail.trim().toLowerCase();
    if (!EMAIL_REGEX.test(email)) {
      errors.email = 'Введите корректный email.';
    }
    if (!loginPassword) {
      errors.password = 'Введите пароль.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const result = await loginUser({ email, password: loginPassword });
      onAuthenticated({
        token: result.token,
        user: result.user,
        justRegistered: false,
      });
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setFormError(err.message);
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      } else {
        setFormError('Не удалось выполнить вход. Попробуйте ещё раз.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegisterSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    const errors: Record<string, string> = {};
    const name = regName.trim().replace(/\s+/g, ' ');
    const phone = regPhone.trim();
    const phoneDigits = phone.replace(/\D/g, '');
    const email = regEmail.trim().toLowerCase();

    if (name.length < 2 || name.length > 80) {
      errors.name = 'Введите имя (от 2 до 80 символов).';
    }
    if (phoneDigits.length < 7 || phoneDigits.length > 15) {
      errors.phone = 'Введите корректный номер телефона (от 7 до 15 цифр).';
    }
    if (!EMAIL_REGEX.test(email)) {
      errors.email = 'Введите корректный email.';
    }
    if (regPassword.length < 8) {
      errors.password = 'Пароль должен содержать минимум 8 символов.';
    } else if (regPassword.length > 128) {
      errors.password = 'Пароль не может быть длиннее 128 символов.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const result = await registerUser({
        name,
        phone,
        email,
        password: regPassword,
      });
      onAuthenticated({
        token: result.token,
        user: result.user,
        justRegistered: true,
      });
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setFormError(err.message);
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      } else {
        setFormError('Не удалось завершить регистрацию. Попробуйте ещё раз.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen w-full grid lg:grid-cols-12 items-stretch bg-white">
      {/* Left architectural visual column */}
      <aside className="relative hidden lg:flex lg:col-span-6 flex-col justify-between overflow-hidden bg-slate-900 p-12 text-white">
        {!imageFailed ? (
          <img
            src={AUTH_IMAGE_SRC}
            alt="Светлый минималистичный интерьер с бетонными арками и панорамным окном"
            referrerPolicy="no-referrer"
            onError={() => setImageFailed(true)}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-slate-800 via-slate-900 to-blue-950"
          />
        )}

        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-slate-950/25"
        />

        <div className="relative z-10 flex items-center justify-between">
          <span className="font-display text-2xl font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            Поток
          </span>
        </div>

        <div className="relative z-10 max-w-lg space-y-4">
          <h1 className="font-display text-4xl font-semibold leading-[1.15] tracking-tight text-white">
            Спокойное пространство для ваших данных и заметок
          </h1>
          <p className="text-[15px] leading-relaxed text-slate-200/95">
            Быстрая регистрация по номеру телефона и email. После входа сразу открывается
            главная страница с вашим профилем и личными записями.
          </p>
          <div className="pt-3 flex items-center gap-3 text-xs text-slate-300 tracking-[0.01em]">
            <span>Личный профиль</span>
            <span aria-hidden="true">·</span>
            <span>Заметки и поиск</span>
            <span aria-hidden="true">·</span>
            <span>Защищённый вход</span>
          </div>
        </div>
      </aside>

      {/* Right auth form column */}
      <main className="lg:col-span-6 flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-16 lg:py-12 bg-white">
        <div className="flex items-center justify-between lg:justify-end">
          <span className="lg:hidden font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Поток
          </span>
          <span className="text-xs text-slate-500">
            {mode === 'login' ? 'Авторизация' : 'Новый аккаунт'}
          </span>
        </div>

        <div className="mx-auto w-full max-w-[420px] py-10">
          {/* Segmented mode switcher */}
          <div
            role="tablist"
            aria-label="Выбор формы"
            className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 mb-8"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => switchMode('login')}
              className={`h-10 rounded-md text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Вход
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => switchMode('register')}
              className={`h-10 rounded-md text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Регистрация
            </button>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {mode === 'login' ? (
              <motion.div
                key="login"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              >
                <div className="mb-7">
                  <h2 className="font-display text-[28px] font-bold tracking-tight text-slate-900 leading-tight">
                    Вход в аккаунт
                  </h2>
                  <p className="mt-2 text-sm text-slate-600">
                    Введите email и пароль, чтобы перейти на главную страницу.
                  </p>
                </div>

                {formError && (
                  <div
                    role="alert"
                    className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50/80 px-3.5 py-3 text-sm text-red-800"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
                    <span>{formError}</span>
                  </div>
                )}

                <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
                  <div>
                    <label
                      htmlFor="login-email"
                      className="block text-sm font-medium text-slate-800 mb-1.5"
                    >
                      Email
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={loginEmail}
                      onChange={(e) => {
                        setLoginEmail(e.target.value);
                        if (fieldErrors.email) {
                          setFieldErrors((prev) => ({ ...prev, email: '' }));
                        }
                      }}
                      placeholder="name@example.com"
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
                      className={`h-11 w-full rounded-lg border px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors ${
                        fieldErrors.email
                          ? 'border-red-400 bg-red-50/30'
                          : 'border-slate-300 bg-white hover:border-slate-400 focus:border-blue-700'
                      }`}
                    />
                    {fieldErrors.email && (
                      <p id="login-email-error" className="mt-1.5 text-xs text-red-700">
                        {fieldErrors.email}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-sm font-medium text-slate-800 mb-1.5"
                    >
                      Пароль
                    </label>
                    <div className="relative">
                      <input
                        id="login-password"
                        type={showLoginPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={loginPassword}
                        onChange={(e) => {
                          setLoginPassword(e.target.value);
                          if (fieldErrors.password) {
                            setFieldErrors((prev) => ({ ...prev, password: '' }));
                          }
                        }}
                        placeholder="Введите пароль"
                        aria-invalid={Boolean(fieldErrors.password)}
                        aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                        className={`h-11 w-full rounded-lg border pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 transition-colors ${
                          fieldErrors.password
                            ? 'border-red-400 bg-red-50/30'
                            : 'border-slate-300 bg-white hover:border-slate-400 focus:border-blue-700'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword((v) => !v)}
                        aria-label={showLoginPassword ? 'Скрыть пароль' : 'Показать пароль'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        {showLoginPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    {fieldErrors.password && (
                      <p id="login-password-error" className="mt-1.5 text-xs text-red-700">
                        {fieldErrors.password}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="mt-2 h-11 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-medium text-white hover:bg-blue-800 active:bg-blue-900 disabled:opacity-60 transition-colors duration-150 whitespace-nowrap cursor-pointer"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Выполняется вход…</span>
                      </>
                    ) : (
                      <>
                        <span>Войти</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </form>

                <p className="mt-6 text-center text-sm text-slate-600">
                  Нет аккаунта?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="font-medium text-blue-700 hover:text-blue-900 underline-offset-4 hover:underline cursor-pointer"
                  >
                    Зарегистрироваться
                  </button>
                </p>
              </motion.div>
            ) : (
              <motion.div
                key="register"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              >
                <div className="mb-7">
                  <h2 className="font-display text-[28px] font-bold tracking-tight text-slate-900 leading-tight">
                    Создать аккаунт
                  </h2>
                  <p className="mt-2 text-sm text-slate-600">
                    Заполните данные для регистрации и сразу перейдите на главную страницу.
                  </p>
                </div>

                {formError && (
                  <div
                    role="alert"
                    className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50/80 px-3.5 py-3 text-sm text-red-800"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
                    <span>{formError}</span>
                  </div>
                )}

                <form onSubmit={handleRegisterSubmit} noValidate className="space-y-4">
                  <div>
                    <label
                      htmlFor="reg-name"
                      className="block text-sm font-medium text-slate-800 mb-1.5"
                    >
                      Имя
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      autoComplete="name"
                      required
                      maxLength={80}
                      value={regName}
                      onChange={(e) => {
                        setRegName(e.target.value);
                        if (fieldErrors.name) {
                          setFieldErrors((prev) => ({ ...prev, name: '' }));
                        }
                      }}
                      placeholder="Алексей Смирнов"
                      aria-invalid={Boolean(fieldErrors.name)}
                      aria-describedby={fieldErrors.name ? 'reg-name-error' : undefined}
                      className={`h-11 w-full rounded-lg border px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors ${
                        fieldErrors.name
                          ? 'border-red-400 bg-red-50/30'
                          : 'border-slate-300 bg-white hover:border-slate-400 focus:border-blue-700'
                      }`}
                    />
                    {fieldErrors.name && (
                      <p id="reg-name-error" className="mt-1.5 text-xs text-red-700">
                        {fieldErrors.name}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="reg-phone"
                      className="block text-sm font-medium text-slate-800 mb-1.5"
                    >
                      Номер телефона
                    </label>
                    <input
                      id="reg-phone"
                      type="tel"
                      autoComplete="tel"
                      required
                      maxLength={25}
                      value={regPhone}
                      onChange={(e) => {
                        setRegPhone(formatPhoneInput(e.target.value));
                        if (fieldErrors.phone) {
                          setFieldErrors((prev) => ({ ...prev, phone: '' }));
                        }
                      }}
                      placeholder="+7 (999) 123-45-67"
                      aria-invalid={Boolean(fieldErrors.phone)}
                      aria-describedby={fieldErrors.phone ? 'reg-phone-error' : undefined}
                      className={`h-11 w-full rounded-lg border px-3.5 text-sm font-mono tabular-nums text-slate-900 placeholder:font-sans placeholder:text-slate-400 transition-colors ${
                        fieldErrors.phone
                          ? 'border-red-400 bg-red-50/30'
                          : 'border-slate-300 bg-white hover:border-slate-400 focus:border-blue-700'
                      }`}
                    />
                    {fieldErrors.phone && (
                      <p id="reg-phone-error" className="mt-1.5 text-xs text-red-700">
                        {fieldErrors.phone}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="reg-email"
                      className="block text-sm font-medium text-slate-800 mb-1.5"
                    >
                      Email
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      autoComplete="email"
                      required
                      maxLength={160}
                      value={regEmail}
                      onChange={(e) => {
                        setRegEmail(e.target.value);
                        if (fieldErrors.email) {
                          setFieldErrors((prev) => ({ ...prev, email: '' }));
                        }
                      }}
                      placeholder="name@example.com"
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={fieldErrors.email ? 'reg-email-error' : undefined}
                      className={`h-11 w-full rounded-lg border px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors ${
                        fieldErrors.email
                          ? 'border-red-400 bg-red-50/30'
                          : 'border-slate-300 bg-white hover:border-slate-400 focus:border-blue-700'
                      }`}
                    />
                    {fieldErrors.email && (
                      <p id="reg-email-error" className="mt-1.5 text-xs text-red-700">
                        {fieldErrors.email}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="reg-password"
                      className="block text-sm font-medium text-slate-800 mb-1.5"
                    >
                      Пароль
                    </label>
                    <div className="relative">
                      <input
                        id="reg-password"
                        type={showRegPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        maxLength={128}
                        value={regPassword}
                        onChange={(e) => {
                          setRegPassword(e.target.value);
                          if (fieldErrors.password) {
                            setFieldErrors((prev) => ({ ...prev, password: '' }));
                          }
                        }}
                        placeholder="Минимум 8 символов"
                        aria-invalid={Boolean(fieldErrors.password)}
                        aria-describedby="reg-password-hint"
                        className={`h-11 w-full rounded-lg border pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 transition-colors ${
                          fieldErrors.password
                            ? 'border-red-400 bg-red-50/30'
                            : 'border-slate-300 bg-white hover:border-slate-400 focus:border-blue-700'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword((v) => !v)}
                        aria-label={showRegPassword ? 'Скрыть пароль' : 'Показать пароль'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        {showRegPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>

                    <div id="reg-password-hint" className="mt-2 space-y-1.5">
                      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                        {[1, 2, 3, 4].map((step) => (
                          <span
                            key={step}
                            className={`h-1 rounded-full transition-colors ${
                              passwordStrength.score >= step
                                ? passwordStrength.barClass
                                : 'bg-slate-200'
                            }`}
                          />
                        ))}
                      </div>
                      <p className={`text-xs ${fieldErrors.password ? 'text-red-700' : passwordStrength.textClass}`}>
                        {fieldErrors.password || passwordStrength.label}
                      </p>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="mt-2 h-11 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-medium text-white hover:bg-blue-800 active:bg-blue-900 disabled:opacity-60 transition-colors duration-150 whitespace-nowrap cursor-pointer"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Создание аккаунта…</span>
                      </>
                    ) : (
                      <>
                        <span>Создать аккаунт</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </form>

                <p className="mt-6 text-center text-sm text-slate-600">
                  Уже есть аккаунт?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="font-medium text-blue-700 hover:text-blue-900 underline-offset-4 hover:underline cursor-pointer"
                  >
                    Войти
                  </button>
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <footer className="text-center lg:text-left text-xs text-slate-400">
          © {new Date().getFullYear()} Поток
        </footer>
      </main>
    </div>
  );
}
