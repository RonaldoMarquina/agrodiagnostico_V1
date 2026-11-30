import { useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Camera,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  MailCheck,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { z } from 'zod';
import { sanitizeInternalNextPath } from '../../app/guards/RouteGuards';
import { useAuth } from '../../app/providers/AuthProvider';
import { createAuthApi } from '../../shared/api/endpoints/auth';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { AuthSplitShell, type AuthHighlightItem } from './AuthSplitShell';
import { GoogleSignInButton } from './GoogleSignInButton';

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Ingresa tu correo electrónico.').email('Ingresa un correo electrónico válido.'),
  password: z.string().min(1, 'Ingresa tu contraseña.'),
});

interface LoginLocationState {
  notice?: string;
  registeredNotice?: string;
  registeredEmail?: string;
  needsEmailVerification?: boolean;
}

const LOGIN_HIGHLIGHTS: AuthHighlightItem[] = [
  {
    title: 'Seguimiento en línea',
    description: 'Consulta el progreso y resultado de tus fotografías del cultivo de papa.',
    Icon: Camera,
  },
  {
    title: 'Sesión protegida',
    description: 'Acceso protegido con cierre y revocación inmediata de sesión.',
    Icon: Lock,
  },
  {
    title: 'Orientación verificada',
    description: 'Recomendaciones de catálogo revisado como apoyo técnico en campo.',
    Icon: ShieldCheck,
  },
];

