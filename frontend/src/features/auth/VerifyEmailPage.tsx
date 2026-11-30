import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  CheckCircle2,
  Loader2,
  Lock,
  MailCheck,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { z } from 'zod';
import { createAuthApi } from '../../shared/api/endpoints/auth';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { AuthSplitShell, type AuthHighlightItem } from './AuthSplitShell';

const emailSchema = z
  .string()
  .trim()
  .min(1, 'Ingresa tu correo electrónico.')
  .email('Ingresa un correo electrónico válido.');

const tokenSchema = z.string().trim().min(1, 'Ingresa el código de verificación.');

const VERIFY_HIGHLIGHTS: AuthHighlightItem[] = [
  {
    title: 'Titularidad confirmada',
    description: 'Verificar tu correo protege tu cuenta y habilita avisos seguros sobre tus diagnósticos.',
    Icon: MailCheck,
  },
  {
    title: 'Enlace de un solo uso',
    description: 'Cada código expira en 24 horas y solo puede utilizarse una vez para activar el acceso.',
    Icon: Lock,
  },
  {
    title: 'Privacidad garantizada',
    description: 'Nunca exponemos si un correo está registrado al solicitar un nuevo enlace.',
    Icon: ShieldCheck,
  },
];

export function VerifyEmailPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const api = useMemo(() => createAuthApi(client), [client]);
  const [searchParams] = useSearchParams();
  const urlToken = (searchParams.get('token') ?? '').trim();

  const [manualToken, setManualToken] = useState('');
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(Boolean(urlToken));
  const [verifiedMessage, setVerifiedMessage] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<ResolvedUserError | null>(null);

  const [resendEmail, setResendEmail] = useState('');
  const [resendFieldError, setResendFieldError] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resendError, setResendError] = useState<ResolvedUserError | null>(null);

  const autoSubmittedTokenRef = useRef<string | null>(null);

  const executeVerify = useCallback(
    async (rawToken: string) => {
      setVerifying(true);
      setVerifyError(null);
      setVerifiedMessage(null);
      try {
        const res = await api.verifyEmail({ token: rawToken });
        setVerifiedMessage(
          res.message || 'Correo electrónico verificado exitosamente. Ya puedes iniciar sesión.',
        );
      } catch (err) {
        if (err instanceof ApiClientError) {
          setVerifyError(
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
          setVerifyError(resolveUserError({ isNetworkError: true }, 'email_verification'));
        }
      } finally {
        setVerifying(false);
      }
    },
    [api],
  );

  useEffect(() => {
    if (!urlToken || autoSubmittedTokenRef.current === urlToken) return;
    autoSubmittedTokenRef.current = urlToken;
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState({}, '', '/verificar-correo');
    }
    void executeVerify(urlToken);
  }, [executeVerify, urlToken]);

  async function handleManualVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = tokenSchema.safeParse(manualToken);
    if (!parsed.success) {
      setTokenError(parsed.error.issues[0]?.message ?? 'Ingresa el código de verificación.');
      return;
    }
    setTokenError(null);
    await executeVerify(parsed.data);
  }

  async function handleResend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResendMessage(null);
    setResendError(null);
    const parsed = emailSchema.safeParse(resendEmail);
    if (!parsed.success) {
      setResendFieldError(parsed.error.issues[0]?.message ?? 'Ingresa un correo válido.');
      return;
    }
    setResendFieldError(null);
    setResending(true);
    try {
      const res = await api.resendVerification({ email: parsed.data });
      setResendMessage(
        res.message ||
          'Si la cuenta existe y requiere verificación, recibirá un enlace en su correo.',
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        setResendError(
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
        setResendError(resolveUserError({ isNetworkError: true }, 'email_verification'));
      }
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthSplitShell
      headingId="verify-email-heading"
      heroTitle="Confirma tu correo para empezar."
      heroDescription="La verificación asegura que solo tú puedas acceder a tus diagnósticos y recibir avisos importantes en tu buzón."
      highlights={VERIFY_HIGHLIGHTS}
      formTitle="Verificación de correo"
      formSubtitle="Confirmamos tu enlace automáticamente o puedes solicitar uno nuevo."
    >
      {verifying ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-agro-border bg-agro-bg/60 p-6 flex flex-col items-center text-center gap-3"
        >
          <Loader2 className="h-8 w-8 animate-spin text-agro-primary" aria-hidden="true" />
          <p className="text-sm font-semibold text-agro-ink">Verificando tu correo electrónico...</p>
          <p className="text-xs text-agro-muted">Esto tomará solo unos segundos.</p>
        </div>
      ) : null}

      {verifiedMessage ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-agro-primary/30 bg-agro-primary-soft/60 p-5 flex items-start gap-3">
            <CheckCircle2 className="h-6 w-6 text-agro-primary shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-agro-primary-dark">¡Cuenta verificada!</p>
              <p className="text-sm text-agro-ink">{verifiedMessage}</p>
            </div>
          </div>

          <Link
            to="/login"
            className="w-full min-h-[48px] px-6 py-3 rounded-full bg-agro-primary-dark hover:bg-[#144718] text-white font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-sm"
          >
            <span>Ir a iniciar sesión</span>
            <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
      ) : null}

      {verifyError ? (
        <AlertBanner
          variant="error"
          title={verifyError.title}
          message={
            verifyError.actionHint
              ? `${verifyError.message} ${verifyError.actionHint}`
              : verifyError.message
          }
          correlationId={verifyError.correlationId}
        />
      ) : null}

      {!verifying && !verifiedMessage ? (
        <div className="space-y-6">
          {!urlToken ? (
            <form onSubmit={handleManualVerify} noValidate className="space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="verify-token" className="block text-sm font-semibold text-agro-ink">
                  Código de verificación
                </label>
                <input
                  id="verify-token"
                  name="token"
                  type="text"
                  value={manualToken}
                  onChange={(e) => setManualToken(e.target.value)}
                  aria-invalid={Boolean(tokenError)}
                  aria-describedby={tokenError ? 'verify-token-error' : undefined}
                  placeholder="Pega aquí el código recibido por correo"
                  className="w-full min-h-touch px-4 py-2.5 rounded-xl border border-agro-border bg-agro-bg/70 text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary transition-colors"
                />
                {tokenError ? (
                  <p id="verify-token-error" role="alert" className="text-sm text-agro-error">
                    {tokenError}
                  </p>
                ) : null}
              </div>

              <button
                type="submit"
                className="w-full min-h-[48px] px-6 py-3 rounded-full bg-agro-primary-dark hover:bg-[#144718] text-white font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <span>Confirmar correo</span>
                <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </form>
          ) : null}

          <div className="rounded-2xl border border-agro-border bg-agro-bg/50 p-4 space-y-3">
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-agro-ink">¿Necesitas un nuevo enlace?</h2>
              <p className="text-xs text-agro-muted">
                Ingresa tu correo registrado y te enviaremos un enlace de verificación nuevo.
              </p>
            </div>

            {resendMessage ? <AlertBanner variant="success" message={resendMessage} /> : null}
            {resendError ? (
              <AlertBanner
                variant="error"
                title={resendError.title}
                message={resendError.message}
                correlationId={resendError.correlationId}
              />
            ) : null}

            <form onSubmit={handleResend} noValidate className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="resend-email" className="block text-xs font-semibold text-agro-ink">
                  Correo electrónico
                </label>
                <input
                  id="resend-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={resendEmail}
                  onChange={(e) => setResendEmail(e.target.value)}
                  aria-invalid={Boolean(resendFieldError)}
                  aria-describedby={resendFieldError ? 'resend-email-error' : undefined}
                  placeholder="agricultor@ejemplo.com"
                  className="w-full min-h-touch px-3.5 py-2 rounded-xl border border-agro-border bg-agro-surface text-sm text-agro-ink placeholder:text-agro-muted"
                />
                {resendFieldError ? (
                  <p id="resend-email-error" role="alert" className="text-xs text-agro-error">
                    {resendFieldError}
                  </p>
                ) : null}
              </div>

              <button
                type="submit"
                disabled={resending}
                className="agro-btn-secondary w-full rounded-full text-sm"
              >
                {resending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Enviando...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    <span>Reenviar correo de verificación</span>
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      ) : null}

      <p className="text-sm text-center text-agro-muted">
        ¿Ya verificaste tu correo?{' '}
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
