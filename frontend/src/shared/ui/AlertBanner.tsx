import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

export type AlertVariant = 'info' | 'success' | 'warning' | 'error';

const VARIANT_CLASSES: Record<AlertVariant, { box: string; Icon: typeof Info }> = {
  info: {
    box: 'bg-agro-info-bg border-agro-info/30 text-agro-info',
    Icon: Info,
  },
  success: {
    box: 'bg-agro-primary-soft border-agro-primary/30 text-agro-primary-dark',
    Icon: CheckCircle2,
  },
  warning: {
    box: 'bg-agro-warn-bg border-agro-warn/30 text-agro-warn',
    Icon: AlertTriangle,
  },
  error: {
    box: 'bg-agro-error-bg border-agro-error/30 text-agro-error',
    Icon: AlertCircle,
  },
};

export function AlertBanner({
  variant = 'info',
  title,
  message,
  correlationId,
}: {
  variant?: AlertVariant;
  title?: string;
  message: string;
  correlationId?: string;
}) {
  const { box, Icon } = VARIANT_CLASSES[variant];
  const role = variant === 'error' ? 'alert' : 'status';

  return (
    <div
      role={role}
      aria-live={variant === 'error' ? 'assertive' : 'polite'}
      className={`rounded-agro border p-4 flex items-start gap-3 ${box}`}
    >
      <Icon className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="space-y-1 text-sm flex-1 min-w-0">
        {title ? <p className="font-semibold">{title}</p> : null}
        <p>{message}</p>
        {correlationId ? (
          <details className="pt-1 text-xs opacity-90">
            <summary className="cursor-pointer font-medium">Código de soporte</summary>
            <code className="block mt-1 break-all">{correlationId}</code>
          </details>
        ) : null}
      </div>
    </div>
  );
}
