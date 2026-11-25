import { useState, type ReactNode } from 'react';
import { AlertCircle, Check, Copy, Inbox, Loader2, RefreshCw } from 'lucide-react';
import type { ResolvedUserError } from '../messages/errorCatalog';

export function LoadingState({ label = 'Cargando información...' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="agro-card p-8 flex flex-col items-center justify-center gap-3 text-center"
    >
      <Loader2 className="h-7 w-7 animate-spin text-agro-primary" aria-hidden="true" />
      <p className="text-agro-muted font-medium">{label}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="agro-card p-8 flex flex-col items-center justify-center gap-3 text-center">
      <div className="h-12 w-12 rounded-full bg-agro-bg flex items-center justify-center text-agro-muted">
        <Inbox className="h-6 w-6" aria-hidden="true" />
      </div>
      <h2 className="text-lg font-semibold text-agro-ink">{title}</h2>
      <p className="text-agro-muted max-w-md">{description}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  retryLabel = 'Intentar de nuevo',
}: {
  error: ResolvedUserError;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    if (!error.correlationId || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(error.correlationId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="agro-card border-agro-error/30 bg-agro-error-bg/40 p-6 space-y-3"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="h-6 w-6 shrink-0 text-agro-error mt-0.5" aria-hidden="true" />
        <div className="space-y-1 flex-1 min-w-0">
          <h2 className="text-base font-semibold text-agro-ink">{error.title}</h2>
          <p className="text-agro-ink">{error.message}</p>
          {error.actionHint ? <p className="text-sm text-agro-muted">{error.actionHint}</p> : null}
        </div>
      </div>

      {error.correlationId ? (
        <details className="text-sm text-agro-muted border-t border-agro-border pt-3">
          <summary className="cursor-pointer font-medium text-agro-ink select-none">
            Código de soporte
          </summary>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="px-2 py-1 rounded bg-agro-surface border border-agro-border text-xs break-all">
              {error.correlationId}
            </code>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-agro border border-agro-border bg-agro-surface text-xs font-medium text-agro-ink hover:bg-agro-bg min-h-touch"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-agro-primary" aria-hidden="true" />
                  Copiado
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  Copiar código
                </>
              )}
            </button>
          </div>
        </details>
      ) : null}

      {onRetry ? (
        <div>
          <button type="button" onClick={onRetry} className="agro-btn-secondary">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {retryLabel}
          </button>
        </div>
      ) : null}
    </div>
  );
}
