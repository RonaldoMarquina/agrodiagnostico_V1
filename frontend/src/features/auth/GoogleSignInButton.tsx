import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { createAuthApi } from '../../shared/api/endpoints/auth';
import { httpClient, type AgroHttpClient } from '../../shared/api/httpClient';

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleIdInitializeConfig {
  client_id: string;
  callback: (response: GoogleCredentialResponse) => void;
  context?: 'signin' | 'signup' | 'use';
  ux_mode?: 'popup' | 'redirect';
  auto_select?: boolean;
  cancel_on_tap_outside?: boolean;
}

interface GoogleButtonConfig {
  type?: 'standard' | 'icon';
  theme?: 'outline' | 'filled_blue' | 'filled_black';
  size?: 'large' | 'medium' | 'small';
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
  shape?: 'rectangular' | 'pill' | 'circle' | 'square';
  logo_alignment?: 'left' | 'center';
  width?: number;
  locale?: string;
}

interface GoogleIdentityApi {
  initialize: (config: GoogleIdInitializeConfig) => void;
  renderButton: (parent: HTMLElement, options: GoogleButtonConfig) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleIdentityApi;
      };
    };
  }
}

const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const GSI_SCRIPT_ATTR = 'data-agro-google-gsi';

function loadGoogleIdentityScript(): Promise<GoogleIdentityApi | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve(window.google.accounts.id);
  }

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[${GSI_SCRIPT_ATTR}="true"]`,
    );

    const onReady = () => {
      resolve(window.google?.accounts?.id ?? null);
    };
    const onError = () => {
      resolve(null);
    };

    if (existing) {
      existing.addEventListener('load', onReady, { once: true });
      existing.addEventListener('error', onError, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = GSI_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.setAttribute(GSI_SCRIPT_ATTR, 'true');
    script.addEventListener('load', onReady, { once: true });
    script.addEventListener('error', onError, { once: true });
    document.head.appendChild(script);
  });
}

export interface GoogleSignInButtonProps {
  client?: AgroHttpClient;
  mode: 'signin' | 'signup';
  busy?: boolean;
  onCredential: (credential: string) => void | Promise<void>;
}

export function GoogleSignInButton({
  client = httpClient,
  mode,
  busy = false,
  onCredential,
}: GoogleSignInButtonProps) {
  const api = useMemo(() => createAuthApi(client), [client]);
  const [clientId, setClientId] = useState<string | null>(null);
  const [scriptFailed, setScriptFailed] = useState(false);
  const buttonContainerRef = useRef<HTMLDivElement | null>(null);
  const onCredentialRef = useRef(onCredential);

  useEffect(() => {
    onCredentialRef.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const providers = await api.getAuthProviders();
        if (!cancelled && providers.google_enabled && providers.google_client_id) {
          setClientId(providers.google_client_id);
        }
      } catch {
        // Degradación silenciosa: si el endpoint falla o no está activo, ocultamos el botón
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api]);

  useEffect(() => {
    if (!clientId) {
      return;
    }
    let cancelled = false;

    void (async () => {
      const googleId = await loadGoogleIdentityScript();
      if (cancelled) {
        return;
      }
      if (!googleId || !buttonContainerRef.current) {
        setScriptFailed(true);
        return;
      }

      googleId.initialize({
        client_id: clientId,
        context: mode === 'signup' ? 'signup' : 'signin',
        ux_mode: 'popup',
        auto_select: false,
        cancel_on_tap_outside: true,
        callback: (response) => {
          if (response.credential) {
            void onCredentialRef.current(response.credential);
          }
        },
      });

      const container = buttonContainerRef.current;
      container.innerHTML = '';
      const computedWidth = Math.min(380, Math.max(240, Math.floor(container.clientWidth || 340)));
      googleId.renderButton(container, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: mode === 'signup' ? 'signup_with' : 'continue_with',
        shape: 'pill',
        logo_alignment: 'left',
        locale: 'es',
        width: computedWidth,
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [clientId, mode]);

  if (!clientId || scriptFailed) {
    return null;
  }

  return (
    <div className="space-y-4" data-testid="google-signin-section">
      <div className="relative flex flex-col items-center justify-center min-h-[44px]">
        <div
          ref={buttonContainerRef}
          className={`w-full flex justify-center transition-opacity ${
            busy ? 'opacity-50 pointer-events-none' : ''
          }`}
          aria-busy={busy}
        />
        {busy ? (
          <div className="mt-2 inline-flex items-center gap-2 text-xs font-medium text-agro-primary-dark">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            <span>Validando tu cuenta de Google...</span>
          </div>
        ) : null}
      </div>

      <div className="relative flex items-center" role="separator" aria-label="Otras opciones">
        <div className="flex-grow border-t border-agro-border" />
        <span className="mx-3 shrink-0 text-xs font-medium text-agro-muted">
          {mode === 'signup' ? 'o regístrate con tu correo' : 'o continúa con tu correo'}
        </span>
        <div className="flex-grow border-t border-agro-border" />
      </div>
    </div>
  );
}