export function LoginPage({ client = httpClient }: { client?: AgroHttpClient } = {}) {
  const { login, loginWithGoogle, sessionNotice, clearSessionNotice } = useAuth();
  const authApi = useMemo(() => createAuthApi(client), [client]);
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const locationState = (location.state ?? null) as LoginLocationState | null;

  const [email, setEmail] = useState(locationState?.registeredEmail ?? '');
  const [password, setPassword] = useState('');
  const [registeredNotice, setRegisteredNotice] = useState<string | null>(
    locationState?.notice ?? locationState?.registeredNotice ?? null,
  );
  const [needsVerification, setNeedsVerification] = useState(
    Boolean(locationState?.needsEmailVerification),
  );
  const [resendingVerification, setResendingVerification] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [submitError, setSubmitError] = useState<ResolvedUserError | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  async function handleGoogleCredential(credential: string) {
    clearSessionNotice();
    setRegisteredNotice(null);
    setResendFeedback(null);
    setSubmitError(null);
    setGoogleSubmitting(true);
    try {
      const profile = await loginWithGoogle(credential);
      const safeNext = sanitizeInternalNextPath(searchParams.get('next'));
      if (safeNext) {
        if (safeNext.startsWith('/admin') && profile.role !== 'ADMIN') {
          navigate('/inicio', { replace: true });
        } else {
          navigate(safeNext, { replace: true });
        }
        return;
      }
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
            'login',
          ),
        );
      } else {
        setSubmitError(resolveUserError({ isNetworkError: true }, 'login'));
      }
    } finally {
      setGoogleSubmitting(false);
    }
  }

  async function handleResendVerification() {
    const trimmed = email.trim();
    if (!trimmed) {
      setFieldErrors((prev) => ({
        ...prev,
        email: 'Ingresa tu correo electrónico para reenviar el enlace.',
      }));
      return;
    }
    setResendingVerification(true);
    setResendFeedback(null);
    try {
      const res = await authApi.resendVerification({ email: trimmed });
      setResendFeedback(
        res.message ||
          'Si la cuenta existe y requiere verificación, recibirá un enlace en su correo.',
      );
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
            'email_verification',
          ),
        );
      } else {
        setSubmitError(resolveUserError({ isNetworkError: true }, 'email_verification'));
      }
    } finally {
      setResendingVerification(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearSessionNotice();
    setRegisteredNotice(null);
    setResendFeedback(null);
    setSubmitError(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const nextErrors: { email?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'email' && !nextErrors.email) nextErrors.email = issue.message;
        if (key === 'password' && !nextErrors.password) nextErrors.password = issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const profile = await login(parsed.data.email, parsed.data.password);
      const safeNext = sanitizeInternalNextPath(searchParams.get('next'));
      if (safeNext) {
        if (safeNext.startsWith('/admin') && profile.role !== 'ADMIN') {
          navigate('/inicio', { replace: true });
        } else {
          navigate(safeNext, { replace: true });
        }
        return;
      }
      navigate(profile.role === 'ADMIN' ? '/admin' : '/inicio', { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        if ((err.code ?? '').toUpperCase() === 'EMAIL_NOT_VERIFIED') {
          setNeedsVerification(true);
        }
        setSubmitError(
          resolveUserError(
            {
              status: err.status,
              code: err.code,
              correlationId: err.correlationId,
              retryAfterSeconds: err.retryAfterSeconds,
              isNetworkError: err.isNetworkError,
            },
            'login',
          ),
        );
      } else {
        setSubmitError(resolveUserError({ isNetworkError: true }, 'login'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthSplitShell
      headingId="login-heading"
      heroTitle="Retoma el cuidado de tu cultivo."
      heroDescription="Accede a tu cuenta para subir nuevas fotografías, revisar tu historial y recibir avisos cuando tus diagnósticos finalicen."
      highlights={LOGIN_HIGHLIGHTS}
      formTitle="Iniciar sesión"
      formSubtitle="Ingresa con tu correo y contraseña registrados."
    >
      {registeredNotice ? <AlertBanner variant="success" message={registeredNotice} /> : null}

      {sessionNotice ? <AlertBanner variant="warning" message={sessionNotice} /> : null}

      {submitError ? (
        <AlertBanner
          variant="error"
          title={submitError.title}
          message={
            submitError.actionHint
              ? `${submitError.message} ${submitError.actionHint}`
              : submitError.message
          }
          correlationId={submitError.correlationId}
        />
      ) : null}

      {resendFeedback ? <AlertBanner variant="success" message={resendFeedback} /> : null}

      {needsVerification ? (
        <div className="rounded-2xl border border-agro-primary/25 bg-agro-primary-soft/50 p-4 space-y-2.5">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-agro-ink">
            <MailCheck className="h-4 w-4 text-agro-primary shrink-0 mt-0.5" aria-hidden="true" />
            <p>
              ¿No recibiste el correo de confirmación? Revisa tu carpeta de spam o solicita un nuevo
              enlace.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleResendVerification()}
              disabled={resendingVerification}
              className="agro-btn-secondary rounded-full text-xs sm:text-sm px-3.5 py-2"
            >
              {resendingVerification ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Enviando...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reenviar correo de verificación</span>
                </>
              )}
            </button>
            <Link
              to="/verificar-correo"
              className="text-xs font-semibold text-agro-primary-dark underline underline-offset-2 hover:text-agro-primary"
            >
              Ingresar código manualmente
            </Link>
          </div>
        </div>
      ) : null}

      <GoogleSignInButton
        client={client}
        mode="signin"
        busy={googleSubmitting || submitting}
        onCredential={handleGoogleCredential}
      />

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="login-email" className="block text-sm font-semibold text-agro-ink">
            Correo electrónico
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
            placeholder="agricultor@ejemplo.com"
            className="w-full min-h-touch px-4 py-2.5 rounded-xl border border-agro-border bg-agro-bg/70 text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary transition-colors"
            required
          />
          {fieldErrors.email ? (
            <p id="login-email-error" role="alert" className="text-sm text-agro-error">
              {fieldErrors.email}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="login-password" className="block text-sm font-semibold text-agro-ink">
              Contraseña
            </label>
            <Link
              to="/recuperar-contrasena"
              className="text-sm font-medium text-agro-primary hover:text-agro-primary-dark"
            >
              ¿Olvidaste tu contraseña?
            </Link>
          </div>
          <div className="relative">
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
              placeholder="Tu contraseña"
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
          {fieldErrors.password ? (
            <p id="login-password-error" role="alert" className="text-sm text-agro-error">
              {fieldErrors.password}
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
              <span>Ingresando...</span>
            </>
          ) : (
            <>
              <span>Ingresar</span>
              <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      <p className="text-sm text-center text-agro-muted">
        ¿Aún no tienes cuenta?{' '}
        <Link
          to="/registro"
          className="font-semibold text-agro-primary-dark underline underline-offset-2 hover:text-agro-primary"
        >
          Crear cuenta
        </Link>
      </p>
    </AuthSplitShell>
  );
}
