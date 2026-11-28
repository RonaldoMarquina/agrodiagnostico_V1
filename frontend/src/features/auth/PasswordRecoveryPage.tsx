import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Clock, Loader2, Lock, MailCheck, ShieldCheck } from 'lucide-react';
import { z } from 'zod';
import { createAuthApi } from '../../shared/api/endpoints/auth';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { AuthSplitShell, type AuthHighlightItem } from './AuthSplitShell';

const recoverySchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Ingresa tu correo electrónico.')
    .max(254, 'El correo es demasiado largo.')
    .email('Ingresa un correo electrónico válido.'),
});

const RECOVERY_HIGHLIGHTS: AuthHighlightItem[] = [
  {
    title: 'Código temporal seguro',
    description: 'El código de recuperación vence automáticamente a los 30 minutos.',
    Icon: Clock,
  },
  {
    title: 'Privacidad sin exposición',
    description: 'Nunca confirmamos públicamente si un correo está registrado.',
    Icon: ShieldCheck,
  },
  {
    title: 'Protección de sesiones',
    description: 'Al definir una nueva contraseña se revocan tus sesiones anteriores.',
    Icon: Lock,
  },
];

export function PasswordRecoveryPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const api = useMemo(() => createAuthApi(client), [client]);

  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<ResolvedUserError | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    setFieldError(null);

    const parsed = recoverySchema.safeParse({ email });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? 'Ingresa un correo electrónico válido.');
      return;
    }

    setSubmitting(true);
    try {
      await api.requestPasswordRecovery({ email: parsed.data.email });
      // Mensaje genérico fijo sin enumeración de cuentas
      setSubmittedMessage(
        'Si la cuenta existe, recibirás instrucciones de recuperación en tu correo electrónico.',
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
      headingId="recovery-heading"
      badgeLabel="Recuperación"
      heroTitle="Recupera el acceso a tu cuenta."
      heroDescription="Ingresa el correo con el que te registraste para recibir un código temporal de restablecimiento de contraseña."
      highlights={RECOVERY_HIGHLIGHTS}
      formTitle="Recuperar contraseña"
      formSubtitle="Te enviaremos instrucciones si el correo corresponde a una cuenta activa."
    >
      {submitError ? (
        <AlertBanner
          variant="error"
          title={submitError.title}
          message={submitError.message}
          correlationId={submitError.correlationId}
        />
      ) : null}

      {submittedMessage ? (
        <div className="space-y-5">
          <div
            role="status"
            aria-live="polite"
            className="rounded-2xl border border-agro-primary/30 bg-agro-primary-soft/60 p-5 space-y-3 text-center"
          >
            <div className="mx-auto h-12 w-12 rounded-full bg-agro-surface text-agro-primary flex items-center justify-center shadow-sm">
              <MailCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="text-sm sm:text-base font-semibold text-agro-primary-dark">
              Solicitud recibida
            </p>
            <p className="text-sm text-agro-ink leading-relaxed">{submittedMessage}</p>
          </div>

          <div className="space-y-2.5">
            <Link
              to="/restablecer-contrasena"
              className="w-full min-h-[48px] px-6 py-3 rounded-full bg-agro-primary-dark hover:bg-[#144718] text-white font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-sm"
            >
              <span>Ya tengo mi código de recuperación</span>
              <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => {
                setSubmittedMessage(null);
                setEmail('');
              }}
              className="agro-btn-secondary rounded-full w-full text-sm"
            >
              Intentar con otro correo
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="recovery-email" className="block text-sm font-semibold text-agro-ink">
              Correo electrónico
            </label>
            <input
              id="recovery-email"
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={Boolean(fieldError)}
              aria-describedby={fieldError ? 'recovery-email-error' : undefined}
              placeholder="tu.correo@ejemplo.com"
              className="w-full min-h-touch px-4 py-2.5 rounded-xl border border-agro-border bg-agro-bg/70 text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary transition-colors"
              required
            />
            {fieldError ? (
              <p id="recovery-email-error" role="alert" className="text-sm text-agro-error">
                {fieldError}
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
                <span>Enviando solicitud...</span>
              </>
            ) : (
              <>
                <span>Enviar instrucciones</span>
                <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
              </>
            )}
          </button>
        </form>
      )}

      <div className="text-sm text-center text-agro-muted space-y-2.5 pt-1">
        <p>
          ¿Recordaste tu contraseña?{' '}
          <Link
            to="/login"
            className="font-semibold text-agro-primary-dark underline underline-offset-2 hover:text-agro-primary"
          >
            Iniciar sesión
          </Link>
        </p>
        {!submittedMessage ? (
          <div className="pt-2 border-t border-agro-border/70">
            <Link
              to="/restablecer-contrasena"
              className="inline-flex items-center gap-1 text-xs font-semibold text-agro-primary-dark hover:text-agro-primary underline underline-offset-2"
            >
              <span>Ya tengo un código de recuperación</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        ) : null}
      </div>
    </AuthSplitShell>
  );
}
