import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Bell,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Save,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { z } from 'zod';
import { useAuth } from '../../app/providers/AuthProvider';
import { createAuthApi } from '../../shared/api/endpoints/auth';
import { createNotificationsApi } from '../../shared/api/endpoints/notifications';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type { ProfilePatchPayload, ProfileResponse } from '../../shared/api/types';
import { formatDateTimeEs } from '../../shared/lib/formatters';
import {
  COMMON_PHONE_PREFIXES,
  composePhoneE164,
  splitPhoneE164,
} from '../../shared/lib/phone';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { ErrorState, LoadingState } from '../../shared/ui/StateViews';

type AccountTab = 'profile' | 'security' | 'notifications';

const profileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, 'Ingresa un nombre visible de al menos 2 caracteres.')
    .max(100, 'El nombre no debe superar los 100 caracteres.'),
});

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Ingresa tu contraseña actual.'),
    newPassword: z
      .string()
      .min(12, 'La nueva contraseña debe tener al menos 12 caracteres.')
      .max(128, 'La contraseña no debe superar los 128 caracteres.'),
    confirmPassword: z.string().min(1, 'Confirma tu nueva contraseña.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Las contraseñas nuevas no coinciden.',
  });

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function AccountPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const { user, refreshProfile } = useAuth();
  const authApi = useMemo(() => createAuthApi(client), [client]);
  const notifApi = useMemo(() => createNotificationsApi(client), [client]);

  const [activeTab, setActiveTab] = useState<AccountTab>('profile');

  // Estado pestaña Datos personales
  const [profile, setProfile] = useState<ProfileResponse | null>(user);
  const [profileLoading, setProfileLoading] = useState(!user);
  const [profileLoadError, setProfileLoadError] = useState<ResolvedUserError | null>(null);
  const initialSplit = splitPhoneE164(user?.phone_number);
  const [displayName, setDisplayName] = useState(user?.display_name ?? '');
  const [phonePrefix, setPhonePrefix] = useState(initialSplit.prefix);
  const [phoneLocal, setPhoneLocal] = useState(initialSplit.localNumber);
  const [profileFieldError, setProfileFieldError] = useState<string | null>(null);
  const [phoneFieldError, setPhoneFieldError] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  const [profileSaveError, setProfileSaveError] = useState<ResolvedUserError | null>(null);

  // Estado pestaña Seguridad
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [passwordFieldErrors, setPasswordFieldErrors] = useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<ResolvedUserError | null>(null);

  // Estado pestaña Preferencias de correo
  const [emailEnabled, setEmailEnabled] = useState<boolean>(false);
  const [prefsLoading, setPrefsLoading] = useState(false);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [prefsError, setPrefsError] = useState<ResolvedUserError | null>(null);
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [prefsSuccess, setPrefsSuccess] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    setProfileLoading(true);
    setProfileLoadError(null);
    try {
      const fresh = await authApi.getProfile();
      setProfile(fresh);
      setDisplayName(fresh.display_name);
      const split = splitPhoneE164(fresh.phone_number);
      setPhonePrefix(split.prefix);
      setPhoneLocal(split.localNumber);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setProfileLoadError(
          resolveUserError(
            {
              status: err.status,
              code: err.code,
              correlationId: err.correlationId,
              isNetworkError: err.isNetworkError,
            },
            'generic',
          ),
        );
      } else {
        setProfileLoadError(resolveUserError({ isNetworkError: true }, 'generic'));
      }
    } finally {
      setProfileLoading(false);
    }
  }, [authApi]);

  const loadPreferences = useCallback(async () => {
    setPrefsLoading(true);
    setPrefsError(null);
    try {
      const prefs = await notifApi.getPreferences();
      setEmailEnabled(prefs.email_enabled);
      setPrefsLoaded(true);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setPrefsError(
          resolveUserError(
            {
              status: err.status,
              code: err.code,
              correlationId: err.correlationId,
              isNetworkError: err.isNetworkError,
            },
            'generic',
          ),
        );
      } else {
        setPrefsError(resolveUserError({ isNetworkError: true }, 'generic'));
      }
    } finally {
      setPrefsLoading(false);
    }
  }, [notifApi]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    if (activeTab === 'notifications' && !prefsLoaded && !prefsLoading) {
      void loadPreferences();
    }
  }, [activeTab, prefsLoaded, prefsLoading, loadPreferences]);

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileFieldError(null);
    setPhoneFieldError(null);
    setProfileSuccess(null);
    setProfileSaveError(null);

    const parsed = profileSchema.safeParse({ displayName });
    const composedPhone = composePhoneE164(phonePrefix, phoneLocal);
    if (!parsed.success || composedPhone.error) {
      if (!parsed.success) {
        setProfileFieldError(parsed.error.issues[0]?.message ?? 'Nombre inválido.');
      }
      if (composedPhone.error) {
        setPhoneFieldError(composedPhone.error);
      }
      return;
    }

    const currentPhone = profile?.phone_number ?? null;
    const phoneChanged = composedPhone.value !== currentPhone;
    const payload: ProfilePatchPayload = {
      display_name: parsed.data.displayName,
      ...(phoneChanged ? { phone_number: composedPhone.value } : {}),
    };

    setProfileSaving(true);
    try {
      const updated = await authApi.updateProfile(payload);
      setProfile(updated);
      setDisplayName(updated.display_name);
      const split = splitPhoneE164(updated.phone_number);
      setPhonePrefix(split.prefix);
      setPhoneLocal(split.localNumber);
      setProfileSuccess(
        phoneChanged
          ? 'Tus datos de perfil se actualizaron correctamente.'
          : 'Tu nombre visible se actualizó correctamente.',
      );
      await refreshProfile().catch(() => {});
    } catch (err) {
      if (err instanceof ApiClientError) {
        setProfileSaveError(
          resolveUserError(
            {
              status: err.status,
              code: err.code,
              correlationId: err.correlationId,
              isNetworkError: err.isNetworkError,
            },
            'profile',
          ),
        );
      } else {
        setProfileSaveError(resolveUserError({ isNetworkError: true }, 'profile'));
      }
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordFieldErrors({});
    setPasswordSuccess(null);
    setPasswordError(null);

    const parsed = passwordSchema.safeParse({ currentPassword, newPassword, confirmPassword });
    if (!parsed.success) {
      const errs: { currentPassword?: string; newPassword?: string; confirmPassword?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof typeof errs | undefined;
        if (key && !errs[key]) errs[key] = issue.message;
      }
      setPasswordFieldErrors(errs);
      return;
    }

    setPasswordSaving(true);
    try {
      await authApi.changePassword({
        current_password: parsed.data.currentPassword,
        new_password: parsed.data.newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccess(
        'Contraseña actualizada correctamente. Las sesiones previas en otros dispositivos fueron revocadas.',
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        setPasswordError(
          resolveUserError(
            {
              status: err.status,
              code: err.code,
              correlationId: err.correlationId,
              retryAfterSeconds: err.retryAfterSeconds,
              isNetworkError: err.isNetworkError,
            },
            'password_change',
          ),
        );
      } else {
        setPasswordError(resolveUserError({ isNetworkError: true }, 'password_change'));
      }
    } finally {
      setPasswordSaving(false);
    }
  }

  async function handleSavePreferences(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPrefsSuccess(null);
    setPrefsError(null);
    setPrefsSaving(true);
    try {
      const updated = await notifApi.updatePreferences({ email_enabled: emailEnabled });
      setEmailEnabled(updated.email_enabled);
      setPrefsSuccess('Preferencias de notificación guardadas correctamente.');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setPrefsError(
          resolveUserError(
            {
              status: err.status,
              code: err.code,
              correlationId: err.correlationId,
              isNetworkError: err.isNetworkError,
            },
            'generic',
          ),
        );
      } else {
        setPrefsError(resolveUserError({ isNetworkError: true }, 'generic'));
      }
    } finally {
      setPrefsSaving(false);
    }
  }

  const shownProfile = profile ?? user;
  const meetsNewLength = newPassword.length >= 12 && newPassword.length <= 128;

  return (
    <section aria-labelledby="account-heading" className="space-y-6">
      {/* Cabecera de perfil centrada inspirada en la referencia */}
      <div className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm overflow-hidden">
        <div className="h-20 bg-gradient-to-r from-agro-primary-soft via-agro-bg to-agro-primary-soft/60 border-b border-agro-border/60" />
        <div className="px-6 pb-6 -mt-10 flex flex-col items-center text-center space-y-2">
          <div className="h-20 w-20 rounded-full bg-gradient-to-br from-agro-primary to-agro-primary-dark text-white text-2xl font-bold flex items-center justify-center ring-4 ring-agro-surface shadow-md">
            {getInitials(shownProfile?.display_name ?? 'AG')}
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <h1 id="account-heading" className="text-2xl font-bold text-agro-ink">
                {shownProfile?.display_name ?? 'Mi cuenta'}
              </h1>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-agro-primary-soft text-agro-primary-dark">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{shownProfile?.role === 'ADMIN' ? 'Administrador' : 'Agricultor'}</span>
              </span>
            </div>
            <p className="text-sm text-agro-muted">{shownProfile?.email}</p>
          </div>
        </div>

        {/* Pestañas accesibles: Datos personales | Seguridad | Notificaciones */}
        <div
          role="tablist"
          aria-label="Secciones de Mi cuenta"
          className="px-4 sm:px-6 border-t border-agro-border flex items-center justify-center sm:justify-start gap-4 sm:gap-6 overflow-x-auto"
        >
          {(
            [
              { id: 'profile', label: 'Datos personales', Icon: UserIcon },
              { id: 'security', label: 'Seguridad', Icon: Lock },
              { id: 'notifications', label: 'Notificaciones', Icon: Bell },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                id={`tab-${id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`panel-${id}`}
                onClick={() => setActiveTab(id)}
                className={`relative py-3.5 min-h-touch inline-flex items-center gap-2 text-sm font-semibold whitespace-nowrap transition-colors ${
                  active ? 'text-agro-primary-dark' : 'text-agro-muted hover:text-agro-ink'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
                {active ? (
                  <span className="absolute bottom-0 inset-x-0 h-[3px] rounded-t-full bg-agro-primary" />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* PANEL 1: Datos personales */}
      {activeTab === 'profile' ? (
        <div id="panel-profile" role="tabpanel" aria-labelledby="tab-profile" className="space-y-4">
          {profileLoading && !shownProfile ? (
            <LoadingState label="Cargando datos de tu cuenta..." />
          ) : profileLoadError && !shownProfile ? (
            <ErrorState error={profileLoadError} onRetry={() => void loadProfile()} />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Resumen de cuenta estilo ficha estructurada */}
              <article className="lg:col-span-5 rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-6 space-y-4">
                <h2 className="text-base font-bold text-agro-ink">Detalles de la cuenta</h2>
                <dl className="divide-y divide-agro-border/70 text-sm">
                  <div className="py-3 flex justify-between gap-3">
                    <dt className="text-agro-muted">Correo</dt>
                    <dd className="font-medium text-agro-ink text-right break-all">
                      {shownProfile?.email}
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-3">
                    <dt className="text-agro-muted">Teléfono</dt>
                    <dd className="font-medium text-agro-ink text-right space-y-1">
                      <span className="block font-mono text-xs sm:text-sm">
                        {shownProfile?.phone_number ?? 'No registrado'}
                      </span>
                      {shownProfile?.phone_number ? (
                        <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold bg-agro-bg border border-agro-border text-agro-muted">
                          {shownProfile.phone_verified
                            ? 'Verificado'
                            : 'Sin verificar · WhatsApp próximamente'}
                        </span>
                      ) : null}
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-3">
                    <dt className="text-agro-muted">Rol</dt>
                    <dd className="font-semibold text-agro-primary-dark">
                      {shownProfile?.role === 'ADMIN' ? 'Administrador' : 'Usuario agricultor'}
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-3">
                    <dt className="text-agro-muted">Cuenta creada</dt>
                    <dd className="font-medium text-agro-ink text-right">
                      {shownProfile?.created_at ? formatDateTimeEs(shownProfile.created_at) : '—'}
                    </dd>
                  </div>
                </dl>
              </article>

              {/* Formulario de edición de nombre visible */}
              <article className="lg:col-span-7 rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-6 space-y-5">
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-agro-ink">Editar datos personales</h2>
                  <p className="text-sm text-agro-muted">
                    Actualiza tu nombre visible y tu número telefónico opcional.
                  </p>
                </div>

                {profileSuccess ? <AlertBanner variant="success" message={profileSuccess} /> : null}
                {profileSaveError ? (
                  <AlertBanner
                    variant="error"
                    title={profileSaveError.title}
                    message={profileSaveError.message}
                    correlationId={profileSaveError.correlationId}
                  />
                ) : null}

                <form onSubmit={handleSaveProfile} noValidate className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="account-display-name"
                      className="block text-sm font-semibold text-agro-ink"
                    >
                      Nombre visible
                    </label>
                    <input
                      id="account-display-name"
                      type="text"
                      maxLength={100}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      aria-invalid={Boolean(profileFieldError)}
                      aria-describedby={profileFieldError ? 'account-name-error' : undefined}
                      className="agro-input"
                      required
                    />
                    {profileFieldError ? (
                      <p id="account-name-error" role="alert" className="text-sm text-agro-error">
                        {profileFieldError}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="account-phone"
                      className="block text-sm font-semibold text-agro-ink"
                    >
                      Teléfono móvil <span className="font-normal text-agro-muted">(opcional)</span>
                    </label>
                    <div className="flex gap-2">
                      <label htmlFor="account-phone-prefix" className="sr-only">
                        Prefijo de país
                      </label>
                      <select
                        id="account-phone-prefix"
                        value={phonePrefix}
                        onChange={(e) => setPhonePrefix(e.target.value)}
                        className="w-32 shrink-0 min-h-touch px-3 py-2.5 rounded-xl border border-agro-border bg-agro-bg/60 text-sm text-agro-ink focus:bg-agro-surface focus:border-agro-primary"
                      >
                        {COMMON_PHONE_PREFIXES.map((item) => (
                          <option key={item.code} value={item.code}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                      <input
                        id="account-phone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel-national"
                        maxLength={20}
                        value={phoneLocal}
                        onChange={(e) => setPhoneLocal(e.target.value)}
                        aria-invalid={Boolean(phoneFieldError)}
                        aria-describedby="account-phone-help account-phone-error"
                        placeholder="987 654 321 (dejar vacío para quitar)"
                        className="agro-input flex-1 min-w-0"
                      />
                    </div>
                    <p id="account-phone-help" className="text-xs text-agro-muted">
                      Sin verificar · avisos por WhatsApp próximamente. Deja el campo vacío y guarda
                      si deseas quitar tu número.
                    </p>
                    {phoneFieldError ? (
                      <p id="account-phone-error" role="alert" className="text-sm text-agro-error">
                        {phoneFieldError}
                      </p>
                    ) : null}
                  </div>

                  <button
                    type="submit"
                    disabled={profileSaving}
                    className="agro-btn-primary rounded-full"
                  >
                    {profileSaving ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Guardando...</span>
                      </>
                    ) : (
                      <>
                        <Save className="h-4 w-4" aria-hidden="true" />
                        <span>Guardar cambios</span>
                      </>
                    )}
                  </button>
                </form>
              </article>
            </div>
          )}
        </div>
      ) : null}

      {/* PANEL 2: Seguridad (cambio de contraseña) */}
      {activeTab === 'security' ? (
        <div id="panel-security" role="tabpanel" aria-labelledby="tab-security">
          <article className="max-w-xl rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-agro-ink">Cambiar contraseña</h2>
              <p className="text-sm text-agro-muted">
                Al actualizar tu contraseña se cerrarán automáticamente las sesiones previas en
                otros dispositivos.
              </p>
            </div>

            {passwordSuccess ? <AlertBanner variant="success" message={passwordSuccess} /> : null}
            {passwordError ? (
              <AlertBanner
                variant="error"
                title={passwordError.title}
                message={passwordError.message}
                correlationId={passwordError.correlationId}
              />
            ) : null}

            <form onSubmit={handleChangePassword} noValidate className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="security-current-password"
                  className="block text-sm font-semibold text-agro-ink"
                >
                  Contraseña actual
                </label>
                <div className="relative">
                  <input
                    id="security-current-password"
                    type={showCurrent ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    aria-invalid={Boolean(passwordFieldErrors.currentPassword)}
                    className="agro-input pr-12"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent((prev) => !prev)}
                    aria-label={showCurrent ? 'Ocultar contraseña actual' : 'Mostrar contraseña actual'}
                    className="absolute inset-y-0 right-0 px-3 inline-flex items-center justify-center text-agro-muted hover:text-agro-ink min-w-touch"
                  >
                    {showCurrent ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
                {passwordFieldErrors.currentPassword ? (
                  <p role="alert" className="text-sm text-agro-error">
                    {passwordFieldErrors.currentPassword}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="security-new-password"
                  className="block text-sm font-semibold text-agro-ink"
                >
                  Nueva contraseña
                </label>
                <div className="relative">
                  <input
                    id="security-new-password"
                    type={showNew ? 'text' : 'password'}
                    autoComplete="new-password"
                    maxLength={128}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    aria-invalid={Boolean(passwordFieldErrors.newPassword)}
                    className="agro-input pr-12"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((prev) => !prev)}
                    aria-label={showNew ? 'Ocultar nueva contraseña' : 'Mostrar nueva contraseña'}
                    className="absolute inset-y-0 right-0 px-3 inline-flex items-center justify-center text-agro-muted hover:text-agro-ink min-w-touch"
                  >
                    {showNew ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
                <p
                  className={`text-xs flex items-center gap-1.5 ${
                    meetsNewLength ? 'text-agro-primary-dark font-medium' : 'text-agro-muted'
                  }`}
                >
                  <CheckCircle2
                    className={`h-3.5 w-3.5 ${
                      meetsNewLength ? 'text-agro-primary' : 'text-agro-border'
                    }`}
                    aria-hidden="true"
                  />
                  <span>Debe tener entre 12 y 128 caracteres.</span>
                </p>
                {passwordFieldErrors.newPassword ? (
                  <p role="alert" className="text-sm text-agro-error">
                    {passwordFieldErrors.newPassword}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="security-confirm-password"
                  className="block text-sm font-semibold text-agro-ink"
                >
                  Confirmar nueva contraseña
                </label>
                <input
                  id="security-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  maxLength={128}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  aria-invalid={Boolean(passwordFieldErrors.confirmPassword)}
                  className="agro-input"
                  required
                />
                {passwordFieldErrors.confirmPassword ? (
                  <p role="alert" className="text-sm text-agro-error">
                    {passwordFieldErrors.confirmPassword}
                  </p>
                ) : null}
              </div>

              <button
                type="submit"
                disabled={passwordSaving}
                className="agro-btn-primary rounded-full"
              >
                {passwordSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Actualizando...</span>
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    <span>Actualizar contraseña</span>
                  </>
                )}
              </button>
            </form>
          </article>
        </div>
      ) : null}

      {/* PANEL 3: Preferencias de notificaciones */}
      {activeTab === 'notifications' ? (
        <div id="panel-notifications" role="tabpanel" aria-labelledby="tab-notifications">
          {prefsLoading ? (
            <LoadingState label="Cargando preferencias de correo..." />
          ) : prefsError && !prefsLoaded ? (
            <ErrorState error={prefsError} onRetry={() => void loadPreferences()} />
          ) : (
            <article className="max-w-xl rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-agro-ink">Preferencias de notificación</h2>
                  <p className="text-sm text-agro-muted">
                    Los avisos dentro de la plataforma siempre permanecen activos. Aquí eliges si
                    también deseas recibir correo cuando finalice un diagnóstico.
                  </p>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-semibold shrink-0 ${
                    emailEnabled
                      ? 'bg-agro-primary-soft text-agro-primary-dark'
                      : 'bg-agro-bg text-agro-muted border border-agro-border'
                  }`}
                >
                  {emailEnabled ? 'Activado' : 'Desactivado'}
                </span>
              </div>

              {prefsSuccess ? <AlertBanner variant="success" message={prefsSuccess} /> : null}
              {prefsError ? (
                <AlertBanner
                  variant="error"
                  title={prefsError.title}
                  message={prefsError.message}
                  correlationId={prefsError.correlationId}
                />
              ) : null}

              <form onSubmit={handleSavePreferences} className="space-y-4">
                <label className="flex items-start gap-3.5 p-4 rounded-xl border border-agro-border bg-agro-bg/50 cursor-pointer">
                  <input
                    id="pref-email-enabled"
                    type="checkbox"
                    checked={emailEnabled}
                    onChange={(e) => setEmailEnabled(e.target.checked)}
                    className="mt-1 h-5 w-5 rounded border-agro-border text-agro-primary focus:ring-agro-primary shrink-0"
                  />
                  <span className="space-y-0.5">
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-agro-ink">
                      <Mail className="h-4 w-4 text-agro-primary" aria-hidden="true" />
                      <span>Recibir avisos por correo electrónico</span>
                    </span>
                    <span className="block text-xs text-agro-muted">
                      Te avisaremos por correo cuando un diagnóstico pase a Completado, No
                      concluyente o Fallido.
                    </span>
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={prefsSaving}
                  className="agro-btn-primary rounded-full"
                >
                  {prefsSaving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Guardando...</span>
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" aria-hidden="true" />
                      <span>Guardar preferencias</span>
                    </>
                  )}
                </button>
              </form>
            </article>
          )}
        </div>
      ) : null}
    </section>
  );
}
