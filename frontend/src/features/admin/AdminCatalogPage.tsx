import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BookOpen,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sprout,
} from 'lucide-react';
import { z } from 'zod';
import { createAdminApi } from '../../shared/api/endpoints/admin';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type { AdminProblemItem, ClassCode, CropCode, CropItem } from '../../shared/api/types';
import { CROP_LABELS } from '../../shared/messages/diagnosisLabels';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { AccessibleModal } from '../../shared/ui/AccessibleModal';
import { AlertBanner } from '../../shared/ui/AlertBanner';
import { EmptyState, ErrorState, LoadingState } from '../../shared/ui/StateViews';

type CatalogTab = 'crops' | 'problems';

const V1_PROBLEM_OPTIONS: { code: ClassCode; crop: CropCode; type: 'HEALTHY' | 'DISEASE'; label: string }[] = [
  { code: 'POTATO_HEALTHY', crop: 'POTATO', type: 'HEALTHY', label: 'POTATO_HEALTHY (Papa sana)' },
  { code: 'POTATO_EARLY_BLIGHT', crop: 'POTATO', type: 'DISEASE', label: 'POTATO_EARLY_BLIGHT (Tizón temprano)' },
  { code: 'POTATO_LATE_BLIGHT', crop: 'POTATO', type: 'DISEASE', label: 'POTATO_LATE_BLIGHT (Tizón tardío)' },
  { code: 'MAIZE_HEALTHY', crop: 'MAIZE', type: 'HEALTHY', label: 'MAIZE_HEALTHY (Maíz sano)' },
  { code: 'MAIZE_COMMON_RUST', crop: 'MAIZE', type: 'DISEASE', label: 'MAIZE_COMMON_RUST (Roya común)' },
  { code: 'MAIZE_LEAF_BLIGHT', crop: 'MAIZE', type: 'DISEASE', label: 'MAIZE_LEAF_BLIGHT (Tizón foliar)' },
  { code: 'MAIZE_GRAY_LEAF_SPOT', crop: 'MAIZE', type: 'DISEASE', label: 'MAIZE_GRAY_LEAF_SPOT (Mancha gris)' },
];

const cropFormSchema = z.object({
  code: z.enum(['POTATO', 'MAIZE']),
  name: z
    .string()
    .trim()
    .min(2, 'Ingresa un nombre de cultivo (mínimo 2 caracteres).')
    .max(100, 'El nombre no debe superar los 100 caracteres.'),
  active: z.boolean(),
});

const problemFormSchema = z.object({
  code: z.enum([
    'POTATO_HEALTHY',
    'POTATO_EARLY_BLIGHT',
    'POTATO_LATE_BLIGHT',
    'MAIZE_HEALTHY',
    'MAIZE_COMMON_RUST',
    'MAIZE_LEAF_BLIGHT',
    'MAIZE_GRAY_LEAF_SPOT',
  ]),
  crop_code: z.enum(['POTATO', 'MAIZE']),
  problem_type: z.enum(['HEALTHY', 'DISEASE']),
  name: z
    .string()
    .trim()
    .min(2, 'Ingresa un nombre descriptivo (mínimo 2 caracteres).')
    .max(100, 'El nombre no debe superar los 100 caracteres.'),
  active: z.boolean(),
});

