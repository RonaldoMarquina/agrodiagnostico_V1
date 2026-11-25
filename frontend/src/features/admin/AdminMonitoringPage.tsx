import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Inbox,
  RefreshCw,
  Server,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { createAdminApi } from '../../shared/api/endpoints/admin';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type {
  AdminSystemServiceStatus,
  AdminSystemStatusResponse,
} from '../../shared/api/types';
import { formatDateTimeEs } from '../../shared/lib/formatters';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { ErrorState, LoadingState } from '../../shared/ui/StateViews';

function getServiceBadge(status: AdminSystemServiceStatus['status']) {
  if (status === 'OK') {
    return {
      label: 'Operativo (OK)',
      classes: 'bg-agro-primary-soft text-agro-primary-dark border-agro-primary/30',
      Icon: CheckCircle2,
    };
  }
  if (status === 'DEGRADED' || status === 'UNKNOWN') {
    return {
      label: status === 'DEGRADED' ? 'Degradado' : 'Sin respuesta',
      classes: 'bg-agro-warn-bg text-agro-warn border-agro-warn/30',
      Icon: AlertTriangle,
    };
  }
  return {
    label: 'Caído (DOWN)',
    classes: 'bg-agro-error-bg text-agro-error border-agro-error/30',
    Icon: XCircle,
  };
}

export function AdminMonitoringPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const api = useMemo(() => createAdminApi(client), [client]);

  const [statusData, setStatusData] = useState<AdminSystemStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ResolvedUserError | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getSystemStatus();
      setStatusData(data);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(
          resolveUserError(
            { status: err.status, code: err.code, correlationId: err.correlationId },
            'generic',
          ),
        );
      } else {
        setError(resolveUserError({ isNetworkError: true }, 'generic'));
      }
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const degradedServices = useMemo(
    () => (statusData?.services ?? []).filter((svc) => svc.status !== 'OK'),
    [statusData],
  );

  return (
    <section aria-labelledby="admin-monitoring-heading" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <h1 id="admin-monitoring-heading" className="text-2xl sm:text-[28px] font-bold text-agro-ink">
            Monitoreo operativo
          </h1>
          <p className="text-sm text-agro-muted">
            Estado consolidado de readiness de los servicios internos, outbox pendiente y mensajes
            en cuarentena (DLQ).
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={loading}
          className="agro-btn-secondary rounded-xl text-sm px-3.5 self-start sm:self-auto"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Volver a verificar</span>
        </button>
      </div>

      {loading ? (
        <LoadingState label="Verificando salud de los servicios..." />
      ) : error || !statusData ? (
        <ErrorState
          error={error ?? resolveUserError({ status: 500 }, 'generic')}
          onRetry={() => void loadStatus()}
        />
      ) : (
        <>
          {/* Resumen global + contadores outbox / DLQ */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 space-y-2">
              <div className="flex items-center justify-between text-agro-muted">
                <span className="text-xs font-semibold uppercase tracking-wide">Estado global</span>
                <Activity className="h-4 w-4 text-agro-primary" aria-hidden="true" />
              </div>
              <p className="text-2xl font-extrabold text-agro-ink font-mono">
                {statusData.overall_status}
              </p>
              <p className="text-xs text-agro-muted flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Verificado: {formatDateTimeEs(statusData.checked_at)}</span>
              </p>
            </article>

            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 space-y-2">
              <div className="flex items-center justify-between text-agro-muted">
                <span className="text-xs font-semibold uppercase tracking-wide">
                  Outbox pendiente
                </span>
                <Inbox className="h-4 w-4 text-agro-info" aria-hidden="true" />
              </div>
              <p className="text-2xl font-extrabold text-agro-ink tabular-nums">
                {statusData.outbox_pending_count}
              </p>
              <p className="text-xs text-agro-muted">Eventos pendientes de publicación</p>
            </article>

            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 space-y-2">
              <div className="flex items-center justify-between text-agro-muted">
                <span className="text-xs font-semibold uppercase tracking-wide">
                  Cuarentena / DLQ
                </span>
                <ShieldAlert className="h-4 w-4 text-agro-warn" aria-hidden="true" />
              </div>
              <p className="text-2xl font-extrabold text-agro-ink tabular-nums">
                {statusData.quarantine_count}
              </p>
              <p className="text-xs text-agro-muted">Mensajes en cuarentena de diagnósticos</p>
            </article>
          </div>

          {/* Servicios degradados si existen */}
          {degradedServices.length > 0 ? (
            <div
              role="status"
              className="rounded-2xl border border-agro-warn/40 bg-agro-warn-bg p-4 flex items-start gap-3 text-sm text-agro-warn"
            >
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-bold">Servicios degradados o inactivos detectados</p>
                <p className="text-agro-ink">
                  {degradedServices
                    .map((s) => `${s.name} (${s.status}${s.optional ? ', opcional' : ''})`)
                    .join(' · ')}
                </p>
              </div>
            </div>
          ) : null}

          {/* Tarjetas individuales por servicio */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {statusData.services.map((svc) => {
              const badge = getServiceBadge(svc.status);
              const { Icon } = badge;
              return (
                <article
                  key={svc.name}
                  className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Server className="h-4 w-4 text-agro-muted shrink-0" aria-hidden="true" />
                      <h2 className="font-bold text-agro-ink font-mono text-sm truncate">
                        {svc.name}
                      </h2>
                    </div>
                    {svc.optional ? (
                      <span className="px-2 py-0.5 rounded-full bg-agro-bg border border-agro-border text-[11px] font-semibold text-agro-muted">
                        Opcional
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-agro-primary-soft text-[11px] font-semibold text-agro-primary-dark">
                        Núcleo
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${badge.classes}`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{badge.label}</span>
                    </span>
                    <span className="text-xs font-mono text-agro-muted tabular-nums">
                      {svc.latency_ms !== null ? `${svc.latency_ms} ms` : '—'}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

export default AdminMonitoringPage;
