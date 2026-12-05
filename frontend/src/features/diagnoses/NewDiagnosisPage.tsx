import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  Clock,
  CloudOff,
  ImagePlus,
  Loader2,
  Lock,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Sprout,
  Sun,
  SwitchCamera,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import heroPotatoField from '../../assets/hero-potato-field.webp';
import { useAuth } from '../../app/providers/AuthProvider';
import { createDiagnosesApi } from '../../shared/api/endpoints/diagnoses';
import { ApiClientError, httpClient, type AgroHttpClient } from '../../shared/api/httpClient';
import type { CropCode, CropItem } from '../../shared/api/types';
import { createUuid } from '../../shared/lib/correlation';
import {
  ImageValidationError,
  optimizeImageFile,
  type OptimizedImageResult,
  type OptimizeImageOptions,
} from '../../shared/lib/imageOptimizer';
import {
  offlineDiagnosisQueue,
  type OfflineDiagnosisQueue,
  type PendingDiagnosisUpload,
} from '../../shared/lib/offlineQueue';
import { resolveUserError, type ResolvedUserError } from '../../shared/messages/errorCatalog';
import { AccessibleModal } from '../../shared/ui/AccessibleModal';
import { AlertBanner } from '../../shared/ui/AlertBanner';

type SelectedCropOption = 'AUTO' | CropCode;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatRemainingHours(expiresAt: number): string {
  const remainingMs = Math.max(0, expiresAt - Date.now());
  const hours = Math.ceil(remainingMs / (60 * 60 * 1000));
  if (hours <= 1) return 'Expira en menos de 1 h';
  return `Expira en ~${hours} h`;
}

