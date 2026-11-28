import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  BookOpen,
  Cpu,
  FileText,
  Leaf,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sprout,
  X,
} from 'lucide-react';
import { z } from 'zod';
import { createAdminApi } from '../../shared/api/endpoints/admin';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type { AdminProblemItem, ClassCode, CropCode, CropItem } from '../../shared/api/types';
import { formatDateTimeEs } from '../../shared/lib/formatters';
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
  const [problemCropFilter, setProblemCropFilter] = useState<'ALL' | CropCode>('ALL');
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

  const existingCropCodes = useMemo(() => new Set(crops.map((c) => c.code)), [crops]);
  const existingProblemCodes = useMemo(() => new Set(problems.map((p) => p.code)), [problems]);

  const problemsCountByCrop = useMemo(() => {
    const counts: Record<CropCode, number> = { POTATO: 0, MAIZE: 0 };
    for (const prob of problems) {
      counts[prob.crop_code] = (counts[prob.crop_code] ?? 0) + 1;
    }
    return counts;
  }, [problems]);

  const activeCropsCount = crops.filter((c) => c.active).length;
  const activeProblemsCount = problems.filter((p) => p.active).length;
  const diseaseCount = problems.filter((p) => p.problem_type === 'DISEASE').length;
  const healthyCount = problems.length - diseaseCount;
  const modelSupportedCount = problems.filter((p) => p.model_supported).length;

  function openCropModal() {
    setCropFormError(null);
    const firstAvailable: CropCode = !existingCropCodes.has('POTATO')
      ? 'POTATO'
      : !existingCropCodes.has('MAIZE')
        ? 'MAIZE'
        : 'POTATO';
    setCropCode(firstAvailable);
    setCropName('');
    setCropActive(true);
    setCropModalOpen(true);
  }

  function openProblemModal() {
    setProblemFormError(null);
    const firstAvailable =
      V1_PROBLEM_OPTIONS.find((opt) => !existingProblemCodes.has(opt.code))?.code ??
      'POTATO_EARLY_BLIGHT';
    setProblemCode(firstAvailable);
    setProblemName('');
    setProblemActive(true);
    setProblemModalOpen(true);
  }

  const q = searchQuery.trim().toLowerCase();
  const filteredCrops = crops.filter(
    (c) => !q || c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q),
  );
  const filteredProblems = problems.filter((p) => {
    if (problemCropFilter !== 'ALL' && p.crop_code !== problemCropFilter) return false;
    if (!q) return true;
    const cropLabel = (CROP_LABELS[p.crop_code] ?? '').toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.code.toLowerCase().includes(q) ||
      p.crop_code.toLowerCase().includes(q) ||
      cropLabel.includes(q)
    );
  });

  return (
    <section aria-labelledby="admin-catalog-heading" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="space-y-1">
          <h1 id="admin-catalog-heading" className="text-2xl sm:text-[28px] font-bold text-agro-ink">
            Catálogo agrícola
          </h1>
          <p className="text-sm text-agro-muted">
            Administra los cultivos y condiciones fitosanitarias habilitadas en el sistema (papa y
            maíz).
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
            onClick={() => (activeTab === 'crops' ? openCropModal() : openProblemModal())}
            className="agro-btn-primary rounded-full text-sm"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{activeTab === 'crops' ? 'Nuevo cultivo' : 'Nueva condición'}</span>
          </button>
        </div>
      </div>

      {/* KPIs reales del catálogo */}
      {!loading && !error ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-4 sm:p-5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                Cultivos activos
              </p>
              <span className="h-8 w-8 rounded-xl bg-agro-primary-soft text-agro-primary flex items-center justify-center shrink-0">
                <Sprout className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div>
              <p className="text-3xl font-extrabold text-agro-primary tabular-nums">
                {activeCropsCount}
              </p>
              <p className="text-xs text-agro-muted mt-0.5">
                De {crops.length} {crops.length === 1 ? 'cultivo registrado' : 'cultivos registrados'}
              </p>
            </div>
          </article>

          <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-4 sm:p-5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                Condiciones activas
              </p>
              <span className="h-8 w-8 rounded-xl bg-agro-primary-soft/70 text-agro-primary-dark flex items-center justify-center shrink-0">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div>
              <p className="text-3xl font-extrabold text-agro-ink tabular-nums">
                {activeProblemsCount}
              </p>
              <p className="text-xs text-agro-muted mt-0.5">
                De {problems.length}{' '}
                {problems.length === 1 ? 'condición registrada' : 'condiciones registradas'}
              </p>
            </div>
          </article>

          <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-4 sm:p-5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                Enfermedades
              </p>
              <span className="h-8 w-8 rounded-xl bg-agro-warn-bg text-agro-warn flex items-center justify-center shrink-0">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div>
              <p className="text-3xl font-extrabold text-agro-warn tabular-nums">{diseaseCount}</p>
              <p className="text-xs text-agro-muted mt-0.5">
                {healthyCount} {healthyCount === 1 ? 'clase sana' : 'clases sanas'}
              </p>
            </div>
          </article>

          <article className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm p-4 sm:p-5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-agro-muted">
                Soporte del modelo
              </p>
              <span className="h-8 w-8 rounded-xl bg-[#16291D]/10 text-[#16291D] flex items-center justify-center shrink-0">
                <Cpu className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div>
              <p className="text-3xl font-extrabold text-agro-primary-dark tabular-nums">
                {modelSupportedCount}
              </p>
              <p className="text-xs text-agro-muted mt-0.5">
                {modelSupportedCount === 0
                  ? 'Sin clases autorizadas aún'
                  : `De ${problems.length} clases en catálogo`}
              </p>
            </div>
          </article>
        </div>
      ) : null}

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
        <div className="px-4 sm:px-6 border-b border-agro-border flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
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

          <div className="flex flex-wrap items-center gap-2.5 py-2.5 lg:py-2">
            {activeTab === 'problems' ? (
              <div
                className="inline-flex items-center gap-1 rounded-xl bg-agro-bg p-1 border border-agro-border/70"
                role="group"
                aria-label="Filtrar condiciones por cultivo"
              >
                {(
                  [
                    { value: 'ALL', label: 'Todos' },
                    { value: 'POTATO', label: 'Papa' },
                    { value: 'MAIZE', label: 'Maíz' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setProblemCropFilter(opt.value)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      problemCropFilter === opt.value
                        ? 'bg-agro-surface text-agro-primary-dark shadow-sm'
                        : 'text-agro-muted hover:text-agro-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : null}

            <div className="relative flex-1 sm:flex-none sm:w-64">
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
                className="w-full min-h-touch pl-9 pr-9 py-1.5 rounded-xl border border-agro-border bg-agro-bg/60 text-sm text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpiar búsqueda"
                  className="h-7 w-7 rounded-lg text-agro-muted hover:text-agro-ink hover:bg-agro-bg flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2 transition-colors"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>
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
                  description="Agrega Papa o Maíz al catálogo agrícola o ajusta la búsqueda."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-agro-border text-xs font-semibold uppercase tracking-wide text-agro-muted bg-agro-bg/40">
                      <th className="py-3.5 px-6 whitespace-nowrap">Cultivo</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Código</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Condiciones</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Estado</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Actualizado</th>
                      <th className="py-3.5 px-6 text-right whitespace-nowrap">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-agro-border/70 text-sm">
                    {filteredCrops.map((crop) => {
                      const count = problemsCountByCrop[crop.code] ?? 0;
                      return (
                        <tr key={crop.code} className="hover:bg-agro-bg/50 transition-colors">
                          <td className="py-3.5 px-6 whitespace-nowrap">
                            <div className="flex items-center gap-2.5">
                              <span className="h-8 w-8 rounded-lg bg-agro-primary-soft text-agro-primary flex items-center justify-center shrink-0">
                                <Leaf className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <span className="font-semibold text-agro-ink">{crop.name}</span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-agro-bg border border-agro-border/80 font-mono text-xs font-semibold text-agro-ink">
                              {crop.code}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap text-xs text-agro-muted tabular-nums">
                            <button
                              type="button"
                              onClick={() => {
                                setProblemCropFilter(crop.code);
                                setActiveTab('problems');
                              }}
                              className="font-medium text-agro-primary-dark hover:underline"
                            >
                              {count} {count === 1 ? 'condición' : 'condiciones'}
                            </button>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
                                crop.active
                                  ? 'bg-agro-primary-soft text-agro-primary-dark'
                                  : 'bg-agro-bg text-agro-muted border border-agro-border'
                              }`}
                            >
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  crop.active ? 'bg-agro-primary' : 'bg-agro-muted'
                                }`}
                                aria-hidden="true"
                              />
                              {crop.active ? 'Activo' : 'Inactivo'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-agro-muted whitespace-nowrap tabular-nums">
                            {formatDateTimeEs(crop.updated_at)}
                          </td>
                          <td className="py-3.5 px-6 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => void handleToggleCrop(crop)}
                              disabled={togglingCode === crop.code}
                              className={`agro-btn-secondary text-xs px-3.5 py-2 rounded-xl ${
                                crop.active
                                  ? 'hover:border-agro-warn/50 hover:text-agro-warn'
                                  : 'text-agro-primary-dark border-agro-primary/30 hover:bg-agro-primary-soft/50'
                              }`}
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
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : filteredProblems.length === 0 ? (
            <div className="p-4 sm:p-6">
              <EmptyState
                title="Sin condiciones registradas"
                description="Registra una de las condiciones para papa y maíz o ajusta los filtros."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-agro-border text-xs font-semibold uppercase tracking-wide text-agro-muted bg-agro-bg/40">
                    <th className="py-3.5 px-6 whitespace-nowrap">Condición</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">Código</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">Cultivo</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">Tipo</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">Soporte IA</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">Estado</th>
                    <th className="py-3.5 px-6 text-right whitespace-nowrap">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-agro-border/70 text-sm">
                  {filteredProblems.map((prob) => (
                    <tr key={prob.code} className="hover:bg-agro-bg/50 transition-colors">
                      <td className="py-3.5 px-6 font-semibold text-agro-ink">{prob.name}</td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-agro-bg border border-agro-border/80 font-mono text-[11px] font-semibold text-agro-muted">
                          {prob.code}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-agro-ink text-xs font-medium">
                        {CROP_LABELS[prob.crop_code]}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {prob.problem_type === 'HEALTHY' ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-agro-primary-soft/70 text-agro-primary-dark">
                            Sano
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-agro-warn-bg text-agro-warn">
                            Enfermedad
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {prob.model_supported ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#16291D]/10 text-[#16291D]">
                            <Cpu className="h-3 w-3" aria-hidden="true" />
                            Soportada
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-agro-bg border border-agro-border text-agro-muted">
                            Solo catálogo
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
                            prob.active
                              ? 'bg-agro-primary-soft text-agro-primary-dark'
                              : 'bg-agro-bg text-agro-muted border border-agro-border'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              prob.active ? 'bg-agro-primary' : 'bg-agro-muted'
                            }`}
                            aria-hidden="true"
                          />
                          {prob.active ? 'Activa' : 'Inactiva'}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleToggleProblem(prob)}
                          disabled={togglingCode === prob.code}
                          className={`agro-btn-secondary text-xs px-3.5 py-2 rounded-xl ${
                            prob.active
                              ? 'hover:border-agro-warn/50 hover:text-agro-warn'
                              : 'text-agro-primary-dark border-agro-primary/30 hover:bg-agro-primary-soft/50'
                          }`}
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

      {/* Acceso relacionado a recomendaciones versionadas */}
      <div className="rounded-2xl bg-agro-surface border border-agro-border/90 shadow-sm px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3">
          <span className="h-9 w-9 rounded-xl bg-agro-primary-soft text-agro-primary flex items-center justify-center shrink-0">
            <FileText className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold text-agro-ink">
              Guías y recomendaciones versionadas por condición
            </p>
            <p className="text-xs text-agro-muted">
              Cada condición activa puede tener versiones revisadas con fuentes bibliográficas en el
              módulo de recomendaciones.
            </p>
          </div>
        </div>
        <Link
          to="/admin/recomendaciones"
          className="agro-btn-secondary rounded-xl text-xs px-3.5 py-2 shrink-0 self-start sm:self-auto"
        >
          <span>Gestionar recomendaciones</span>
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {/* Modal Nuevo Cultivo */}
      <AccessibleModal
        open={cropModalOpen}
        title="Registrar cultivo"
        onClose={() => setCropModalOpen(false)}
      >
        <form onSubmit={handleCreateCrop} noValidate className="space-y-4">
          {cropFormError ? <AlertBanner variant="error" message={cropFormError} /> : null}
          {existingCropCodes.size >= 2 ? (
            <AlertBanner
              variant="info"
              message="Todos los códigos de cultivo admitidos (Papa y Maíz) ya están registrados en el catálogo."
            />
          ) : null}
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
              <option value="POTATO">
                POTATO (Papa){existingCropCodes.has('POTATO') ? ' — ya registrado' : ''}
              </option>
              <option value="MAIZE">
                MAIZE (Maíz){existingCropCodes.has('MAIZE') ? ' — ya registrado' : ''}
              </option>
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
        title="Registrar condición fitosanitaria"
        onClose={() => setProblemModalOpen(false)}
      >
        <form onSubmit={handleCreateProblem} noValidate className="space-y-4">
          {problemFormError ? <AlertBanner variant="error" message={problemFormError} /> : null}
          {existingProblemCodes.size >= V1_PROBLEM_OPTIONS.length ? (
            <AlertBanner
              variant="info"
              message="Todas las condiciones fitosanitarias admitidas ya se encuentran registradas."
            />
          ) : null}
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
                  {existingProblemCodes.has(opt.code) ? ' — ya registrada' : ''}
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
