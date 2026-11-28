import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { z } from 'zod';
import { createAuthApi } from '../../shared/api/endpoints/auth';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { AuthSplitShell, type AuthHighlightItem } from './AuthSplitShell';

const resetSchema = z
  .object({
    token: z
      .string()
      .trim()
      .min(16, 'Ingresa un código de recuperación válido (mínimo 16 caracteres).')
      .max(256, 'El código de recuperación es demasiado largo.'),
    newPassword: z
      .string()
      .min(12, 'La nueva contraseña debe tener al menos 12 caracteres.')
      .max(128, 'La contraseña no debe superar los 128 caracteres.'),
    confirmPassword: z.string().min(1, 'Confirma tu nueva contraseña.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Las contraseñas no coinciden.',
  });

type ResetFieldErrors = Partial<Record<'token' | 'newPassword' | 'confirmPassword', string>>;

const RESET_HIGHLIGHTS: AuthHighlightItem[] = [
  {
    title: 'Código de un solo uso',
    description: 'Cada código se invalida automáticamente en cuanto confirmas el cambio.',
    Icon: KeyRound,
  },
  {
    title: 'Contraseña robusta',
    description: 'Elige una frase o clave de entre 12 y 128 caracteres fácil de recordar.',
    Icon: Lock,
  },
  {
    title: 'Cierre de sesiones previas',
    description: 'Por seguridad se cerrarán las sesiones anteriores en otros dispositivos.',
    Icon: ShieldCheck,
  },
];

export function PasswordResetPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const api = useMemo(() => createAuthApi(client), [client]);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialToken = searchParams.get('token') ?? '';
  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<ResetFieldErrors>({});
  const [submitError, setSubmitError] = useState<ResolvedUserError | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const meetsMinLength = newPassword.length >= 12 && newPassword.length <= 128;
  const passwordProgressPct = Math.min(100, Math.round((newPassword.length / 12) * 100));
  const passwordsMatch = confirmPassword.length > 0 && newPassword === confirmPassword;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    const parsed = resetSchema.safeParse({ token, newPassword, confirmPassword });
    if (!parsed.success) {
      const nextErrors: ResetFieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof ResetFieldErrors | undefined;
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      await api.confirmPasswordRecovery({
        token: parsed.data.token,
        new_password: parsed.data.newPassword,
      });
      navigate('/login', {
        replace: true,
        state: {
          registeredNotice:
            'Tu contraseña se restableció correctamente. Inicia sesión con tu nueva contraseña.',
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
            'generic',
          ),
        );
      } else {
        setSubmitError(resolveUserError({ isNetworkError: true }, 'generic'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthSplitShell
      headingId="reset-heading"
      badgeLabel="Restablecer clave"
      heroTitle="Define una nueva contraseña."
      heroDescription="Usa el código de recuperación recibido para proteger nuevamente tu cuenta de AgroDiagnóstico."
      highlights={RESET_HIGHLIGHTS}
      formTitle="Restablecer contraseña"
      formSubtitle="Ingresa tu código de recuperación y crea una nueva contraseña."
    >
      {submitError ? (
        <div className="space-y-2">
          <AlertBanner
            variant="error"
            title={submitError.title}
            message={submitError.message}
            correlationId={submitError.correlationId}
          />
          {submitError.code === 'INVALID_TOKEN' ? (
            <div className="text-center">
              <Link
                to="/recuperar-contrasena"
                className="inline-flex items-center gap-1 text-sm font-semibold text-agro-primary hover:text-agro-primary-dark min-h-touch px-3"
              >
                <span>Solicitar un nuevo código</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          ) : null}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="reset-token" className="block text-sm font-semibold text-agro-ink">
            Código de recuperación
          </label>
          <input
            id="reset-token"
            name="token"
            type="text"
            autoComplete="one-time-code"
            maxLength={256}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            aria-invalid={Boolean(fieldErrors.token)}
            aria-describedby={fieldErrors.token ? 'reset-token-error' : undefined}
            placeholder="Pega aquí el código recibido"
            className="w-full min-h-touch px-4 py-2.5 rounded-xl border border-agro-border bg-agro-bg/70 text-agro-ink font-mono text-sm placeholder:font-sans placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary transition-colors"
            required
          />
          {fieldErrors.token ? (
            <p id="reset-token-error" role="alert" className="text-sm text-agro-error">
              {fieldErrors.token}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="reset-password" className="block text-sm font-semibold text-agro-ink">
              Nueva contraseña
            </label>
            {newPassword.length > 0 ? (
              <span
                className={`text-[11px] font-semibold tabular-nums ${
                  meetsMinLength ? 'text-agro-primary' : 'text-agro-muted'
                }`}
              >
                {newPassword.length}/12 mín.
              </span>
            ) : null}
          </div>
          <div className="relative">
            <input
              id="reset-password"
              name="new_password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              maxLength={128}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              aria-invalid={Boolean(fieldErrors.newPassword)}
              aria-describedby="reset-password-help reset-password-error"
              placeholder="Mínimo 12 caracteres"
              className="w-full min-h-touch pl-4 pr-12 py-2.5 rounded-xl border border-agro-border bg-agro-bg/70 text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary transition-colors"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Ocultar nueva contraseña' : 'Mostrar nueva contraseña'}
              className="absolute inset-y-0 right-0 px-3 inline-flex items-center justify-center text-agro-muted hover:text-agro-ink min-w-touch"
            >
              {showPassword ? (
                <EyeOff className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Eye className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
          {newPassword.length > 0 ? (
            <div className="h-1.5 w-full rounded-full bg-agro-bg overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  meetsMinLength
                    ? 'bg-agro-primary'
                    : newPassword.length >= 8
                      ? 'bg-agro-warn'
                      : 'bg-agro-error/70'
                }`}
                style={{ width: `${Math.max(8, passwordProgressPct)}%` }}
              />
            </div>
          ) : null}
          <p
            id="reset-password-help"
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
            <span>Usa entre 12 y 128 caracteres.</span>
          </p>
          {fieldErrors.newPassword ? (
            <p id="reset-password-error" role="alert" className="text-sm text-agro-error">
              {fieldErrors.newPassword}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="reset-confirm" className="block text-sm font-semibold text-agro-ink">
            Confirmar nueva contraseña
          </label>
          <div className="relative">
            <input
              id="reset-confirm"
              name="confirm_password"
              type={showConfirm ? 'text' : 'password'}
              autoComplete="new-password"
              maxLength={128}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              aria-invalid={Boolean(fieldErrors.confirmPassword)}
              aria-describedby={fieldErrors.confirmPassword ? 'reset-confirm-error' : undefined}
              placeholder="Repite tu nueva contraseña"
              className="w-full min-h-touch pl-4 pr-12 py-2.5 rounded-xl border border-agro-border bg-agro-bg/70 text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary transition-colors"
              required
            />
            <button
              type="button"
              onClick={() => setShowConfirm((prev) => !prev)}
              aria-label={
                showConfirm ? 'Ocultar confirmación de contraseña' : 'Mostrar confirmación de contraseña'
              }
              className="absolute inset-y-0 right-0 px-3 inline-flex items-center justify-center text-agro-muted hover:text-agro-ink min-w-touch"
            >
              {showConfirm ? (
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
            <p id="reset-confirm-error" role="alert" className="text-sm text-agro-error">
              {fieldErrors.confirmPassword}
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
              <span>Actualizando contraseña...</span>
            </>
          ) : (
            <>
              <span>Guardar nueva contraseña</span>
              <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      <p className="text-sm text-center text-agro-muted">
        <Link
          to="/login"
          className="font-semibold text-agro-primary-dark underline underline-offset-2 hover:text-agro-primary"
        >
          Volver a iniciar sesión
        </Link>
      </p>
    </AuthSplitShell>
  );
}