export function AdminCatalogPage({ client = httpClient }: { client?: AgroHttpClient }) {
  const api = useMemo(() => createAdminApi(client), [client]);

  const [activeTab, setActiveTab] = useState<CatalogTab>('crops');
  const [crops, setCrops] = useState<CropItem[]>([]);
  const [problems, setProblems] = useState<AdminProblemItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ResolvedUserError | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ResolvedUserError | null>(null);
  const [togglingCode, setTogglingCode] = useState<string | null>(null);

  // Modal Crear cultivo
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [cropCode, setCropCode] = useState<CropCode>('POTATO');
  const [cropName, setCropName] = useState('');
  const [cropActive, setCropActive] = useState(true);
  const [cropFormError, setCropFormError] = useState<string | null>(null);
  const [cropSaving, setCropSaving] = useState(false);

  // Modal Crear problema
  const [problemModalOpen, setProblemModalOpen] = useState(false);
  const [problemCode, setProblemCode] = useState<ClassCode>('POTATO_EARLY_BLIGHT');
  const [problemName, setProblemName] = useState('');
  const [problemActive, setProblemActive] = useState(true);
  const [problemFormError, setProblemFormError] = useState<string | null>(null);
  const [problemSaving, setProblemSaving] = useState(false);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cropsRes, problemsRes] = await Promise.all([
        api.listAdminCrops(),
        api.listAdminProblems(),
      ]);
      setCrops(cropsRes.items);
      setProblems(problemsRes.items);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(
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
        setError(resolveUserError({ isNetworkError: true }, 'generic'));
      }
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  async function handleCreateCrop(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCropFormError(null);
    setActionError(null);
    setActionSuccess(null);

    const parsed = cropFormSchema.safeParse({
      code: cropCode,
      name: cropName,
      active: cropActive,
    });
    if (!parsed.success) {
      setCropFormError(parsed.error.issues[0]?.message ?? 'Datos inválidos.');
      return;
    }

    setCropSaving(true);
    try {
      const created = await api.createAdminCrop(parsed.data);
      setCrops((prev) => [...prev, created]);
      setCropModalOpen(false);
      setCropName('');
      setActionSuccess(`Cultivo ${created.name} (${created.code}) registrado correctamente.`);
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
    } finally {
      setCropSaving(false);
    }
  }

  async function handleToggleCrop(item: CropItem) {
    setTogglingCode(item.code);
    setActionError(null);
    setActionSuccess(null);
    try {
      const updated = await api.patchAdminCrop(item.code, { active: !item.active });
      setCrops((prev) => prev.map((row) => (row.code === updated.code ? updated : row)));
      setActionSuccess(
        `Cultivo ${updated.name} actualizado a ${updated.active ? 'Activo' : 'Inactivo'}.`,
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError(
          resolveUserError(
            { status: err.status, code: err.code, correlationId: err.correlationId },
            'generic',
          ),
        );
      }
    } finally {
      setTogglingCode(null);
    }
  }

  async function handleCreateProblem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblemFormError(null);
    setActionError(null);
    setActionSuccess(null);

    const preset = V1_PROBLEM_OPTIONS.find((opt) => opt.code === problemCode);
    const parsed = problemFormSchema.safeParse({
      code: problemCode,
      crop_code: preset?.crop ?? 'POTATO',
      problem_type: preset?.type ?? 'DISEASE',
      name: problemName,
      active: problemActive,
    });
    if (!parsed.success) {
      setProblemFormError(parsed.error.issues[0]?.message ?? 'Datos inválidos.');
      return;
    }

    setProblemSaving(true);
    try {
      const created = await api.createAdminProblem(parsed.data);
      setProblems((prev) => [...prev, created]);
      setProblemModalOpen(false);
      setProblemName('');
      setActionSuccess(`Condición ${created.name} (${created.code}) registrada correctamente.`);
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
    } finally {
      setProblemSaving(false);
    }
  }

  async function handleToggleProblem(item: AdminProblemItem) {
    setTogglingCode(item.code);
    setActionError(null);
    setActionSuccess(null);
    try {
      const updated = await api.patchAdminProblem(item.code, { active: !item.active });
      setProblems((prev) => prev.map((row) => (row.code === updated.code ? updated : row)));
      setActionSuccess(
        `Condición ${updated.name} actualizada a ${updated.active ? 'Activa' : 'Inactiva'}.`,
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError(
          resolveUserError(
            { status: err.status, code: err.code, correlationId: err.correlationId },
            'generic',
          ),
        );
      }
    } finally {
      setTogglingCode(null);
    }
  }

  const q = searchQuery.trim().toLowerCase();
  const filteredCrops = crops.filter(
    (c) => !q || c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q),
  );
  const filteredProblems = problems.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.code.toLowerCase().includes(q) ||
      p.crop_code.toLowerCase().includes(q),
  );

  return (
    <section aria-labelledby="admin-catalog-heading" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <h1 id="admin-catalog-heading" className="text-2xl sm:text-[28px] font-bold text-agro-ink">
            Catálogo agrícola
          </h1>
          <p className="text-sm text-agro-muted">
            Administra los cultivos y condiciones fitosanitarias permitidas en la taxonomía V1 (papa
            y maíz).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadCatalog()}
            disabled={loading}
            className="agro-btn-secondary rounded-xl text-sm px-3"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Actualizar</span>
          </button>
          <button
            type="button"
            onClick={() =>
              activeTab === 'crops' ? setCropModalOpen(true) : setProblemModalOpen(true)
            }
            className="agro-btn-primary rounded-full text-sm"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{activeTab === 'crops' ? 'Nuevo cultivo' : 'Nueva condición'}</span>
          </button>
        </div>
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

      <div className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm overflow-hidden">
        <div className="px-4 sm:px-6 border-b border-agro-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div role="tablist" aria-label="Secciones del catálogo" className="flex items-center gap-6">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'crops'}
              onClick={() => setActiveTab('crops')}
              className={`relative py-3.5 min-h-touch inline-flex items-center gap-2 text-sm font-semibold ${
                activeTab === 'crops' ? 'text-agro-primary-dark' : 'text-agro-muted hover:text-agro-ink'
              }`}
            >
              <Sprout className="h-4 w-4" aria-hidden="true" />
              <span>Cultivos ({crops.length})</span>
              {activeTab === 'crops' ? (
                <span className="absolute bottom-0 inset-x-0 h-[3px] rounded-t-full bg-agro-primary" />
              ) : null}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'problems'}
              onClick={() => setActiveTab('problems')}
              className={`relative py-3.5 min-h-touch inline-flex items-center gap-2 text-sm font-semibold ${
                activeTab === 'problems'
                  ? 'text-agro-primary-dark'
                  : 'text-agro-muted hover:text-agro-ink'
              }`}
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              <span>Condiciones ({problems.length})</span>
              {activeTab === 'problems' ? (
                <span className="absolute bottom-0 inset-x-0 h-[3px] rounded-t-full bg-agro-primary" />
              ) : null}
            </button>
          </div>

          <div className="relative py-2 sm:w-64">
            <Search
              className="h-4 w-4 text-agro-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="catalog-search" className="sr-only">
              Buscar en catálogo
            </label>
            <input
              id="catalog-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar código o nombre..."
              className="w-full min-h-touch pl-9 pr-3 py-1.5 rounded-xl border border-agro-border bg-agro-bg/60 text-sm text-agro-ink"
            />
          </div>
        </div>

        <div className="p-4 sm:p-0">
          {loading ? (
            <div className="p-4 sm:p-6">
              <LoadingState label="Cargando catálogo agrícola..." />
            </div>
          ) : error ? (
            <div className="p-4 sm:p-6">
              <ErrorState error={error} onRetry={() => void loadCatalog()} />
            </div>
          ) : activeTab === 'crops' ? (
            filteredCrops.length === 0 ? (
              <div className="p-4 sm:p-6">
                <EmptyState
                  title="Sin cultivos registrados"
                  description="Agrega Papa (POTATO) o Maíz (MAIZE) según la taxonomía V1."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-agro-border text-xs font-semibold uppercase tracking-wide text-agro-muted bg-agro-bg/40">
                      <th className="py-3.5 px-6">Código</th>
                      <th className="py-3.5 px-4">Nombre</th>
                      <th className="py-3.5 px-4">Estado</th>
                      <th className="py-3.5 px-6 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-agro-border/70 text-sm">
                    {filteredCrops.map((crop) => (
                      <tr key={crop.code} className="hover:bg-agro-bg/50">
                        <td className="py-3.5 px-6 font-mono font-semibold text-agro-ink">
                          {crop.code}
                        </td>
                        <td className="py-3.5 px-4 font-medium text-agro-ink">{crop.name}</td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              crop.active
                                ? 'bg-agro-primary-soft text-agro-primary-dark'
                                : 'bg-agro-bg text-agro-muted border border-agro-border'
                            }`}
                          >
                            {crop.active ? 'Activo' : 'Inactivo'}
                          </span>
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <button
                            type="button"
                            onClick={() => void handleToggleCrop(crop)}
                            disabled={togglingCode === crop.code}
                            className="agro-btn-secondary text-xs px-3.5 py-2 rounded-xl"
                          >
                            {togglingCode === crop.code ? (
                              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            ) : crop.active ? (
                              'Desactivar'
                            ) : (
                              'Activar'
                            )}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : filteredProblems.length === 0 ? (
            <div className="p-4 sm:p-6">
              <EmptyState
                title="Sin condiciones registradas"
                description="Registra una de las siete condiciones candidatas para papa y maíz."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-agro-border text-xs font-semibold uppercase tracking-wide text-agro-muted bg-agro-bg/40">
                    <th className="py-3.5 px-6">Código</th>
                    <th className="py-3.5 px-4">Nombre</th>
                    <th className="py-3.5 px-4">Cultivo</th>
                    <th className="py-3.5 px-4">Tipo</th>
                    <th className="py-3.5 px-4">Estado</th>
                    <th className="py-3.5 px-6 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-agro-border/70 text-sm">
                  {filteredProblems.map((prob) => (
                    <tr key={prob.code} className="hover:bg-agro-bg/50">
                      <td className="py-3.5 px-6 font-mono text-xs font-semibold text-agro-ink">
                        {prob.code}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-agro-ink">{prob.name}</td>
                      <td className="py-3.5 px-4 text-agro-muted">{CROP_LABELS[prob.crop_code]}</td>
                      <td className="py-3.5 px-4 text-xs text-agro-muted">
                        {prob.problem_type === 'HEALTHY' ? 'Sano' : 'Enfermedad'}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            prob.active
                              ? 'bg-agro-primary-soft text-agro-primary-dark'
                              : 'bg-agro-bg text-agro-muted border border-agro-border'
                          }`}
                        >
                          {prob.active ? 'Activa' : 'Inactiva'}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <button
                          type="button"
                          onClick={() => void handleToggleProblem(prob)}
                          disabled={togglingCode === prob.code}
                          className="agro-btn-secondary text-xs px-3.5 py-2 rounded-xl"
                        >
                          {togglingCode === prob.code ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          ) : prob.active ? (
                            'Desactivar'
                          ) : (
                            'Activar'
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Modal Nuevo Cultivo */}
      <AccessibleModal
        open={cropModalOpen}
        title="Registrar cultivo V1"
        onClose={() => setCropModalOpen(false)}
      >
        <form onSubmit={handleCreateCrop} noValidate className="space-y-4">
          {cropFormError ? <AlertBanner variant="error" message={cropFormError} /> : null}
          <div className="space-y-1.5">
            <label htmlFor="crop-code" className="block text-sm font-semibold text-agro-ink">
              Código de cultivo
            </label>
            <select
              id="crop-code"
              value={cropCode}
              onChange={(e) => setCropCode(e.target.value as CropCode)}
              className="agro-input"
            >
              <option value="POTATO">POTATO (Papa)</option>
              <option value="MAIZE">MAIZE (Maíz)</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="crop-name" className="block text-sm font-semibold text-agro-ink">
              Nombre visible
            </label>
            <input
              id="crop-name"
              type="text"
              maxLength={100}
              value={cropName}
              onChange={(e) => setCropName(e.target.value)}
              placeholder="Ej. Papa"
              className="agro-input"
              required
            />
          </div>
          <label className="flex items-center gap-2.5 text-sm text-agro-ink cursor-pointer">
            <input
              type="checkbox"
              checked={cropActive}
              onChange={(e) => setCropActive(e.target.checked)}
              className="h-5 w-5 rounded border-agro-border text-agro-primary"
            />
            <span>Activo en catálogo público</span>
          </label>
          <div className="flex gap-2.5 pt-2">
            <button type="submit" disabled={cropSaving} className="agro-btn-primary rounded-full flex-1">
              {cropSaving ? 'Guardando...' : 'Guardar cultivo'}
            </button>
            <button
              type="button"
              onClick={() => setCropModalOpen(false)}
              className="agro-btn-secondary rounded-full"
            >
              Cancelar
            </button>
          </div>
        </form>
      </AccessibleModal>

      {/* Modal Nueva Condición */}
      <AccessibleModal
        open={problemModalOpen}
        title="Registrar condición fitosanitaria V1"
        onClose={() => setProblemModalOpen(false)}
      >
        <form onSubmit={handleCreateProblem} noValidate className="space-y-4">
          {problemFormError ? <AlertBanner variant="error" message={problemFormError} /> : null}
          <div className="space-y-1.5">
            <label htmlFor="problem-code" className="block text-sm font-semibold text-agro-ink">
              Código de condición
            </label>
            <select
              id="problem-code"
              value={problemCode}
              onChange={(e) => setProblemCode(e.target.value as ClassCode)}
              className="agro-input"
            >
              {V1_PROBLEM_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="problem-name" className="block text-sm font-semibold text-agro-ink">
              Nombre descriptivo
            </label>
            <input
              id="problem-name"
              type="text"
              maxLength={100}
              value={problemName}
              onChange={(e) => setProblemName(e.target.value)}
              placeholder="Ej. Tizón temprano en papa"
              className="agro-input"
              required
            />
          </div>
          <label className="flex items-center gap-2.5 text-sm text-agro-ink cursor-pointer">
            <input
              type="checkbox"
              checked={problemActive}
              onChange={(e) => setProblemActive(e.target.checked)}
              className="h-5 w-5 rounded border-agro-border text-agro-primary"
            />
            <span>Activa en catálogo</span>
          </label>
          <div className="flex gap-2.5 pt-2">
            <button
              type="submit"
              disabled={problemSaving}
              className="agro-btn-primary rounded-full flex-1"
            >
              {problemSaving ? 'Guardando...' : 'Guardar condición'}
            </button>
            <button
              type="button"
              onClick={() => setProblemModalOpen(false)}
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

export default AdminCatalogPage;