export function NewDiagnosisPage({
  client = httpClient,
  queue = offlineDiagnosisQueue,
  optimizeOptions,
}: {
  client?: AgroHttpClient;
  queue?: OfflineDiagnosisQueue;
  optimizeOptions?: OptimizeImageOptions;
}) {
  const { user } = useAuth();
  const api = useMemo(() => createDiagnosesApi(client), [client]);
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const isMountedRef = useRef(true);

  const [crops, setCrops] = useState<CropItem[]>([]);
  const [cropsLoading, setCropsLoading] = useState(true);
  const [selectedCrop, setSelectedCrop] = useState<SelectedCropOption>('AUTO');
  const [notes, setNotes] = useState('');

  const [optimized, setOptimized] = useState<OptimizedImageResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Cámara en vivo (WebRTC getUserMedia)
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [canSwitchCamera, setCanSwitchCamera] = useState(false);
  const [cameraStreamVersion, setCameraStreamVersion] = useState(0);

  const [processingImage, setProcessingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<ResolvedUserError | null>(null);

  // Cola local consentida (IndexedDB)
  const [pendingItems, setPendingItems] = useState<PendingDiagnosisUpload[]>([]);
  const [purgedExpiredCount, setPurgedExpiredCount] = useState(0);
  const [offlineModalOpen, setOfflineModalOpen] = useState(false);
  const [savingOffline, setSavingOffline] = useState(false);
  const [retryingKey, setRetryingKey] = useState<string | null>(null);
  const [queueNotice, setQueueNotice] = useState<string | null>(null);

  const refreshPendingQueue = useCallback(async () => {
    if (!user?.id) return;
    try {
      const result = await queue.listForOwner(user.id);
      setPendingItems(result.items);
      if (result.purgedExpiredCount > 0) {
        setPurgedExpiredCount(result.purgedExpiredCount);
      }
    } catch {
      setPendingItems([]);
    }
  }, [queue, user?.id]);

  useEffect(() => {
    let active = true;
    setCropsLoading(true);
    api
      .listCrops()
      .then((res) => {
        if (active) setCrops(res.items);
      })
      .catch(() => {
        if (active) setCrops([]);
      })
      .finally(() => {
        if (active) setCropsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api]);

  useEffect(() => {
    void refreshPendingQueue();
  }, [refreshPendingQueue]);

  const stopCamera = useCallback(() => {
    const stream = cameraStreamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraStarting(false);
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      const stream = cameraStreamRef.current;
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
        cameraStreamRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    const stream = cameraStreamRef.current;
    if (cameraActive && video && stream) {
      video.srcObject = stream;
      if (typeof video.play === 'function') {
        const playResult = video.play();
        if (playResult && typeof playResult.catch === 'function') {
          void playResult.catch(() => {});
        }
      }
    }
  }, [cameraActive, cameraStreamVersion]);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const clearSelection = useCallback(() => {
    setOptimized(null);
    setIdempotencyKey(null);
    setValidationError(null);
    setSubmitError(null);
    setCameraError(null);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  const startCamera = useCallback(
    async (preferredFacing: 'environment' | 'user' = facingMode) => {
      setCameraError(null);
      setValidationError(null);
      setSubmitError(null);
      setQueueNotice(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setCameraError(
          typeof window !== 'undefined' && window.isSecureContext === false
            ? 'El acceso en vivo a la cámara requiere HTTPS o localhost. Puedes subir una fotografía desde tus archivos.'
            : 'Este navegador no permite activar la cámara en vivo. Puedes subir una fotografía desde tus archivos.',
        );
        return;
      }

      stopCamera();
      setCameraStarting(true);

      let stream: MediaStream | null = null;
      try {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: preferredFacing },
              width: { ideal: 1600 },
              height: { ideal: 1200 },
            },
            audio: false,
          });
        } catch (firstErr) {
          const errName = firstErr instanceof Error ? firstErr.name : '';
          if (errName === 'OverconstrainedError' || errName === 'ConstraintNotSatisfiedError') {
            stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          } else {
            throw firstErr;
          }
        }

        if (!isMountedRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        cameraStreamRef.current = stream;
        setFacingMode(preferredFacing);
        setCameraActive(true);
        setCameraStreamVersion((v) => v + 1);

        if (typeof navigator.mediaDevices.enumerateDevices === 'function') {
          try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const videoInputs = devices.filter((device) => device.kind === 'videoinput');
            if (isMountedRef.current) {
              setCanSwitchCamera(videoInputs.length > 1);
            }
          } catch {
            // Ignorar si enumerateDevices no está permitido
          }
        }
      } catch (err) {
        if (!isMountedRef.current) return;
        const errName = err instanceof Error ? err.name : '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          setCameraError(
            'Permiso de cámara denegado. Habilita el acceso a la cámara en tu navegador o sube una fotografía desde tus archivos.',
          );
        } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
          setCameraError(
            'No se detectó ninguna cámara disponible en este dispositivo. Puedes subir una fotografía desde tus archivos.',
          );
        } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
          setCameraError(
            'La cámara está siendo usada por otra aplicación. Ciérrala e intenta nuevamente o sube una fotografía desde tus archivos.',
          );
        } else {
          setCameraError(
            'No pudimos activar la cámara en este momento. Puedes subir una fotografía desde tus archivos.',
          );
        }
      } finally {
        if (isMountedRef.current) {
          setCameraStarting(false);
        }
      }
    },
    [facingMode, stopCamera],
  );

  async function handleFileSelected(file: File | null) {
    if (!file) return;
    stopCamera();
    setCameraError(null);
    setValidationError(null);
    setSubmitError(null);
    setQueueNotice(null);
    setProcessingImage(true);

    try {
      const result = await optimizeImageFile(file, optimizeOptions);
      setOptimized(result);
      // Nueva fotografía => nueva intención => nueva Idempotency-Key UUID
      setIdempotencyKey(createUuid());
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return typeof URL.createObjectURL === 'function' ? URL.createObjectURL(result.file) : null;
      });
    } catch (err) {
      clearSelection();
      if (err instanceof ImageValidationError) {
        setValidationError(err.message);
      } else {
        setValidationError(
          'La imagen no es válida. Usa una foto JPG, PNG o WebP de hasta 10 MB.',
        );
      }
    } finally {
      setProcessingImage(false);
    }
  }

  function handleFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    void handleFileSelected(file);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0] ?? null;
    void handleFileSelected(file);
  }

  async function handleCapturePhoto() {
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) {
      setCameraError('La cámara aún está enfocando. Espera un instante e intenta capturar de nuevo.');
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setCameraError('No pudimos capturar la imagen desde la cámara. Intenta subir una fotografía.');
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), 'image/jpeg', 0.92);
    });
    if (!blob) {
      setCameraError('No pudimos generar la fotografía desde la cámara. Intenta nuevamente.');
      return;
    }

    const capturedFile = new File([blob], `captura-hoja-${Date.now()}.jpg`, {
      type: 'image/jpeg',
    });
    stopCamera();
    await handleFileSelected(capturedFile);
  }

  async function handleSubmit() {
    if (!optimized || submitting) return;
    const key = idempotencyKey ?? createUuid();
    if (!idempotencyKey) {
      setIdempotencyKey(key);
    }

    setSubmitting(true);
    setSubmitError(null);
    setQueueNotice(null);

    try {
      const accepted = await api.createDiagnosis({
        file: optimized.file,
        fileName: optimized.file.name,
        idempotencyKey: key,
        identifiedCrop: selectedCrop === 'POTATO' ? 'POTATO' : null,
      });
      navigate(`/diagnosticos/${encodeURIComponent(accepted.id)}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        const resolved = resolveUserError(
          {
            status: err.status,
            code: err.code,
            correlationId: err.correlationId,
            retryAfterSeconds: err.retryAfterSeconds,
            isNetworkError: err.isNetworkError,
          },
          'diagnosis_upload',
        );
        setSubmitError(resolved);
        if (err.isNetworkError || err.status === 0) {
          setOfflineModalOpen(true);
        }
      } else {
        setSubmitError(resolveUserError({ isNetworkError: true }, 'diagnosis_upload'));
        setOfflineModalOpen(true);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConsentOfflineSave() {
    if (!optimized || !user?.id || !idempotencyKey) {
      setOfflineModalOpen(false);
      return;
    }
    setSavingOffline(true);
    try {
      await queue.saveConsentedUpload({
        userConsented: true,
        ownerUserId: user.id,
        idempotencyKey,
        cropCode: selectedCrop === 'AUTO' ? null : selectedCrop,
        notes: notes.trim(),
        imageBlob: optimized.file,
        fileName: optimized.file.name,
        mimeType: optimized.mimeType,
      });
      setOfflineModalOpen(false);
      clearSelection();
      setNotes('');
      setQueueNotice(
        'Fotografía guardada temporalmente en este dispositivo. Podrás reintentar el envío aquí con su misma clave idempotente.',
      );
      await refreshPendingQueue();
    } catch {
      setOfflineModalOpen(false);
      setSubmitError(
        resolveUserError(
          { isNetworkError: false, status: 500 },
          'diagnosis_upload',
        ),
      );
    } finally {
      setSavingOffline(false);
    }
  }

  async function handleRetryPending(item: PendingDiagnosisUpload) {
    setRetryingKey(item.idempotencyKey);
    setSubmitError(null);
    setQueueNotice(null);

    try {
      const accepted = await api.createDiagnosis({
        file: item.imageBlob,
        fileName: item.fileName,
        idempotencyKey: item.idempotencyKey,
        identifiedCrop: item.cropCode === 'POTATO' ? 'POTATO' : null,
      });
      await queue.remove(item.idempotencyKey);
      await refreshPendingQueue();
      navigate(`/diagnosticos/${encodeURIComponent(accepted.id)}`, { replace: true });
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
            'diagnosis_upload',
          ),
        );
      } else {
        setSubmitError(resolveUserError({ isNetworkError: true }, 'diagnosis_upload'));
      }
    } finally {
      setRetryingKey(null);
    }
  }

  async function handleDiscardPending(item: PendingDiagnosisUpload) {
    await queue.remove(item.idempotencyKey);
    await refreshPendingQueue();
    setQueueNotice('Se descartó la fotografía pendiente de este dispositivo.');
  }

  return (
    <section aria-labelledby="new-diagnosis-heading" className="space-y-6">
      {/* Cabecera fotográfica de campo coherente con /inicio */}
      <div className="relative overflow-hidden rounded-[24px] bg-[#13261A] text-white border border-[#2A4E36] shadow-md px-6 py-5 sm:px-7 sm:py-6">
        <img
          src={heroPotatoField}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-40 scale-[1.02]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0F2216]/95 via-[#132B1C]/88 to-[#163320]/62"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -bottom-10 h-40 w-40 rounded-full bg-[#F2C96B]/15 blur-3xl"
        />

        <div className="relative z-10 flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <Link
                to="/inicio"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C8F0D2] hover:text-white transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Volver al inicio</span>
              </Link>
              <span className="text-white/30" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9CE3AE]">
                <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cultivo de papa</span>
              </span>
            </div>
            <h1
              id="new-diagnosis-heading"
              className="text-2xl sm:text-[30px] font-bold tracking-tight text-white leading-tight"
            >
              Nuevo diagnóstico
            </h1>
            <p className="text-sm text-white/80 max-w-xl">
              Captura o sube una fotografía nítida de una hoja de papa para iniciar la evaluación y
              recibir orientación revisada.
            </p>
          </div>

          {/* Indicador compacto de avance del envío en vidrio esmerilado */}
          <div
            aria-live="polite"
            className="inline-flex items-center gap-2 self-start md:self-end rounded-full bg-black/30 backdrop-blur-md border border-white/15 px-4 py-2 text-xs font-semibold shadow-sm"
          >
            <span
              className={`inline-flex items-center gap-1.5 ${
                optimized ? 'text-[#9CE3AE]' : 'text-white'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  optimized ? 'bg-[#66BB6A]' : 'bg-[#F6D379]'
                }`}
                aria-hidden="true"
              />
              {optimized ? 'Foto lista' : '1. Elegir foto'}
            </span>
            <span className="text-white/30" aria-hidden="true">
              →
            </span>
            <span className={optimized ? 'text-white' : 'text-white/60'}>
              2. Enviar análisis
            </span>
          </div>
        </div>
      </div>

      {purgedExpiredCount > 0 ? (
        <AlertBanner
          variant="warning"
          title="Envíos locales vencidos eliminados"
          message={`Se eliminaron automáticamente ${purgedExpiredCount} ${
            purgedExpiredCount === 1 ? 'fotografía guardada' : 'fotografías guardadas'
          } con más de 24 horas de antigüedad. Si aún la necesitas, vuelve a seleccionarla.`}
        />
      ) : null}

      {queueNotice ? <AlertBanner variant="success" message={queueNotice} /> : null}

      {cameraError ? (
        <AlertBanner variant="warning" title="Cámara no disponible" message={cameraError} />
      ) : null}

      {validationError ? (
        <AlertBanner variant="error" title="Imagen no válida" message={validationError} />
      ) : null}

      {submitError ? (
        <AlertBanner
          variant="error"
          title={submitError.title}
          message={submitError.message}
          correlationId={submitError.correlationId}
        />
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Columna principal (7 cols) — Visor de hoja de campo */}
        <div className="lg:col-span-7 rounded-[24px] bg-agro-surface border border-agro-border/90 shadow-sm p-5 sm:p-6 space-y-6">
          {/* Visor / zona de carga */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`relative rounded-[20px] min-h-[290px] sm:min-h-[340px] flex flex-col items-center justify-center p-6 overflow-hidden transition-all border-2 ${
              optimized && previewUrl
                ? 'border-agro-primary/40 bg-gradient-to-br from-[#122419] via-[#172E20] to-[#0F1E15]'
                : isDragging
                  ? 'border-agro-primary bg-agro-primary-soft/80 shadow-inner'
                  : 'border-dashed border-agro-primary/35 bg-gradient-to-br from-[#EDF6EE] via-[#F5FAF5] to-[#E4F1E6]'
            }`}
          >
            {!(optimized && previewUrl) ? (
              <>
                <div
                  aria-hidden="true"
                  className="agro-grid-light pointer-events-none absolute inset-0 opacity-60"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-12 -right-12 h-40 w-40 rounded-full bg-[#F6D379]/25 blur-3xl"
                />
              </>
            ) : null}
            {/* Esquinas del visor fotográfico con contraste visible */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-4 sm:inset-5 flex flex-col justify-between"
            >
              <div className="flex justify-between">
                <span
                  className={`h-7 w-7 border-t-[3px] border-l-[3px] rounded-tl-xl transition-colors ${
                    optimized && previewUrl
                      ? 'border-[#9CE3AE]/60'
                      : isDragging
                        ? 'border-agro-primary'
                        : 'border-agro-primary/45'
                  }`}
                />
                <span
                  className={`h-7 w-7 border-t-[3px] border-r-[3px] rounded-tr-xl transition-colors ${
                    optimized && previewUrl
                      ? 'border-[#9CE3AE]/60'
                      : isDragging
                        ? 'border-agro-primary'
                        : 'border-agro-primary/45'
                  }`}
                />
              </div>
              <div className="flex justify-between">
                <span
                  className={`h-7 w-7 border-b-[3px] border-l-[3px] rounded-bl-xl transition-colors ${
                    optimized && previewUrl
                      ? 'border-[#9CE3AE]/60'
                      : isDragging
                        ? 'border-agro-primary'
                        : 'border-agro-primary/45'
                  }`}
                />
                <span
                  className={`h-7 w-7 border-b-[3px] border-r-[3px] rounded-br-xl transition-colors ${
                    optimized && previewUrl
                      ? 'border-[#9CE3AE]/60'
                      : isDragging
                        ? 'border-agro-primary'
                        : 'border-agro-primary/45'
                  }`}
                />
              </div>
            </div>

            <input
              ref={fileInputRef}
              id="diagnosis-image-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileInputChange}
              className="sr-only"
            />

            {cameraActive ? (
              <div className="relative z-10 w-full flex flex-col items-center gap-4">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  aria-label="Vista previa de cámara en vivo"
                  className="w-full max-h-[300px] sm:max-h-[340px] rounded-2xl object-cover bg-black shadow-md"
                />
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleCapturePhoto()}
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-2.5 rounded-full bg-agro-primary hover:bg-agro-primary-dark text-white font-semibold text-sm shadow-sm transition-colors"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>Tomar foto</span>
                  </button>
                  {canSwitchCamera ? (
                    <button
                      type="button"
                      onClick={() =>
                        void startCamera(facingMode === 'environment' ? 'user' : 'environment')
                      }
                      className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-2.5 rounded-full bg-agro-surface hover:bg-agro-bg text-agro-ink border border-agro-border font-semibold text-sm shadow-sm transition-colors"
                    >
                      <SwitchCamera className="h-4 w-4" aria-hidden="true" />
                      <span>Cambiar cámara</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 py-2.5 rounded-full bg-agro-surface hover:bg-agro-bg text-agro-muted border border-agro-border font-semibold text-sm shadow-sm transition-colors"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    <span>Cancelar</span>
                  </button>
                </div>
              </div>
            ) : optimized && previewUrl ? (
              <div className="relative z-10 w-full flex flex-col items-center gap-4">
                <img
                  src={previewUrl}
                  alt="Vista previa de la fotografía seleccionada"
                  className="max-h-[260px] sm:max-h-[300px] w-auto max-w-full rounded-2xl object-contain shadow-lg ring-1 ring-white/15 bg-black/25"
                />
                <div
                  role="status"
                  aria-live="polite"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/95 border border-white/40 shadow-md text-xs sm:text-sm font-semibold text-agro-ink"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-agro-primary" aria-hidden="true" />
                      <span>Enviando fotografía al servidor...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4 text-agro-primary" aria-hidden="true" />
                      <span>
                        Lista · {formatFileSize(optimized.optimizedSizeBytes)} · {optimized.width}×
                        {optimized.height} px
                        {optimized.wasResized ? ' (optimizada)' : ''}
                      </span>
                    </>
                  )}
                </div>
              </div>
            ) : processingImage ? (
              <div
                role="status"
                aria-live="polite"
                className="relative z-10 inline-flex items-center gap-2.5 px-5 py-3 rounded-full bg-white/95 shadow-md text-sm font-semibold text-agro-ink"
              >
                <Loader2 className="h-5 w-5 animate-spin text-agro-primary" aria-hidden="true" />
                <span>Validando y optimizando fotografía...</span>
              </div>
            ) : (
              <div className="relative z-10 text-center max-w-md space-y-4">
                <div className="mx-auto h-14 w-14 rounded-2xl bg-gradient-to-br from-[#16291D] to-[#2E7D32] shadow-md text-white flex items-center justify-center">
                  <ScanLine className="h-7 w-7" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <p className="text-lg font-bold text-agro-ink">
                    Enfoca una hoja de papa
                  </p>
                  <p className="text-xs sm:text-sm text-agro-muted leading-relaxed">
                    Arrastra tu imagen aquí, abre la cámara en vivo o súbela desde tu galería para
                    analizarla al instante.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => void startCamera(facingMode)}
                    disabled={cameraStarting}
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 rounded-full bg-agro-primary hover:bg-agro-primary-dark text-white font-semibold text-sm shadow-sm transition-colors disabled:opacity-60"
                  >
                    {cameraStarting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Activando cámara...</span>
                      </>
                    ) : (
                      <>
                        <Camera className="h-4 w-4" aria-hidden="true" />
                        <span>Usar cámara</span>
                      </>
                    )}
                  </button>
                  <label
                    htmlFor="diagnosis-image-input"
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 rounded-full bg-white hover:bg-agro-bg text-agro-primary-dark border border-agro-primary/25 font-semibold text-sm shadow-sm cursor-pointer transition-colors"
                  >
                    <ImagePlus className="h-4 w-4" aria-hidden="true" />
                    <span>Subir fotografía</span>
                  </label>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1 text-[11px] font-semibold text-agro-muted">
                  <span className="px-2.5 py-0.5 rounded-full bg-white/80 border border-agro-border/80">
                    JPG / PNG / WebP
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-white/80 border border-agro-border/80">
                    Hasta 10 MB
                  </span>
                </div>
              </div>
            )}
          </div>

          {optimized ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-agro-muted px-1">
              <span className="truncate max-w-sm" title={optimized.file.name}>
                Archivo seleccionado:{' '}
                <strong className="text-agro-ink">{optimized.file.name}</strong>
              </span>
              <span>{formatFileSize(optimized.optimizedSizeBytes)}</span>
            </div>
          ) : null}

          {/* Selector visual de cultivo (cargado desde GET /api/v1/crops) */}
          <fieldset className="space-y-2.5">
            <legend className="text-sm font-semibold text-agro-ink">
              Cultivo de referencia (opcional)
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setSelectedCrop('AUTO')}
                aria-pressed={selectedCrop === 'AUTO'}
                className={`min-h-[54px] px-4 py-2.5 rounded-xl border text-left transition-colors flex items-center justify-between gap-2 ${
                  selectedCrop === 'AUTO'
                    ? 'border-agro-primary bg-agro-primary-soft text-agro-primary-dark font-semibold shadow-sm'
                    : 'border-agro-border bg-agro-surface text-agro-ink hover:bg-agro-bg'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-sm">Automático</span>
                    <span className="block text-xs opacity-80">Recomendado</span>
                  </span>
                </span>
                {selectedCrop === 'AUTO' ? (
                  <CheckCircle2 className="h-4 w-4 text-agro-primary shrink-0" aria-hidden="true" />
                ) : null}
              </button>

              {cropsLoading ? (
                <div className="sm:col-span-2 min-h-[52px] px-4 py-2.5 rounded-xl border border-agro-border bg-agro-bg/60 flex items-center gap-2 text-xs text-agro-muted">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Consultando cultivos activos...</span>
                </div>
              ) : (
                (() => {
                  const potatoCrop = crops.find((crop) => crop.code === 'POTATO') ?? {
                    code: 'POTATO' as CropCode,
                    name: 'Papa',
                    active: true,
                    created_at: '',
                    updated_at: '',
                  };
                  const upcomingCrops = crops.filter((crop) => crop.code !== 'POTATO');
                  const displayUpcoming =
                    upcomingCrops.length > 0
                      ? upcomingCrops
                      : [
                          {
                            code: 'MAIZE' as CropCode,
                            name: 'Maíz',
                            active: false,
                            created_at: '',
                            updated_at: '',
                          },
                        ];

                  return (
                    <>
                      <button
                        key={potatoCrop.code}
                        type="button"
                        onClick={() => setSelectedCrop('POTATO')}
                        aria-pressed={selectedCrop === 'POTATO'}
                        className={`min-h-[54px] px-4 py-2.5 rounded-xl border text-left transition-colors flex items-center justify-between gap-2 ${
                          selectedCrop === 'POTATO'
                            ? 'border-agro-primary bg-agro-primary-soft text-agro-primary-dark font-semibold shadow-sm'
                            : 'border-agro-border bg-agro-surface text-agro-ink hover:bg-agro-bg'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Sprout className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span className="min-w-0">
                            <span className="block text-sm">{potatoCrop.name}</span>
                            <span className="block text-xs opacity-80">Cultivo activo</span>
                          </span>
                        </span>
                        {selectedCrop === 'POTATO' ? (
                          <CheckCircle2
                            className="h-4 w-4 text-agro-primary shrink-0"
                            aria-hidden="true"
                          />
                        ) : null}
                      </button>

                      {displayUpcoming.map((crop) => (
                        <button
                          key={crop.code}
                          type="button"
                          disabled
                          aria-disabled="true"
                          title="Disponible en futuras ampliaciones del modelo"
                          className="min-h-[52px] px-4 py-2.5 rounded-xl border border-dashed border-agro-border/80 bg-agro-bg/50 text-agro-muted text-left flex items-center gap-2.5 opacity-75 cursor-not-allowed"
                        >
                          <Sprout className="h-4 w-4 shrink-0 opacity-60" aria-hidden="true" />
                          <div>
                            <span className="block text-sm font-medium">{crop.name}</span>
                            <span className="block text-xs">Próximamente</span>
                          </div>
                        </button>
                      ))}
                    </>
                  );
                })()
              )}
            </div>
            <p className="text-xs text-agro-muted">
              Alcance actual: cultivo de papa. Maíz y otros cultivos se incorporarán en futuras
              ampliaciones.
            </p>
          </fieldset>

          {/* Nota personal opcional (solo local para cola offline) */}
          <div className="space-y-1.5">
            <label htmlFor="diagnosis-notes" className="block text-sm font-semibold text-agro-ink">
              Nota personal de campo (opcional)
            </label>
            <textarea
              id="diagnosis-notes"
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Lote norte, manchas observadas después de la lluvia..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-agro-border bg-agro-bg/60 text-sm text-agro-ink placeholder:text-agro-muted focus:bg-agro-surface focus:border-agro-primary"
            />
            <p className="text-xs text-agro-muted">
              Esta nota te ayuda a identificar el envío si lo guardas localmente sin conexión; al
              servidor se envía únicamente la fotografía validada.
            </p>
          </div>

          {/* Botonera principal */}
          <div className="space-y-2 pt-1">
            {!optimized && !processingImage ? (
              <p className="text-xs text-agro-muted text-center sm:text-left">
                Primero toma o selecciona una fotografía de la hoja para habilitar el envío.
              </p>
            ) : null}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={!optimized || submitting || processingImage}
                className={`flex-1 min-h-[48px] px-6 py-3 rounded-full font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                  optimized && !processingImage
                    ? 'bg-agro-primary hover:bg-agro-primary-dark text-white shadow-sm'
                    : 'bg-agro-bg text-agro-muted border border-agro-border cursor-not-allowed'
                } disabled:cursor-not-allowed`}
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Enviando diagnóstico...</span>
                  </>
                ) : (
                  <>
                    <Upload className="h-5 w-5" aria-hidden="true" />
                    <span>Enviar para diagnóstico</span>
                  </>
                )}
              </button>

              {optimized ? (
                <button
                  type="button"
                  onClick={clearSelection}
                  disabled={submitting}
                  className="agro-btn-secondary rounded-full"
                >
                  Cambiar foto
                </button>
              ) : null}
            </div>
          </div>
        </div>

        {/* Columna derecha (5 cols) — Orden contextual: pendientes arriba solo si hay, si no consejos + flujo */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* Envíos pendientes en IndexedDB (prioridad alta cuando > 0; compacto debajo cuando es 0) */}
          <article
            className={`rounded-2xl bg-agro-surface shadow-sm p-5 space-y-3.5 ${
              pendingItems.length > 0
                ? 'order-1 border border-agro-warn/45 ring-1 ring-agro-warn/15'
                : 'order-3 border border-agro-border/90'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CloudOff className="h-5 w-5 text-agro-warn" aria-hidden="true" />
                <h2 className="text-base font-bold text-agro-ink">Pendientes en este dispositivo</h2>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                  pendingItems.length > 0
                    ? 'bg-agro-warn-bg border-agro-warn/30 text-agro-warn'
                    : 'bg-agro-bg border-agro-border text-agro-muted'
                }`}
              >
                {pendingItems.length}
              </span>
            </div>

            {pendingItems.length === 0 ? (
              <p className="text-xs sm:text-sm text-agro-muted leading-relaxed">
                No tienes fotografías pendientes. Si falla tu conexión al enviar, te preguntaremos
                antes de guardar una copia temporal por 24 horas en este dispositivo.
              </p>
            ) : (
              <ul className="space-y-3">
                {pendingItems.map((item) => {
                  const isRetrying = retryingKey === item.idempotencyKey;
                  return (
                    <li
                      key={item.idempotencyKey}
                      className="rounded-xl border border-agro-warn/30 bg-agro-warn-bg/40 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-agro-ink truncate">
                            {item.fileName}
                          </p>
                          <p className="text-xs text-agro-muted flex items-center gap-1.5 mt-0.5">
                            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {formatFileSize(item.sizeBytes)} ·{' '}
                              {formatRemainingHours(item.expiresAt)}
                            </span>
                          </p>
                        </div>
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-agro-surface border border-agro-border text-agro-muted shrink-0">
                          {item.idempotencyKey.slice(0, 8).toUpperCase()}
                        </span>
                      </div>

                      {item.notes ? (
                        <p className="text-xs text-agro-ink bg-agro-surface/80 rounded-lg px-2.5 py-1.5 border border-agro-border/60">
                          {item.notes}
                        </p>
                      ) : null}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleRetryPending(item)}
                          disabled={isRetrying}
                          className="agro-btn-primary rounded-full text-xs px-4 py-2 flex-1"
                        >
                          {isRetrying ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                              <span>Reintentando...</span>
                            </>
                          ) : (
                            <>
                              <RefreshCw className="h-4 w-4" aria-hidden="true" />
                              <span>Reintentar envío</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDiscardPending(item)}
                          disabled={isRetrying}
                          aria-label={`Descartar ${item.fileName}`}
                          className="agro-btn-secondary rounded-full text-xs px-3 py-2 text-agro-error border-agro-error/30 hover:bg-agro-error-bg/40"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          <span>Descartar</span>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </article>

          {/* Consejos de buena fotografía con micro-tarjetas visuales */}
          <article className="order-1 rounded-[24px] bg-agro-surface border border-agro-border/90 shadow-sm p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-agro-ink">Consejos para una buena foto</h2>
              <Link
                to="/ayuda"
                className="inline-flex items-center gap-1 text-xs font-semibold text-agro-primary-dark hover:text-agro-primary"
              >
                <span>Ver guía completa</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
            <ul className="space-y-2.5">
              <li className="flex items-start gap-3 rounded-xl bg-agro-bg/65 border border-agro-border/60 p-3">
                <span className="h-8 w-8 rounded-lg bg-agro-primary-soft text-agro-primary flex items-center justify-center shrink-0">
                  <ScanLine className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="text-xs leading-relaxed">
                  <p className="font-semibold text-agro-ink">Una sola hoja enfocada</p>
                  <p className="text-agro-muted">
                    Acerca la cámara para que las manchas o bordes se distingan con nitidez.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3 rounded-xl bg-agro-bg/65 border border-agro-border/60 p-3">
                <span className="h-8 w-8 rounded-lg bg-agro-warn-bg text-agro-warn flex items-center justify-center shrink-0">
                  <Sun className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="text-xs leading-relaxed">
                  <p className="font-semibold text-agro-ink">Luz natural indirecta</p>
                  <p className="text-agro-muted">
                    Evita flash directo, reflejos fuertes o sombras duras sobre la hoja.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3 rounded-xl bg-agro-bg/65 border border-agro-border/60 p-3">
                <span className="h-8 w-8 rounded-lg bg-agro-info-bg text-agro-info flex items-center justify-center shrink-0">
                  <ImagePlus className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="text-xs leading-relaxed">
                  <p className="font-semibold text-agro-ink">Formatos admitidos</p>
                  <p className="text-agro-muted">
                    Usa JPG, PNG o WebP hasta 10 MB (HEIC/HEIF aún no está habilitado).
                  </p>
                </div>
              </li>
            </ul>
          </article>

          {/* Tarjeta fotográfica verde bosque: Qué pasa después de enviar + privacidad */}
          <article className="order-2 relative overflow-hidden rounded-[24px] bg-[#13261A] text-white border border-[#2A4E36] shadow-md p-5 space-y-4">
            <img
              src={heroPotatoField}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-25"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#102216]/95 via-[#152D1E]/90 to-[#112318]/92"
            />

            <div className="relative z-10 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white">¿Qué pasa al enviar?</h2>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[#9CE3AE] text-[11px] font-semibold">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Flujo seguro
              </span>
            </div>

            <ol className="relative z-10 space-y-2.5 text-xs sm:text-sm text-white/85">
              <li className="flex items-start gap-2.5">
                <span className="h-5 w-5 rounded-full bg-[#2E7D32] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <span>Validamos la imagen y la guardamos de forma privada en tu cuenta.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="h-5 w-5 rounded-full bg-[#2E7D32] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <span>Sigues el progreso en vivo desde Pendiente hasta el resultado final.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="h-5 w-5 rounded-full bg-[#2E7D32] text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <span>
                  Recibes orientación revisada o un estado{' '}
                  <strong className="text-[#FBD98E]">No concluyente</strong> con motivo claro si
                  faltó nitidez.
                </span>
              </li>
            </ol>

            <div className="relative z-10 pt-3 border-t border-white/15 flex items-center gap-2 text-xs text-[#C8F0D2]">
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Tus fotos son privadas y no se usan automáticamente para entrenar modelos.</span>
            </div>
          </article>
        </div>
      </div>

      {/* Diálogo explícito de consentimiento para guardar en IndexedDB sin conexión */}
      <AccessibleModal
        open={offlineModalOpen}
        title="¿Guardar fotografía en este dispositivo?"
        onClose={() => setOfflineModalOpen(false)}
      >
        <div className="space-y-4 text-sm text-agro-ink">
          <p>
            No pudimos confirmar el envío por un problema de conexión. Si aceptas, guardaremos
            únicamente la fotografía optimizada y su clave idempotente (sin contraseñas ni tokens) en
            este dispositivo para que puedas reintentar cuando vuelvas a abrir la aplicación.
          </p>
          <p className="text-xs text-agro-muted">
            No se envía automáticamente con el navegador cerrado. El archivo local se elimina al
            completar el envío, al cerrar sesión o automáticamente después de 24 horas.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => void handleConsentOfflineSave()}
              disabled={savingOffline}
              className="agro-btn-primary rounded-full flex-1"
            >
              {savingOffline ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Guardando...</span>
                </>
              ) : (
                <span>Sí, guardar temporalmente</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setOfflineModalOpen(false)}
              disabled={savingOffline}
              className="agro-btn-secondary rounded-full"
            >
              No guardar
            </button>
          </div>
        </div>
      </AccessibleModal>
    </section>
  );
}
