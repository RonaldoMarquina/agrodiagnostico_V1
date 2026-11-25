import { useEffect, useState } from 'react';
import { ImageOff, Loader2 } from 'lucide-react';
import { httpClient, type AgroHttpClient } from '../api/httpClient';

/**
 * Muestra una fotografía privada obteniéndola con Bearer en cabecera (nunca en la URL)
 * y revocando el Object URL al desmontarse o cambiar de ruta.
 */
export function AuthenticatedImage({
  path,
  alt,
  className = 'w-full rounded-agro object-cover',
  client = httpClient,
}: {
  path: string;
  alt: string;
  className?: string;
  client?: AgroHttpClient;
}) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let createdUrl: string | null = null;
    setLoading(true);
    setFailed(false);

    client
      .fetchBlob(path, { signal: controller.signal })
      .then((blob) => {
        if (controller.signal.aborted) return;
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
        setLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setObjectUrl(null);
        setFailed(true);
        setLoading(false);
      });

    return () => {
      controller.abort();
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [path, client]);

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="w-full min-h-[200px] rounded-agro border border-agro-border bg-agro-bg flex flex-col items-center justify-center gap-2 text-agro-muted"
      >
        <Loader2 className="h-6 w-6 animate-spin text-agro-primary" aria-hidden="true" />
        <span className="text-sm">Cargando fotografía...</span>
      </div>
    );
  }

  if (failed || !objectUrl) {
    return (
      <div className="w-full min-h-[200px] rounded-agro border border-agro-border bg-agro-bg flex flex-col items-center justify-center gap-2 p-4 text-center text-agro-muted">
        <ImageOff className="h-6 w-6" aria-hidden="true" />
        <span className="text-sm">No fue posible cargar la fotografía en este momento.</span>
      </div>
    );
  }

  return <img src={objectUrl} alt={alt} className={className} loading="lazy" />;
}
