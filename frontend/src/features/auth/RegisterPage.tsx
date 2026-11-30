import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { z } from 'zod';
import { useOptionalAuth } from '../../app/providers/AuthProvider';
import { createAuthApi } from '../../shared/api/endpoints/auth';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import {
  COMMON_PHONE_PREFIXES,
  composePhoneE164,
  DEFAULT_PHONE_PREFIX,
} from '../../shared/lib/phone';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { AuthSplitShell, type AuthHighlightItem } from './AuthSplitShell';
import { GoogleSignInButton } from './GoogleSignInButton';

const registerSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(2, 'Ingresa tu nombre o el nombre de tu parcela (mínimo 2 caracteres).')
      .max(100, 'El nombre no debe superar los 100 caracteres.'),
    email: z
      .string()
      .trim()
      .min(1, 'Ingresa tu correo electrónico.')
      .max(254, 'El correo es demasiado largo.')
      .email('Ingresa un correo electrónico válido.'),
    password: z
      .string()
      .min(12, 'La contraseña debe tener al menos 12 caracteres.')
      .max(128, 'La contraseña no debe superar los 128 caracteres.'),
    confirmPassword: z.string().min(1, 'Confirma tu contraseña.'),
    acceptedTerms: z.boolean().refine((value) => value === true, {
      message: 'Debes aceptar el aviso de privacidad y alcance orientativo para continuar.',
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Las contraseñas no coinciden.',
  });

type RegisterFieldErrors = Partial<
  Record<
    'displayName' | 'email' | 'phoneNumber' | 'password' | 'confirmPassword' | 'acceptedTerms',
    string
  >
>;

const BENEFITS: AuthHighlightItem[] = [
  {
    title: 'Enfoque actual en papa',
    description: 'Sube fotografías claras desde tu teléfono con validación antes del envío.',
    Icon: Camera,
  },
  {
    title: 'Resultados transparentes',
    description: 'Seguimiento en línea por estado y aviso claro ante casos no concluyentes.',
    Icon: ShieldCheck,
  },
  {
    title: 'Privacidad y control',
    description: 'Tus imágenes son privadas y decides qué registros conservar en tu historial.',
    Icon: Lock,
  },
];

