import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Cpu, Lock, RefreshCw } from 'lucide-react';
import { createAdminApi } from '../../shared/api/endpoints/admin';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type { AdminModelsInventory } from '../../shared/api/types';
import { formatDateTimeEs } from '../../shared/lib/formatters';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui/StateViews';

/**
 * Vista estrictamente de solo lectura de modelos IA (/admin/modelos, pantalla 19).
 * Respeta el cierre ML v1.4.3 (REAL_INFERENCE_AUTHORIZED=false): nunca ofrece
 * botones de activación ni afirma un modelo productivo cuando active_model es null.
 */
export function AdminModelsPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const api = useMemo(() => createAdminApi(client), [client]);

  const [inventory, setInventory] = useState<AdminModelsInventory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ResolvedUserError | null>(null);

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

  return (
    <section aria-labelledby="admin-models-heading" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 id="admin-models-heading" className="text-2xl sm:text-[28px] font-bold text-agro-ink">
              Modelos de inteligencia artificial
            </h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-agro-bg border border-agro-border text-xs font-semibold text-agro-muted">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Solo lectura
            </span>
          </div>
          <p className="text-sm text-agro-muted">
            Estado real de autorización del runtime de inferencia y registro histórico de versiones
            utilizadas en diagnósticos.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadModels()}
          disabled={loading}
          className="agro-btn-secondary rounded-xl text-sm px-3.5 self-start sm:self-auto"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Actualizar</span>
        </button>
      </div>

      {loading ? (
        <LoadingState label="Consultando inventario de modelos..." />
      ) : error || !inventory ? (
        <ErrorState
          error={error ?? resolveUserError({ status: 500 }, 'generic')}
          onRetry={() => void loadModels()}
        />
      ) : (
        <>
          {/* Estado de compuerta ML */}
          {!inventory.real_inference_authorized || !inventory.active_model ? (
            <div
              role="status"
              className="rounded-2xl border border-agro-warn/40 bg-agro-warn-bg p-5 flex items-start gap-3.5"
            >
              <AlertTriangle className="h-6 w-6 text-agro-warn shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-agro-warn">
                    Inferencia real no autorizada
                  </h2>
                  <span className="font-mono text-xs px-2.5 py-0.5 rounded-full bg-white/80 text-agro-warn border border-agro-warn/30 font-semibold">
                    {inventory.runtime_status}
                  </span>
                </div>
                <p className="text-sm text-agro-ink leading-relaxed">
                  La compuerta de autorización ML (`REAL_INFERENCE_AUTHORIZED=false`) se encuentra
                  bloqueada. No existe ningún modelo productivo activo (`active_model: null`). Esta
                  vista es estrictamente informativa y no permite activar modelos desde la interfaz.
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-agro-primary/30 bg-agro-primary-soft/50 p-5 flex items-start gap-3.5">
              <CheckCircle2
                className="h-6 w-6 text-agro-primary-dark shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-agro-primary-dark">
                    Modelo activo autorizado
                  </h2>
                  <span className="font-mono text-xs px-2.5 py-0.5 rounded-full bg-white text-agro-primary-dark font-semibold">
                    {inventory.runtime_status}
                  </span>
                </div>
                <p className="text-sm text-agro-ink font-mono">
                  {inventory.active_model.model_id} · v{inventory.active_model.model_version} ·
                  dataset {inventory.active_model.dataset_version}
                </p>
              </div>
            </div>
          )}

          {/* Tarjetas resumen */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                Estado del runtime
              </p>
              <p className="font-mono text-base font-bold text-agro-ink">
                {inventory.runtime_status}
              </p>
            </article>
            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                Modelo activo
              </p>
              <p className="font-mono text-base font-bold text-agro-ink">
                {inventory.active_model ? inventory.active_model.model_id : 'Ninguno (null)'}
              </p>
            </article>
            <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-5 space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                Política de publicación activa
              </p>
              <p className="font-mono text-base font-bold text-agro-ink">
                {inventory.active_policy_version ?? 'No configurada'}
              </p>
            </article>
          </div>

          {/* Historial de versiones observadas en diagnósticos */}
          <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-agro-border flex items-center gap-2">
              <Cpu className="h-5 w-5 text-agro-primary" aria-hidden="true" />
              <h2 className="text-base font-bold text-agro-ink">
                Versiones históricas registradas en diagnósticos
              </h2>
            </div>

            {inventory.historical_versions.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="Sin versiones históricas registradas"
                  description="Todavía no existen diagnósticos completados asociados a una versión de modelo."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-agro-border text-xs font-semibold uppercase tracking-wide text-agro-muted bg-agro-bg/40">
                      <th className="py-3 px-6">Modelo</th>
                      <th className="py-3 px-4">Versión</th>
                      <th className="py-3 px-4">Dataset</th>
                      <th className="py-3 px-4 text-right">Diagnósticos</th>
                      <th className="py-3 px-6 text-right">Último uso</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-agro-border/70">
                    {inventory.historical_versions.map((ver) => (
                      <tr key={`${ver.model_id}-${ver.model_version}-${ver.dataset_version}`}>
                        <td className="py-3.5 px-6 font-mono font-semibold text-agro-ink">
                          {ver.model_id}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-agro-muted">
                          {ver.model_version}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-agro-muted">
                          {ver.dataset_version}
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold tabular-nums text-agro-ink">
                          {ver.diagnoses_count}
                        </td>
                        <td className="py-3.5 px-6 text-right text-xs text-agro-muted">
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
    </section>
  );
}

export default AdminModelsPage;
