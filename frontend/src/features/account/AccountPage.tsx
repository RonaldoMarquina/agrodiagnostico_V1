import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Phone,
  Save,
  ShieldCheck,
  Sprout,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { z } from 'zod';
import heroPotatoField from '../../assets/hero-potato-field.webp';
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
import { AccessibleModal } from '../../shared/ui/AccessibleModal';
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
  const { user, refreshProfile, clearLocalSession } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const authApi = useMemo(() => createAuthApi(client), [client]);
  const notifApi = useMemo(() => createNotificationsApi(client), [client]);

  const initialTabParam = searchParams.get('tab');
  const initialTab: AccountTab =
    initialTabParam === 'security' || initialTabParam === 'notifications'
      ? initialTabParam
      : 'profile';

  const [activeTab, setActiveTab] = useState<AccountTab>(initialTab);

  useEffect(() => {
    const param = searchParams.get('tab');
    if (param === 'security' || param === 'notifications') {
      setActiveTab(param);
    } else if (param === 'profile') {
      setActiveTab('profile');
    }
  }, [searchParams]);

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
  const [showConfirm, setShowConfirm] = useState(false);
  const [passwordFieldErrors, setPasswordFieldErrors] = useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState<ResolvedUserError | null>(null);

  // Cerrar sesión en todos los dispositivos (#3)
  const [logoutAllOpen, setLogoutAllOpen] = useState(false);
  const [logoutAllBusy, setLogoutAllBusy] = useState(false);
  const [logoutAllError, setLogoutAllError] = useState<ResolvedUserError | null>(null);

  // Eliminación voluntaria de cuenta (#4)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<ResolvedUserError | null>(null);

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
      await clearLocalSession();
      navigate('/login', {
        replace: true,
        state: {
          notice:
            'Contraseña actualizada correctamente. Por seguridad, inicia sesión nuevamente con tu nueva contraseña.',
        },
      });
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

  async function handleLogoutAll() {
    setLogoutAllBusy(true);
    setLogoutAllError(null);
    try {
      await authApi.logoutAll();
      setLogoutAllOpen(false);
      await clearLocalSession();
      navigate('/login', {
        replace: true,
        state: {
          notice: 'Se cerró tu sesión en todos los dispositivos.',
        },
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setLogoutAllError(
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
        setLogoutAllError(resolveUserError({ isNetworkError: true }, 'generic'));
      }
    } finally {
      setLogoutAllBusy(false);
    }
  }

  async function handleDeleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const requiresPassword = (profile ?? user)?.has_password !== false;
    if ((requiresPassword && !deletePassword) || deleteConfirmation !== 'ELIMINAR' || deleteBusy) {
      return;
    }
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await authApi.deleteAccount(
        requiresPassword
          ? { current_password: deletePassword, confirmation: 'ELIMINAR' }
          : { confirmation: 'ELIMINAR' },
      );
      setDeleteModalOpen(false);
      setDeletePassword('');
      setDeleteConfirmation('');
      await clearLocalSession();
      navigate('/login', {
        replace: true,
        state: {
          notice:
            'Tu cuenta fue eliminada. Tus diagnósticos, fotografías y notificaciones se están eliminando de forma segura.',
        },
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setDeleteError(
          resolveUserError(
            {
              status: err.status,
              code: err.code,
              correlationId: err.correlationId,
              isNetworkError: err.isNetworkError,
            },
            'account_delete',
          ),
        );
      } else {
        setDeleteError(resolveUserError({ isNetworkError: true }, 'account_delete'));
      }
    } finally {
      setDeleteBusy(false);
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
  const hasLocalPassword = shownProfile?.has_password !== false;
  const authProviderLabel =
    shownProfile?.auth_provider === 'GOOGLE'
      ? 'Google'
      : shownProfile?.auth_provider === 'BOTH'
        ? 'Google y contraseña local'
        : 'Correo y contraseña';
  const meetsNewLength = newPassword.length >= 12 && newPassword.length <= 128;

  return (
    <section aria-labelledby="account-heading" className="space-y-6">
      {/* Cabecera de perfil con portada fotográfica de campo */}
      <div className="rounded-[24px] bg-agro-surface border border-agro-border/90 shadow-sm overflow-hidden">
        <div className="relative h-24 sm:h-28 bg-[#13261A] overflow-hidden">
          <img
            src={heroPotatoField}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-55 scale-[1.02]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0F2216]/88 via-[#132B1C]/70 to-[#163320]/48"
          />
          <div className="relative z-10 h-full px-6 py-3.5 flex items-start justify-end">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/30 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-[#D6F5DF]">
              <Sprout className="h-3.5 w-3.5 text-[#9CE3AE]" aria-hidden="true" />
              <span>Mi perfil en AgroDiagnóstico</span>
            </span>
          </div>
        </div>

        <div className="px-6 pt-3.5 pb-5 relative z-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex flex-col sm:flex-row items-center sm:items-end gap-4 text-center sm:text-left">
            <div className="-mt-12 h-20 w-20 rounded-2xl bg-gradient-to-br from-[#16291D] via-[#245A2D] to-[#2E7D32] text-white text-2xl font-bold flex items-center justify-center ring-4 ring-agro-surface shadow-md shrink-0">
              {getInitials(shownProfile?.display_name ?? 'AG')}
            </div>
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <h1 id="account-heading" className="text-xl sm:text-2xl font-bold tracking-tight text-agro-ink">
                  {shownProfile?.display_name ?? 'Mi cuenta'}
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-agro-primary-soft text-agro-primary-dark border border-agro-primary/20">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{shownProfile?.role === 'ADMIN' ? 'Administrador' : 'Agricultor'}</span>
                </span>
              </div>
              <p className="text-sm text-agro-muted">{shownProfile?.email}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-agro-bg border border-agro-border text-xs font-medium text-agro-ink">
              <Lock className="h-3.5 w-3.5 text-agro-primary" aria-hidden="true" />
              <span>{authProviderLabel}</span>
            </span>
          </div>
        </div>

        {/* Pestañas accesibles: Datos personales | Seguridad | Notificaciones */}
        <div
          role="tablist"
          aria-label="Secciones de Mi cuenta"
          className="px-4 sm:px-6 border-t border-agro-border/80 bg-agro-bg/35 flex items-center justify-center sm:justify-start gap-4 sm:gap-6 overflow-x-auto"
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
              <article className="lg:col-span-5 rounded-[24px] bg-agro-surface border border-agro-border/90 shadow-sm p-6 space-y-4">
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-agro-ink">Detalles de la cuenta</h2>
                  <p className="text-xs text-agro-muted">
                    Información verificada de tu perfil y método de acceso.
                  </p>
                </div>
                <dl className="divide-y divide-agro-border/70 text-sm">
                  <div className="py-3 flex items-center justify-between gap-3">
                    <dt className="inline-flex items-center gap-2.5 text-agro-muted shrink-0">
                      <span className="h-8 w-8 rounded-lg bg-agro-primary-soft/70 text-agro-primary flex items-center justify-center shrink-0">
                        <Mail className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span>Correo</span>
                    </dt>
                    <dd className="font-medium text-agro-ink text-right break-all">
                      {shownProfile?.email}
                    </dd>
                  </div>
                  <div className="py-3 flex items-start justify-between gap-3">
                    <dt className="inline-flex items-center gap-2.5 text-agro-muted shrink-0 pt-0.5">
                      <span className="h-8 w-8 rounded-lg bg-agro-primary-soft/70 text-agro-primary flex items-center justify-center shrink-0">
                        <Phone className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span>Teléfono</span>
                    </dt>
                    <dd className="font-medium text-agro-ink text-right space-y-1">
                      {shownProfile?.phone_number ? (
                        <>
                          <span className="block font-mono text-xs sm:text-sm">
                            {shownProfile.phone_number}
                          </span>
                          <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold bg-agro-bg border border-agro-border text-agro-muted">
                            {shownProfile.phone_verified
                              ? 'Verificado'
                              : 'Sin verificar · WhatsApp próximamente'}
                          </span>
                        </>
                      ) : (
                        <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-agro-bg border border-agro-border text-agro-muted">
                          No registrado
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className="py-3 flex items-center justify-between gap-3">
                    <dt className="inline-flex items-center gap-2.5 text-agro-muted shrink-0">
                      <span className="h-8 w-8 rounded-lg bg-agro-primary-soft/70 text-agro-primary flex items-center justify-center shrink-0">
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span>Rol</span>
                    </dt>
                    <dd className="font-semibold text-agro-primary-dark">
                      {shownProfile?.role === 'ADMIN' ? 'Administrador' : 'Usuario agricultor'}
                    </dd>
                  </div>
                  <div className="py-3 flex items-center justify-between gap-3">
                    <dt className="inline-flex items-center gap-2.5 text-agro-muted shrink-0">
                      <span className="h-8 w-8 rounded-lg bg-agro-primary-soft/70 text-agro-primary flex items-center justify-center shrink-0">
                        <Lock className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span>Método de acceso</span>
                    </dt>
                    <dd className="font-medium text-agro-ink text-right">{authProviderLabel}</dd>
                  </div>
                  <div className="py-3 flex items-center justify-between gap-3">
                    <dt className="inline-flex items-center gap-2.5 text-agro-muted shrink-0">
                      <span className="h-8 w-8 rounded-lg bg-agro-primary-soft/70 text-agro-primary flex items-center justify-center shrink-0">
                        <Calendar className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span>Cuenta creada</span>
                    </dt>
                    <dd className="font-medium text-agro-ink text-right tabular-nums">
                      {shownProfile?.created_at ? formatDateTimeEs(shownProfile.created_at) : '—'}
                    </dd>
                  </div>
                </dl>
              </article>

              {/* Formulario de edición de nombre visible */}
              <article className="lg:col-span-7 rounded-[24px] bg-agro-surface border border-agro-border/90 shadow-sm p-6 space-y-5">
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
                        placeholder={
                          shownProfile?.phone_number
                            ? '987 654 321 (dejar vacío para quitar)'
                            : '987 654 321'
                        }
                        className="agro-input flex-1 min-w-0"
                      />
                    </div>
                    <p id="account-phone-help" className="text-xs text-agro-muted">
                      {shownProfile?.phone_number
                        ? 'Sin verificar · avisos por WhatsApp próximamente. Deja el campo vacío y guarda si deseas quitar tu número.'
                        : 'Opcional · sin verificar por ahora; los avisos por WhatsApp se habilitarán próximamente.'}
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

      {/* PANEL 2: Seguridad — grid equilibrado de 2 columnas (7 + 5) */}
      {activeTab === 'security' ? (
        <div
          id="panel-security"
          role="tabpanel"
          aria-labelledby="tab-security"
          className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
        >
          <article className="lg:col-span-7 rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-6 space-y-5">
            {hasLocalPassword ? (
              <>
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-agro-ink">Cambiar contraseña</h2>
                  <p className="text-sm text-agro-muted">
                    Al actualizar tu contraseña se cerrarán todas las sesiones activas, incluida la de
                    este dispositivo, y te pediremos iniciar sesión nuevamente.
                  </p>
                </div>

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
                <div className="relative">
                  <input
                    id="security-confirm-password"
                    type={showConfirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    maxLength={128}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    aria-invalid={Boolean(passwordFieldErrors.confirmPassword)}
                    className="agro-input pr-12"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((prev) => !prev)}
                    aria-label={
                      showConfirm
                        ? 'Ocultar confirmación de contraseña'
                        : 'Mostrar confirmación de contraseña'
                    }
                    className="absolute inset-y-0 right-0 px-3 inline-flex items-center justify-center text-agro-muted hover:text-agro-ink min-w-touch"
                  >
                    {showConfirm ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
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
              </>
            ) : (
              <div className="space-y-4">
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-agro-ink">Acceso con Google</h2>
                  <p className="text-sm text-agro-muted">
                    Tu cuenta inicia sesión mediante Google y aún no tiene una contraseña local
                    configurada.
                  </p>
                </div>
                <div className="rounded-xl border border-agro-primary/20 bg-agro-primary-soft/40 p-4 text-sm text-agro-ink space-y-2">
                  <p>
                    Si deseas acceder también con correo y contraseña sin perder tu vínculo con
                    Google, puedes crear una contraseña local usando el flujo de recuperación de
                    cuenta.
                  </p>
                  <Link
                    to="/recuperar-contrasena"
                    className="inline-flex items-center gap-2 font-semibold text-agro-primary-dark underline underline-offset-2 hover:text-agro-primary"
                  >
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    <span>Crear contraseña local opcional</span>
                  </Link>
                </div>
              </div>
            )}
          </article>

          <div className="lg:col-span-5 space-y-5">
            {/* Sesiones activas (#3) */}
            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-6 space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-agro-ink">Sesiones activas</h2>
                <p className="text-sm text-agro-muted">
                  Si iniciaste sesión en un teléfono prestado o sospechas de un acceso no autorizado,
                  revoca de inmediato todas tus sesiones activas en todos los dispositivos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLogoutAllError(null);
                  setLogoutAllOpen(true);
                }}
                className="agro-btn-secondary rounded-full w-full sm:w-auto"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Cerrar sesión en todos los dispositivos</span>
              </button>
            </article>

            {/* Zona de peligro: Eliminación permanente de cuenta (#4) */}
            <article className="rounded-2xl bg-agro-surface border border-agro-error/35 shadow-sm p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="h-10 w-10 rounded-xl bg-agro-error-bg text-agro-error flex items-center justify-center shrink-0">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-agro-error">Zona de peligro</h2>
                  <p className="text-sm text-agro-muted">
                    Eliminar tu cuenta es permanente e irreversible. Se anonimizarán tus datos
                    personales y se borrarán tus diagnósticos, fotografías privadas y notificaciones.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDeletePassword('');
                  setDeleteConfirmation('');
                  setDeleteError(null);
                  setDeleteModalOpen(true);
                }}
                className="agro-btn-secondary rounded-full text-agro-error border-agro-error/40 hover:bg-agro-error-bg/50 w-full sm:w-auto"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Eliminar mi cuenta</span>
              </button>
            </article>
          </div>
        </div>
      ) : null}

      {/* PANEL 3: Preferencias de notificaciones — grid equilibrado (7 + 5) */}
      {activeTab === 'notifications' ? (
        <div id="panel-notifications" role="tabpanel" aria-labelledby="tab-notifications">
          {prefsLoading ? (
            <LoadingState label="Cargando preferencias de correo..." />
          ) : prefsError && !prefsLoaded ? (
            <ErrorState error={prefsError} onRetry={() => void loadPreferences()} />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <article className="lg:col-span-7 rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-6 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-agro-ink">
                      Preferencias de notificación
                    </h2>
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
                  <label className="flex items-center justify-between gap-4 p-4 rounded-xl border border-agro-border bg-agro-bg/50 hover:bg-agro-primary-soft/20 cursor-pointer transition-colors">
                    <span className="flex items-start gap-3 min-w-0">
                      <span className="h-9 w-9 rounded-xl bg-agro-primary-soft text-agro-primary-dark flex items-center justify-center shrink-0 mt-0.5">
                        <Mail className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="space-y-0.5">
                        <span className="block text-sm font-semibold text-agro-ink">
                          Recibir avisos por correo electrónico
                        </span>
                        <span className="block text-xs text-agro-muted">
                          Te avisaremos por correo cuando un diagnóstico pase a Completado, No
                          concluyente o Fallido.
                        </span>
                      </span>
                    </span>

                    <span className="relative inline-flex items-center shrink-0">
                      <input
                        id="pref-email-enabled"
                        type="checkbox"
                        checked={emailEnabled}
                        onChange={(e) => setEmailEnabled(e.target.checked)}
                        className="peer sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className="w-11 h-6 rounded-full bg-agro-border peer-checked:bg-agro-primary peer-focus-visible:ring-2 peer-focus-visible:ring-agro-primary peer-focus-visible:ring-offset-2 transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:after:translate-x-5"
                      />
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

              <article className="lg:col-span-5 rounded-2xl bg-gradient-to-br from-[#16291D] via-[#1A3323] to-[#122217] text-white border border-[#2D553B] shadow-md p-6 space-y-4">
                <div className="flex items-center gap-2.5">
                  <span className="h-9 w-9 rounded-xl bg-white/10 text-[#9CE3AE] flex items-center justify-center shrink-0">
                    <Bell className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h2 className="text-base font-bold text-white">¿Qué avisos enviamos?</h2>
                </div>
                <ul className="space-y-2.5 text-xs sm:text-sm text-white/85">
                  <li className="flex items-start gap-2">
                    <CheckCircle2
                      className="h-4 w-4 text-[#9CE3AE] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="text-white">Completado:</strong> cuando ya tienes
                      orientación revisada disponible.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2
                      className="h-4 w-4 text-[#F6C86E] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="text-white">No concluyente:</strong> con motivo y consejos
                      para repetir la foto.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2
                      className="h-4 w-4 text-[#9CE3AE] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="text-white">Privacidad garantizada:</strong> nunca enviamos
                      tus fotografías ni datos sensibles por correo.
                    </span>
                  </li>
                </ul>
              </article>
            </div>
          )}
        </div>
      ) : null}

      {/* Modal de confirmación: cerrar sesión en todos los dispositivos */}
      <AccessibleModal
        open={logoutAllOpen}
        title="¿Cerrar sesión en todos los dispositivos?"
        onClose={() => {
          if (!logoutAllBusy) setLogoutAllOpen(false);
        }}
      >
        <div className="space-y-4 text-sm text-agro-ink">
          <p>
            Se revocarán todas las sesiones activas asociadas a tu cuenta, incluida la de este
            navegador. Tendrás que volver a iniciar sesión con tu correo y contraseña.
          </p>
          {logoutAllError ? (
            <AlertBanner
              variant="error"
              title={logoutAllError.title}
              message={logoutAllError.message}
              correlationId={logoutAllError.correlationId}
            />
          ) : null}
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => void handleLogoutAll()}
              disabled={logoutAllBusy}
              className="agro-btn-primary rounded-full flex-1"
            >
              {logoutAllBusy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Cerrando sesiones...</span>
                </>
              ) : (
                <span>Sí, cerrar todas las sesiones</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setLogoutAllOpen(false)}
              disabled={logoutAllBusy}
              className="agro-btn-secondary rounded-full"
            >
              Cancelar
            </button>
          </div>
        </div>
      </AccessibleModal>

      {/* Modal de confirmación: eliminar cuenta permanentemente */}
      <AccessibleModal
        open={deleteModalOpen}
        title="Eliminar cuenta permanentemente"
        onClose={() => {
          if (!deleteBusy) setDeleteModalOpen(false);
        }}
      >
        <form onSubmit={handleDeleteAccount} noValidate className="space-y-4 text-sm text-agro-ink">
          <p>
            Esta acción no se puede deshacer. Se revocarán tus sesiones, se anonimizarán tu correo,
            nombre y teléfono, y se eliminarán tus diagnósticos, fotografías privadas y avisos.
          </p>

          {deleteError ? (
            <AlertBanner
              variant="error"
              title={deleteError.title}
              message={
                deleteError.actionHint
                  ? `${deleteError.message} ${deleteError.actionHint}`
                  : deleteError.message
              }
              correlationId={deleteError.correlationId}
            />
          ) : null}

          {hasLocalPassword ? (
            <div className="space-y-1.5">
              <label htmlFor="delete-account-password" className="block text-sm font-semibold">
                Contraseña actual
              </label>
              <input
                id="delete-account-password"
                type="password"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                className="agro-input"
                required
              />
            </div>
          ) : (
            <p className="rounded-xl bg-agro-bg border border-agro-border px-3.5 py-2.5 text-xs text-agro-muted">
              Tu cuenta inicia sesión con Google (sin contraseña local). Escribe{' '}
              <span className="font-mono font-semibold text-agro-error">ELIMINAR</span> para
              confirmar el borrado permanente.
            </p>
          )}

          <div className="space-y-1.5">
            <label htmlFor="delete-account-confirmation" className="block text-sm font-semibold">
              Escribe <span className="font-mono text-agro-error">ELIMINAR</span> para confirmar
            </label>
            <input
              id="delete-account-confirmation"
              type="text"
              autoComplete="off"
              value={deleteConfirmation}
              onChange={(e) => setDeleteConfirmation(e.target.value)}
              placeholder="ELIMINAR"
              className="agro-input"
              required
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="submit"
              disabled={
                deleteBusy ||
                (hasLocalPassword && !deletePassword) ||
                deleteConfirmation !== 'ELIMINAR'
              }
              className="min-h-[44px] px-5 py-2.5 rounded-full bg-agro-error hover:bg-red-700 text-white font-semibold inline-flex items-center justify-center gap-2 transition-colors flex-1 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {deleteBusy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Eliminando cuenta...</span>
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>Confirmar eliminación</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setDeleteModalOpen(false)}
              disabled={deleteBusy}
              className="agro-btn-secondary rounded-full"
            >
              Cancelar
            </button>
          </div>
        </form>
      </AccessibleModal>
    </section>
  );
}