export function RegisterPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const auth = useOptionalAuth();
  const api = useMemo(() => createAuthApi(client), [client]);
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [phonePrefix, setPhonePrefix] = useState(DEFAULT_PHONE_PREFIX);
  const [phoneLocal, setPhoneLocal] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<RegisterFieldErrors>({});
  const [submitError, setSubmitError] = useState<ResolvedUserError | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  async function handleGoogleCredential(credential: string) {
    if (!auth) {
      return;
    }
    setSubmitError(null);
    setGoogleSubmitting(true);
    try {
      const profile = await auth.loginWithGoogle(credential);
      navigate(profile.role === 'ADMIN' ? '/admin' : '/inicio', { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSubmitError(
          resolveUserError(
            {
              status: err.status,
              code: err.code,
              correlationId: err.correlationId,
              retryAfterSeconds: err.retryAfterSeconds,
              isNetworkError: err.isNetworkError,
            },
            'register',
          ),
        );
      } else {
        setSubmitError(resolveUserError({ isNetworkError: true }, 'register'));
      }
    } finally {
      setGoogleSubmitting(false);
    }
  }

  const meetsMinLength = password.length >= 12 && password.length <= 128;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    const parsed = registerSchema.safeParse({
      displayName,
      email,
      password,
      confirmPassword,
      acceptedTerms,
    });
    const composedPhone = composePhoneE164(phonePrefix, phoneLocal);

    if (!parsed.success || composedPhone.error) {
      const nextErrors: RegisterFieldErrors = {};
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const key = issue.path[0] as keyof RegisterFieldErrors | undefined;
          if (key && !nextErrors[key]) {
            nextErrors[key] = issue.message;
          }
        }
      }
      if (composedPhone.error) {
        nextErrors.phoneNumber = composedPhone.error;
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const registerPayload = {
        display_name: parsed.data.displayName,
        email: parsed.data.email,
        password: parsed.data.password,
        ...(composedPhone.value ? { phone_number: composedPhone.value } : {}),
      };
      await api.register(registerPayload);

      navigate('/login', {
        replace: true,
        state: {
          registeredNotice:
            'Tu cuenta fue creada correctamente. Revisa tu correo electrónico y abre el enlace de verificación antes de iniciar sesión.',
          registeredEmail: parsed.data.email,
          needsEmailVerification: true,
        },
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSubmitError(
          resolveUserError(
            {
              status: err.status,
              code: err.code,
              correlationId: err.correlationId,
              retryAfterSeconds: err.retryAfterSeconds,
              isNetworkError: err.isNetworkError,
            },
            'register',
          ),
        );
      } else {
        setSubmitError(resolveUserError({ isNetworkError: true }, 'register'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  const isDuplicateAccount =
    submitError?.status === 409 || submitError?.code === 'ACCOUNT_UNAVAILABLE';
  const passwordProgressPct = Math.min(100, Math.round((password.length / 12) * 100));
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  return (
    <AuthSplitShell
      headingId="register-heading"
      badgeLabel="Registro gratuito"
      heroTitle="Apoyo fitosanitario para tu cultivo hoy."
      heroDescription="Crea tu cuenta para enviar fotografías de hojas de papa, consultar el estado en tiempo real y revisar orientación de un catálogo verificado."
      highlights={BENEFITS}
      formTitle="Crea tu cuenta"
      formSubtitle="Solo te pedimos tu nombre, correo y una contraseña segura."
    >
      {submitError ? (
        <div className="space-y-2">
          <AlertBanner
            variant="error"
            title={submitError.title}
            message={submitError.message}
            correlationId={submitError.correlationId}
          />
          {isDuplicateAccount ? (
            <div className="text-center">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-agro-primary hover:text-agro-primary-dark min-h-touch px-3"
              >
                <span>Ir a iniciar sesión</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          ) : null}
        </div>
      ) : null}

      {auth ? (
        <GoogleSignInButton
          client={client}
          mode="signup"
          busy={googleSubmitting || submitting}
          onCredential={handleGoogleCredential}
        />
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="register-name" className="block text-sm font-semibold text-agro-ink">
            Nombre visible
          </label>
          <input
            id="register-name"
            name="display_name"
            type="text"
            autoComplete="name"
            maxLength={100}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            aria-invalid={Boolean(fieldErrors.displayName)}
            aria-describedby={fieldErrors.displayName ? 'register-name-error' : undefined}
            placeholder="Ej. María Quispe"
            className="w-full min-h-touch px-4 py-2.5 rounded-xl border border-agro-border bg-agro-bg/70 text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary transition-colors"
            required
          />
          {fieldErrors.displayName ? (
            <p id="register-name-error" role="alert" className="text-sm text-agro-error">
              {fieldErrors.displayName}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="register-email" className="block text-sm font-semibold text-agro-ink">
            Correo electrónico
          </label>
          <input
            id="register-email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? 'register-email-error' : undefined}
            placeholder="tu.correo@ejemplo.com"
            className="w-full min-h-touch px-4 py-2.5 rounded-xl border border-agro-border bg-agro-bg/70 text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary transition-colors"
            required
          />
          {fieldErrors.email ? (
            <p id="register-email-error" role="alert" className="text-sm text-agro-error">
              {fieldErrors.email}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="register-phone" className="block text-sm font-semibold text-agro-ink">
            Teléfono móvil <span className="font-normal text-agro-muted">(opcional)</span>
          </label>
          <div className="flex gap-2">
            <label htmlFor="register-phone-prefix" className="sr-only">
              Prefijo de país
            </label>
            <select
              id="register-phone-prefix"
              value={phonePrefix}
              onChange={(e) => setPhonePrefix(e.target.value)}
              className="w-32 shrink-0 min-h-touch px-3 py-2.5 rounded-xl border border-agro-border bg-agro-bg/70 text-sm text-agro-ink focus:bg-agro-surface focus:border-agro-primary transition-colors"
            >
              {COMMON_PHONE_PREFIXES.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.label}
                </option>
              ))}
            </select>
            <input
              id="register-phone"
              name="phone_number"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              maxLength={20}
              value={phoneLocal}
              onChange={(e) => setPhoneLocal(e.target.value)}
              aria-invalid={Boolean(fieldErrors.phoneNumber)}
              aria-describedby="register-phone-help register-phone-error"
              placeholder="987 654 321"
              className="flex-1 min-w-0 min-h-touch px-4 py-2.5 rounded-xl border border-agro-border bg-agro-bg/70 text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary transition-colors"
            />
          </div>
          <p id="register-phone-help" className="text-xs text-agro-muted">
            Opcional. Hoy usamos tu correo para acceder y recuperar tu cuenta; el teléfono servirá
            más adelante para avisos por WhatsApp.
          </p>
          {fieldErrors.phoneNumber ? (
            <p id="register-phone-error" role="alert" className="text-sm text-agro-error">
              {fieldErrors.phoneNumber}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="register-password" className="block text-sm font-semibold text-agro-ink">
              Contraseña
            </label>
            {password.length > 0 ? (
              <span
                className={`text-[11px] font-semibold tabular-nums ${
                  meetsMinLength ? 'text-agro-primary' : 'text-agro-muted'
                }`}
              >
                {password.length}/12 mín.
              </span>
            ) : null}
          </div>
          <div className="relative">
            <input
              id="register-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby="register-password-help register-password-error"
              placeholder="Mínimo 12 caracteres"
              className="w-full min-h-touch pl-4 pr-12 py-2.5 rounded-xl border border-agro-border bg-agro-bg/70 text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary transition-colors"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              className="absolute inset-y-0 right-0 px-3 inline-flex items-center justify-center text-agro-muted hover:text-agro-ink min-w-touch"
            >
              {showPassword ? (
                <EyeOff className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Eye className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
          {password.length > 0 ? (
            <div className="h-1.5 w-full rounded-full bg-agro-bg overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  meetsMinLength
                    ? 'bg-agro-primary'
                    : password.length >= 8
                      ? 'bg-agro-warn'
                      : 'bg-agro-error/70'
                }`}
                style={{ width: `${Math.max(8, passwordProgressPct)}%` }}
              />
            </div>
          ) : null}
          <p
            id="register-password-help"
            className={`text-xs flex items-center gap-1.5 ${
              meetsMinLength ? 'text-agro-primary-dark font-medium' : 'text-agro-muted'
            }`}
          >
            <CheckCircle2
              className={`h-3.5 w-3.5 shrink-0 ${
                meetsMinLength ? 'text-agro-primary' : 'text-agro-border'
              }`}
              aria-hidden="true"
            />
            <span>Usa entre 12 y 128 caracteres (una frase fácil de recordar funciona bien).</span>
          </p>
          {fieldErrors.password ? (
            <p id="register-password-error" role="alert" className="text-sm text-agro-error">
              {fieldErrors.password}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="register-confirm-password"
            className="block text-sm font-semibold text-agro-ink"
          >
            Confirmar contraseña
          </label>
          <div className="relative">
            <input
              id="register-confirm-password"
              name="confirm_password"
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              maxLength={128}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              aria-invalid={Boolean(fieldErrors.confirmPassword)}
              aria-describedby={
                fieldErrors.confirmPassword ? 'register-confirm-error' : undefined
              }
              placeholder="Repite tu contraseña"
              className="w-full min-h-touch pl-4 pr-12 py-2.5 rounded-xl border border-agro-border bg-agro-bg/70 text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary transition-colors"
              required
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              aria-label={
                showConfirmPassword
                  ? 'Ocultar confirmación de contraseña'
                  : 'Mostrar confirmación de contraseña'
              }
              className="absolute inset-y-0 right-0 px-3 inline-flex items-center justify-center text-agro-muted hover:text-agro-ink min-w-touch"
            >
              {showConfirmPassword ? (
                <EyeOff className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Eye className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
          {passwordsMatch ? (
            <p className="text-xs text-agro-primary-dark font-medium flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-agro-primary shrink-0" aria-hidden="true" />
              <span>Las contraseñas coinciden.</span>
            </p>
          ) : null}
          {fieldErrors.confirmPassword ? (
            <p id="register-confirm-error" role="alert" className="text-sm text-agro-error">
              {fieldErrors.confirmPassword}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5 pt-1">
          <label className="flex items-start gap-3 cursor-pointer text-sm text-agro-ink">
            <input
              id="register-terms"
              name="accepted_terms"
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              aria-invalid={Boolean(fieldErrors.acceptedTerms)}
              aria-describedby={fieldErrors.acceptedTerms ? 'register-terms-error' : undefined}
              className="mt-0.5 h-5 w-5 rounded border-agro-border text-agro-primary focus:ring-agro-primary shrink-0"
            />
            <span className="text-xs sm:text-sm text-agro-muted leading-snug">
              Acepto el tratamiento privado de mis fotografías y entiendo que el resultado es apoyo
              orientativo, no sustituto de un profesional agronómico.
            </span>
          </label>
          {fieldErrors.acceptedTerms ? (
            <p id="register-terms-error" role="alert" className="text-sm text-agro-error">
              {fieldErrors.acceptedTerms}
            </p>
          ) : null}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[48px] px-6 py-3 rounded-full bg-agro-primary-dark hover:bg-[#144718] text-white font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-sm disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {submitting ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              <span>Creando cuenta...</span>
            </>
          ) : (
            <>
              <span>Crear cuenta</span>
              <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      <p className="text-sm text-center text-agro-muted">
        ¿Ya tienes una cuenta?{' '}
        <Link
          to="/login"
          className="font-semibold text-agro-primary-dark underline underline-offset-2 hover:text-agro-primary"
        >
          Iniciar sesión
        </Link>
      </p>
    </AuthSplitShell>
  );
}
