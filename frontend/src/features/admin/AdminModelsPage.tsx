import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  History,
  Loader2,
  Lock,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { createAdminApi } from '../../shared/api/endpoints/admin';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type { AdminModelsInventory } from '../../shared/api/types';
import { formatDateTimeEs } from '../../shared/lib/formatters';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { AccessibleModal } from '../../shared/ui/AccessibleModal';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { ErrorState, LoadingState } from '../../shared/ui/StateViews';

function formatModelVersion(version: string): string {
  const clean = version.trim();
  if (!clean) return '—';
  return clean.toLowerCase().startsWith('v') ? clean : `v${clean}`;
}

type ControlModalMode = 'pause' | 'resume' | null;

/**
 * Gestión de modelos IA (/admin/modelos).
 * - Si REAL_INFERENCE_AUTHORIZED=false: estrictamente solo lectura sin controles de activación.
 * - Si REAL_INFERENCE_AUTHORIZED=true: permite pausar de emergencia la política activa
 *   (los diagnósticos pasan de forma segura a NO_CONCLUYENTE) y reanudar una política ya validada,
 *   siempre con motivo obligatorio y registro en Auditoría Diagnosis.
 */
export function AdminModelsPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const api = useMemo(() => createAdminApi(client), [client]);

  const [inventory, setInventory] = useState<AdminModelsInventory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ResolvedUserError | null>(null);

  const [modalMode, setModalMode] = useState<ControlModalMode>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ResolvedUserError | null>(null);

  const loadModels = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getModelsInventory();
      setInventory(data);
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
    void loadModels();
  }, [loadModels]);

  function openControlModal(mode: Exclude<ControlModalMode, null>) {
    setReason('');
    setReasonError(null);
    setActionError(null);
    setModalMode(mode);
  }

  function closeControlModal() {
    if (submitting) return;
    setModalMode(null);
    setReason('');
    setReasonError(null);
  }

  async function handleConfirmControl(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!modalMode || submitting) return;

    const cleanReason = reason.trim();
    if (cleanReason.length < 5) {
      setReasonError('Describe brevemente el motivo (mínimo 5 caracteres) para la bitácora.');
      return;
    }

    setSubmitting(true);
    setReasonError(null);
    setActionError(null);
    setActionSuccess(null);

    try {
      const updated =
        modalMode === 'pause'
          ? await api.pauseModelPublication(cleanReason)
          : await api.resumeModelPublication(cleanReason);
      setInventory(updated);
      setModalMode(null);
      setReason('');
      setActionSuccess(
        modalMode === 'pause'
          ? 'Publicación del modelo pausada. Los nuevos diagnósticos se resolverán como No concluyente hasta reanudar.'
          : `Publicación reanudada con la política ${updated.active_policy_version ?? 'validada'}.`,
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError(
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
        setActionError(resolveUserError({ isNetworkError: true }, 'generic'));
      }
      setModalMode(null);
    } finally {
      setSubmitting(false);
    }
  }

  const control = inventory?.publication_control;
  const isGateClosed = Boolean(inventory && !inventory.real_inference_authorized);
  const isPaused = Boolean(
    inventory?.real_inference_authorized &&
      (inventory.runtime_status === 'PAUSED' || control?.paused),
  );
  const isAuthorizedActive = Boolean(
    inventory?.real_inference_authorized && inventory?.active_model && !isPaused,
  );
  const canPause = Boolean(inventory?.real_inference_authorized && control?.can_pause);
  const canResume = Boolean(inventory?.real_inference_authorized && control?.can_resume);
  const latestPolicy = control?.latest_policy ?? null;
  const lastChange = control?.last_change ?? null;

  return (
    <section aria-labelledby="admin-models-heading" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 id="admin-models-heading" className="text-2xl sm:text-[28px] font-bold text-agro-ink">
              Modelos de inteligencia artificial
            </h1>
            {inventory?.real_inference_authorized ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-agro-primary-soft text-agro-primary-dark border border-agro-primary/20 text-xs font-semibold">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Control auditado
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-agro-bg border border-agro-border text-xs font-semibold text-agro-muted">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Solo lectura
              </span>
            )}
          </div>
          <p className="text-sm text-agro-muted">
            Estado real del motor de diagnóstico, freno de emergencia auditado e historial de
            versiones utilizadas.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadModels()}
          disabled={loading}
          className="agro-btn-secondary rounded-xl text-sm px-3.5 self-start sm:self-auto shrink-0"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Actualizar</span>
        </button>
      </div>

      {actionSuccess ? <AlertBanner variant="success" message={actionSuccess} /> : null}
      {actionError ? (
        <AlertBanner
          variant="error"
          title={actionError.title}
          message={actionError.message}
          correlationId={actionError.correlationId}
        />
      ) : null}

      {loading ? (
        <LoadingState label="Consultando inventario de modelos..." />
      ) : error || !inventory ? (
        <ErrorState
          error={error ?? resolveUserError({ status: 500 }, 'generic')}
          onRetry={() => void loadModels()}
        />
      ) : (
        <>
          {/* Estado operativo principal + freno de emergencia auditado */}
          {isGateClosed ? (
            <div
              role="status"
              className="rounded-2xl border border-agro-warn/40 bg-agro-warn-bg p-5 flex flex-col sm:flex-row sm:items-start gap-4 shadow-sm"
            >
              <span className="h-10 w-10 rounded-xl bg-white/80 border border-agro-warn/30 text-agro-warn flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="space-y-2 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-agro-warn">
                    Inferencia real no autorizada
                  </h2>
                  <span className="font-mono text-xs px-2.5 py-0.5 rounded-full bg-white/90 text-agro-warn border border-agro-warn/30 font-semibold">
                    {inventory.runtime_status}
                  </span>
                </div>
                <p className="text-sm text-agro-ink leading-relaxed">
                  La compuerta de autorización ML (
                  <code className="px-1.5 py-0.5 rounded bg-white/80 border border-agro-warn/20 font-mono text-xs font-semibold text-agro-ink">
                    REAL_INFERENCE_AUTHORIZED=false
                  </code>
                  ) se encuentra bloqueada y no existe ningún modelo productivo activo (
                  <code className="px-1.5 py-0.5 rounded bg-white/80 border border-agro-warn/20 font-mono text-xs font-semibold text-agro-ink">
                    active_model: null
                  </code>
                  ). Esta vista es estrictamente informativa y no permite cambios desde la interfaz.
                </p>
              </div>
            </div>
          ) : isPaused ? (
            <div
              role="status"
              className="rounded-2xl border border-agro-error/35 bg-agro-error-bg/70 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 shadow-sm"
            >
              <div className="flex items-start gap-4 min-w-0">
                <span className="h-10 w-10 rounded-xl bg-white border border-agro-error/25 text-agro-error flex items-center justify-center shrink-0">
                  <PauseCircle className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-agro-error">
                      Publicación del modelo pausada
                    </h2>
                    <span className="font-mono text-xs px-2.5 py-0.5 rounded-full bg-white text-agro-error border border-agro-error/25 font-semibold">
                      {inventory.runtime_status}
                    </span>
                  </div>
                  <p className="text-sm text-agro-ink leading-relaxed">
                    El freno de emergencia está activo. Mientras permanezca pausado, el sistema no
                    publica diagnósticos como <strong>Completado</strong> y resuelve las nuevas
                    fotografías de forma segura como <strong>No concluyente</strong>.
                  </p>
                  {latestPolicy ? (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2.5 py-1 rounded-lg bg-white/90 border border-agro-border font-mono font-semibold text-agro-ink">
                        {latestPolicy.model_id}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-white/90 border border-agro-border font-mono text-agro-muted">
                        {formatModelVersion(latestPolicy.model_version)}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-white/90 border border-agro-border font-mono text-agro-muted">
                        política {latestPolicy.policy_version}
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>

              {canResume ? (
                <button
                  type="button"
                  onClick={() => openControlModal('resume')}
                  className="agro-btn-primary rounded-xl text-sm px-4 py-2.5 shrink-0 self-start lg:self-center whitespace-nowrap"
                >
                  <PlayCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Reanudar publicación</span>
                </button>
              ) : null}
            </div>
          ) : isAuthorizedActive ? (
            <div
              role="status"
              className="rounded-2xl border border-agro-primary/30 bg-agro-primary-soft/50 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 shadow-sm"
            >
              <div className="flex items-start gap-4 min-w-0">
                <span className="h-10 w-10 rounded-xl bg-white border border-agro-primary/20 text-agro-primary-dark flex items-center justify-center shrink-0">
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-agro-primary-dark">
                      Modelo activo autorizado
                    </h2>
                    <span className="font-mono text-xs px-2.5 py-0.5 rounded-full bg-white text-agro-primary-dark border border-agro-primary/20 font-semibold">
                      {inventory.runtime_status}
                    </span>
                  </div>
                  {inventory.active_model ? (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2.5 py-1 rounded-lg bg-white/90 border border-agro-primary/20 font-mono font-semibold text-agro-ink">
                        {inventory.active_model.model_id}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-white/90 border border-agro-primary/20 font-mono text-agro-muted">
                        {formatModelVersion(inventory.active_model.model_version)}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-white/90 border border-agro-primary/20 font-mono text-agro-muted">
                        dataset {inventory.active_model.dataset_version}
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>

              {canPause ? (
                <button
                  type="button"
                  onClick={() => openControlModal('pause')}
                  className="inline-flex items-center justify-center gap-2 min-h-touch px-4 py-2.5 rounded-xl border border-agro-error/35 bg-white text-agro-error hover:bg-agro-error hover:text-white text-sm font-semibold transition-colors shrink-0 self-start lg:self-center whitespace-nowrap"
                >
                  <PauseCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Pausar publicación</span>
                </button>
              ) : null}
            </div>
          ) : (
            <div
              role="status"
              className="rounded-2xl border border-agro-border bg-agro-surface p-5 flex items-start gap-4 shadow-sm"
            >
              <span className="h-10 w-10 rounded-xl bg-agro-bg border border-agro-border text-agro-muted flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <h2 className="text-base font-bold text-agro-ink">
                  Sin política de publicación registrada
                </h2>
                <p className="text-sm text-agro-muted">
                  El entorno permite inferencia real, pero aún no existe ninguna política validada
                  en la base de datos. Regístrala mediante el flujo técnico de despliegue.
                </p>
              </div>
            </div>
          )}

          {/* Último evento auditado del freno de emergencia */}
          {lastChange ? (
            <div className="rounded-xl bg-agro-surface border border-agro-border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-agro-muted">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <History className="h-4 w-4 text-agro-primary shrink-0" aria-hidden="true" />
                <span className="font-semibold text-agro-ink">
                  {lastChange.action === 'POLICY_RETIRED'
                    ? 'Última pausa registrada:'
                    : 'Última activación registrada:'}
                </span>
                <span className="tabular-nums">{formatDateTimeEs(lastChange.created_at)}</span>
                {lastChange.reason ? (
                  <span className="text-agro-ink">· «{lastChange.reason}»</span>
                ) : null}
              </div>
              <Link
                to="/admin/auditoria"
                className="font-semibold text-agro-primary-dark hover:underline whitespace-nowrap"
              >
                Ver en auditoría
              </Link>
            </div>
          ) : null}

          {/* Tarjetas resumen con íconos semánticos */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                  Estado del runtime
                </p>
                <span
                  className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${
                    isAuthorizedActive
                      ? 'bg-agro-primary-soft text-agro-primary'
                      : isPaused
                        ? 'bg-agro-error-bg text-agro-error'
                        : 'bg-agro-warn-bg text-agro-warn'
                  }`}
                >
                  {isAuthorizedActive ? (
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  ) : isPaused ? (
                    <PauseCircle className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
              </div>
              <div>
                <p
                  className={`font-mono text-base font-bold ${
                    isAuthorizedActive
                      ? 'text-agro-primary-dark'
                      : isPaused
                        ? 'text-agro-error'
                        : 'text-agro-warn'
                  }`}
                >
                  {inventory.runtime_status}
                </p>
                <p className="text-xs text-agro-muted mt-0.5">
                  {isAuthorizedActive
                    ? 'Compuerta habilitada y publicando diagnósticos'
                    : isPaused
                      ? 'Pausado manualmente desde el panel administrativo'
                      : 'Compuerta de inferencia cerrada por seguridad'}
                </p>
              </div>
            </article>

            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                  Modelo activo
                </p>
                <span className="h-8 w-8 rounded-xl bg-[#16291D]/10 text-[#16291D] flex items-center justify-center shrink-0">
                  <Cpu className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div>
                <p className="font-mono text-base font-bold text-agro-ink">
                  {inventory.active_model ? inventory.active_model.model_id : 'Ninguno (null)'}
                </p>
                <p className="text-xs text-agro-muted mt-0.5">
                  {inventory.active_model
                    ? `Versión ${formatModelVersion(inventory.active_model.model_version)} en servicio`
                    : isPaused && latestPolicy
                      ? `En pausa (${latestPolicy.model_id})`
                      : 'Sin artefacto productivo cargado'}
                </p>
              </div>
            </article>

            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                  Política de publicación activa
                </p>
                <span className="h-8 w-8 rounded-xl bg-agro-primary-soft/70 text-agro-primary-dark flex items-center justify-center shrink-0">
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div>
                <p
                  className={`font-mono text-base font-bold ${
                    inventory.active_policy_version ? 'text-agro-ink' : 'text-agro-muted'
                  }`}
                >
                  {inventory.active_policy_version ?? (isPaused ? 'Pausada' : 'No configurada')}
                </p>
                <p className="text-xs text-agro-muted mt-0.5">
                  {inventory.active_policy_version
                    ? 'Umbrales y reglas de publicación vigentes'
                    : isPaused && latestPolicy
                      ? `Lista para reanudar: ${latestPolicy.policy_version}`
                      : 'Se define junto con la autorización del modelo'}
                </p>
              </div>
            </article>
          </div>

          {/* Historial de versiones observadas en diagnósticos */}
          <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-agro-border flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="h-8 w-8 rounded-xl bg-agro-primary-soft text-agro-primary flex items-center justify-center shrink-0">
                  <Database className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-agro-ink">
                    Versiones históricas registradas en diagnósticos
                  </h2>
                  <p className="text-xs text-agro-muted">
                    Trazabilidad de versiones de modelo y dataset presentes en evaluaciones previas.
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-agro-bg border border-agro-border text-xs font-semibold text-agro-muted tabular-nums">
                {inventory.historical_versions.length}{' '}
                {inventory.historical_versions.length === 1 ? 'versión' : 'versiones'}
              </span>
            </div>

            {inventory.historical_versions.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-2">
                <span className="h-11 w-11 rounded-2xl bg-agro-bg border border-agro-border text-agro-muted flex items-center justify-center mx-auto">
                  <Cpu className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="text-sm font-bold text-agro-ink">
                  Sin versiones históricas registradas
                </h3>
                <p className="text-xs text-agro-muted max-w-md mx-auto leading-relaxed">
                  Todavía no existen diagnósticos completados asociados a una versión de modelo.
                  Cuando un modelo autorizado procese diagnósticos, aparecerá aquí con su conteo y
                  fecha de último uso.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-agro-border text-xs font-semibold uppercase tracking-wide text-agro-muted bg-agro-bg/40">
                      <th className="py-3.5 px-6 whitespace-nowrap">Modelo</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Versión</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Dataset</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap">Diagnósticos</th>
                      <th className="py-3.5 px-6 text-right whitespace-nowrap">Último uso</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-agro-border/70">
                    {inventory.historical_versions.map((ver) => (
                      <tr
                        key={`${ver.model_id}-${ver.model_version}-${ver.dataset_version}`}
                        className="hover:bg-agro-bg/50 transition-colors"
                      >
                        <td className="py-3.5 px-6 font-mono font-semibold text-agro-ink whitespace-nowrap">
                          {ver.model_id}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-agro-bg border border-agro-border/80 font-mono text-xs text-agro-ink">
                            {formatModelVersion(ver.model_version)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-agro-muted whitespace-nowrap">
                          {ver.dataset_version}
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold tabular-nums text-agro-ink whitespace-nowrap">
                          {ver.diagnoses_count}
                        </td>
                        <td className="py-3.5 px-6 text-right text-xs text-agro-muted whitespace-nowrap tabular-nums">
                          {formatDateTimeEs(ver.last_used_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>
        </>
      )}

      {/* Modal auditado para pausar o reanudar la publicación */}
      <AccessibleModal
        open={modalMode !== null}
        title={
          modalMode === 'pause'
            ? 'Pausar publicación del modelo'
            : 'Reanudar publicación del modelo'
        }
        onClose={closeControlModal}
      >
        <form onSubmit={handleConfirmControl} noValidate className="space-y-4 text-sm">
          {modalMode === 'pause' ? (
            <div className="rounded-xl border border-agro-error/30 bg-agro-error-bg/70 p-3.5 text-xs text-agro-ink leading-relaxed">
              <strong className="text-agro-error">Freno de emergencia:</strong> el modelo{' '}
              <span className="font-mono font-semibold">
                {inventory?.active_model?.model_id ?? latestPolicy?.model_id}
              </span>{' '}
              dejará de emitir diagnósticos como <strong>Completado</strong>. Todas las fotografías
              nuevas se resolverán de forma segura como <strong>No concluyente</strong> hasta que
              vuelvas a reanudar la publicación. Quedará registrado bajo{' '}
              <code className="font-mono font-semibold">POLICY_RETIRED</code>.
            </div>
          ) : (
            <div className="rounded-xl border border-agro-primary/30 bg-agro-primary-soft/50 p-3.5 text-xs text-agro-ink leading-relaxed">
              Se reactivará la política validada{' '}
              <span className="font-mono font-semibold">{latestPolicy?.policy_version}</span> (
              <span className="font-mono">{latestPolicy?.model_id}</span> ·{' '}
              <span className="font-mono">
                {latestPolicy ? formatModelVersion(latestPolicy.model_version) : ''}
              </span>
              ). Esta acción quedará registrada en auditoría bajo{' '}
              <code className="font-mono font-semibold">POLICY_ACTIVATED</code>.
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="model-control-reason" className="block font-semibold text-agro-ink">
              {modalMode === 'pause'
                ? 'Motivo de la pausa (obligatorio para auditoría)'
                : 'Motivo de la reanudación (obligatorio para auditoría)'}
            </label>
            <textarea
              id="model-control-reason"
              rows={3}
              maxLength={300}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (reasonError) setReasonError(null);
              }}
              placeholder={
                modalMode === 'pause'
                  ? 'Ej. Quejas de falsos positivos reportadas en campo; pausa preventiva para revisión.'
                  : 'Ej. Incidente revisado y validado; se reanuda la publicación normal del modelo.'
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-agro-border bg-agro-surface text-sm text-agro-ink placeholder:text-agro-muted focus:border-agro-primary"
              required
            />
            {reasonError ? (
              <p role="alert" className="text-xs text-agro-error font-medium">
                {reasonError}
              </p>
            ) : null}
          </div>

          <div className="flex gap-2.5 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className={
                modalMode === 'pause'
                  ? 'inline-flex items-center justify-center gap-2 min-h-touch flex-1 px-4 py-2.5 rounded-full bg-agro-error text-white hover:bg-agro-error/90 text-sm font-semibold transition-colors disabled:opacity-60'
                  : 'agro-btn-primary rounded-full flex-1'
              }
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : modalMode === 'pause' ? (
                <PauseCircle className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PlayCircle className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {submitting
                  ? 'Aplicando...'
                  : modalMode === 'pause'
                    ? 'Confirmar pausa de emergencia'
                    : 'Confirmar reanudación'}
              </span>
            </button>
            <button
              type="button"
              onClick={closeControlModal}
              disabled={submitting}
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

export default AdminModelsPage;
