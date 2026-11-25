import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  XCircle,
} from 'lucide-react';
import type { DiagnosisStatus } from '../api/types';

const STATUS_META: Record<
  DiagnosisStatus,
  {
    label: string;
    classes: string;
    Icon: typeof Clock;
    spin?: boolean;
  }
> = {
  PENDIENTE: {
    label: 'Pendiente',
    classes: 'bg-agro-bg text-agro-ink border-agro-border',
    Icon: Clock,
  },
  PROCESANDO: {
    label: 'Procesando',
    classes: 'bg-agro-info-bg text-agro-info border-agro-info/30',
    Icon: Loader2,
    spin: true,
  },
  COMPLETADO: {
    label: 'Completado',
    classes: 'bg-agro-primary-soft text-agro-primary-dark border-agro-primary/30',
    Icon: CheckCircle2,
  },
  NO_CONCLUYENTE: {
    label: 'No concluyente',
    classes: 'bg-agro-warn-bg text-agro-warn border-agro-warn/30',
    Icon: AlertTriangle,
  },
  FALLIDO: {
    label: 'Fallido',
    classes: 'bg-agro-error-bg text-agro-error border-agro-error/30',
    Icon: XCircle,
  },
  CANCELADO: {
    label: 'Cancelado',
    classes: 'bg-agro-bg text-agro-muted border-agro-border',
    Icon: Ban,
  },
};

export function StatusBadge({ status }: { status: DiagnosisStatus }) {
  const meta = STATUS_META[status];
  const { Icon } = meta;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold border ${meta.classes}`}
    >
      <Icon
        className={`h-4 w-4 shrink-0 ${meta.spin ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      <span>{meta.label}</span>
    </span>
  );
}
