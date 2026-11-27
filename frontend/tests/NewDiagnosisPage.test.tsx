// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { AuthProvider } from '../src/app/providers/AuthProvider';
import { NewDiagnosisPage } from '../src/features/diagnoses/NewDiagnosisPage';
import { AgroHttpClient } from '../src/shared/api/httpClient';
import type { ProfileResponse } from '../src/shared/api/types';
import type { OptimizeImageOptions } from '../src/shared/lib/imageOptimizer';
import {
  createInMemoryQueueBackend,
  OfflineDiagnosisQueue,
} from '../src/shared/lib/offlineQueue';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const FARMER: ProfileResponse = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'maria@agro.test',
  display_name: 'María Quispe',
  role: 'USER',
  created_at: '2026-11-24T12:00:00Z',
};

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const MOCK_OPTIMIZE_OPTIONS: OptimizeImageOptions = {
  decodeImage: async () => ({
    width: 1200,
    height: 900,
    drawToCanvas: () => {},
    release: () => {},
  }),
};

const CROPS_RESPONSE = {
  items: [
    { code: 'MAIZE', name: 'Maíz', active: true, created_at: '2026-11-24T00:00:00Z', updated_at: '2026-11-24T00:00:00Z' },
    { code: 'POTATO', name: 'Papa', active: true, created_at: '2026-11-24T00:00:00Z', updated_at: '2026-11-24T00:00:00Z' },
  ],
};

function DetailStub() {
  const { id } = useParams();
  return <h1>Detalle cargado: {id}</h1>;
}

describe('Etapa 1 (2.3) — Nuevo diagnóstico (/diagnosticos/nuevo)', () => {
  test('carga cultivos, sube fotografía válida con Idempotency-Key y navega al detalle', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview-1');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const client = new AgroHttpClient('');
    client.setSessionTokens({ accessToken: 'tok-1', csrfToken: 'csrf-1' });
    const queue = new OfflineDiagnosisQueue(createInMemoryQueueBackend());

    let capturedKey: string | null = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/v1/crops') {
        return new Response(JSON.stringify(CROPS_RESPONSE), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === '/api/v1/diagnoses' && init?.method === 'POST') {
        const headers = new Headers(init.headers);
        capturedKey = headers.get('Idempotency-Key');
        expect(init.body).toBeInstanceOf(FormData);
        const form = init.body as FormData;
        expect(form.get('image')).toBeTruthy();
        expect(form.get('identified_crop')).toBe('POTATO');
        return new Response(
          JSON.stringify({
            id: 'dddd4444-4444-4444-8444-444444444444',
            status: 'PENDIENTE',
            created_at: '2026-11-24T16:00:00Z',
          }),
          { status: 202, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/diagnosticos/nuevo']}>
        <AuthProvider client={client} initialUser={FARMER}>
          <Routes>
            <Route
              path="/diagnosticos/nuevo"
              element={
                <NewDiagnosisPage
                  client={client}
                  queue={queue}
                  optimizeOptions={MOCK_OPTIMIZE_OPTIONS}
                />
              }
            />
            <Route path="/diagnosticos/:id" element={<DetailStub />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Papa/i })).toBeVisible();
    });

    const maizeBtn = screen.getByRole('button', { name: /Maíz.*Próximamente/i });
    expect(maizeBtn).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Papa/i }));

    const fileInput = document.getElementById('diagnosis-image-input') as HTMLInputElement;
    const validFile = new File([JPEG_BYTES], 'hoja-papa.jpg', { type: 'image/jpeg' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(screen.getByAltText('Vista previa de la fotografía seleccionada')).toBeVisible();
    });

    fireEvent.click(screen.getByRole('button', { name: /Enviar para diagnóstico/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Detalle cargado: dddd4444-4444-4444-8444-444444444444' }),
      ).toBeVisible();
    });

    expect(capturedKey).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  test('rechaza archivo HEIC o extensión falsa antes de contactar al servidor', async () => {
    const client = new AgroHttpClient('');
    const queue = new OfflineDiagnosisQueue(createInMemoryQueueBackend());
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(CROPS_RESPONSE), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(
      <MemoryRouter initialEntries={['/diagnosticos/nuevo']}>
        <AuthProvider client={client} initialUser={FARMER}>
          <NewDiagnosisPage
            client={client}
            queue={queue}
            optimizeOptions={MOCK_OPTIMIZE_OPTIONS}
          />
        </AuthProvider>
      </MemoryRouter>,
    );

    const fileInput = document.getElementById('diagnosis-image-input') as HTMLInputElement;
    const heicFile = new File([JPEG_BYTES], 'iphone.heic', { type: 'image/heic' });
    fireEvent.change(fileInput, { target: { files: [heicFile] } });

    await waitFor(() => {
      expect(screen.getByText(/HEIC\/HEIF aún no está habilitado/i)).toBeVisible();
    });

    expect(screen.getByRole('button', { name: /Enviar para diagnóstico/i })).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/v1/diagnoses', expect.anything());
  });

  test('fallo de red abre diálogo de consentimiento, guarda en cola local y reintenta con la misma Idempotency-Key', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview-offline');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const client = new AgroHttpClient('');
    client.setSessionTokens({ accessToken: 'tok-2', csrfToken: 'csrf-2' });
    const queue = new OfflineDiagnosisQueue(createInMemoryQueueBackend());

    const submittedKeys: string[] = [];
    let postAttempts = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/v1/crops') {
        return new Response(JSON.stringify(CROPS_RESPONSE), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === '/api/v1/diagnoses' && init?.method === 'POST') {
        postAttempts += 1;
        const headers = new Headers(init.headers);
        const key = headers.get('Idempotency-Key') ?? '';
        submittedKeys.push(key);
        if (postAttempts === 1) {
          throw new TypeError('Failed to fetch');
        }
        return new Response(
          JSON.stringify({
            id: 'eeee5555-5555-4555-8555-555555555555',
            status: 'PENDIENTE',
            created_at: '2026-11-24T16:10:00Z',
          }),
          { status: 202, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/diagnosticos/nuevo']}>
        <AuthProvider client={client} initialUser={FARMER}>
          <Routes>
            <Route
              path="/diagnosticos/nuevo"
              element={
                <NewDiagnosisPage
                  client={client}
                  queue={queue}
                  optimizeOptions={MOCK_OPTIMIZE_OPTIONS}
                />
              }
            />
            <Route path="/diagnosticos/:id" element={<DetailStub />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    const fileInput = document.getElementById('diagnosis-image-input') as HTMLInputElement;
    const validFile = new File([JPEG_BYTES], 'campo-offline.jpg', { type: 'image/jpeg' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(screen.getByAltText('Vista previa de la fotografía seleccionada')).toBeVisible();
    });

    fireEvent.click(screen.getByRole('button', { name: /Enviar para diagnóstico/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('dialog', { name: '¿Guardar fotografía en este dispositivo?' }),
      ).toBeVisible();
    });

    // Aceptar explícitamente el guardado local
    fireEvent.click(screen.getByRole('button', { name: 'Sí, guardar temporalmente' }));

    await waitFor(() => {
      expect(screen.getByText('campo-offline.jpg')).toBeVisible();
    });

    // Reintentar desde el panel de pendientes y verificar reutilización exacta de Idempotency-Key
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar envío' }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Detalle cargado: eeee5555-5555-4555-8555-555555555555' }),
      ).toBeVisible();
    });

    expect(submittedKeys).toHaveLength(2);
    expect(submittedKeys[0]).toBe(submittedKeys[1]);
    expect((await queue.listForOwner(FARMER.id)).items).toHaveLength(0);
  });

  test('rechazar el guardado local no persiste nada en la cola offline', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview-decline');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const client = new AgroHttpClient('');
    const queue = new OfflineDiagnosisQueue(createInMemoryQueueBackend());

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/v1/crops') {
        return new Response(JSON.stringify(CROPS_RESPONSE), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === '/api/v1/diagnoses' && init?.method === 'POST') {
        throw new TypeError('Offline');
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/diagnosticos/nuevo']}>
        <AuthProvider client={client} initialUser={FARMER}>
          <NewDiagnosisPage
            client={client}
            queue={queue}
            optimizeOptions={MOCK_OPTIMIZE_OPTIONS}
          />
        </AuthProvider>
      </MemoryRouter>,
    );

    const fileInput = document.getElementById('diagnosis-image-input') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File([JPEG_BYTES], 'no-guardar.jpg', { type: 'image/jpeg' })] },
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Enviar para diagnóstico/i })).toBeEnabled();
    });

    fireEvent.click(screen.getByRole('button', { name: /Enviar para diagnóstico/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'No guardar' })).toBeVisible();
    });

    fireEvent.click(screen.getByRole('button', { name: 'No guardar' }));
    expect((await queue.listForOwner(FARMER.id)).items).toHaveLength(0);
  });

  test('activa la cámara en vivo, captura una fotografía y apaga la pista de video al capturar', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview-camera');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const stopTrack = vi.fn();
    const fakeStream = {
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream;

    const getUserMedia = vi.fn().mockResolvedValue(fakeStream);
    const enumerateDevices = vi
      .fn()
      .mockResolvedValue([{ kind: 'videoinput' }, { kind: 'videoinput' }]);

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia, enumerateDevices },
    });

    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      if (tagName.toLowerCase() === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => ({ drawImage: vi.fn() }),
          toBlob: (cb: (blob: Blob | null) => void) =>
            cb(new Blob([JPEG_BYTES], { type: 'image/jpeg' })),
        } as unknown as HTMLCanvasElement;
      }
      return originalCreateElement(tagName);
    }) as typeof document.createElement);

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(CROPS_RESPONSE), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const client = new AgroHttpClient('');
    const queue = new OfflineDiagnosisQueue(createInMemoryQueueBackend());

    render(
      <MemoryRouter initialEntries={['/diagnosticos/nuevo']}>
        <AuthProvider client={client} initialUser={FARMER}>
          <NewDiagnosisPage
            client={client}
            queue={queue}
            optimizeOptions={MOCK_OPTIMIZE_OPTIONS}
          />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Usar cámara/i }));

    const video = (await screen.findByLabelText('Vista previa de cámara en vivo')) as HTMLVideoElement;
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    Object.defineProperty(video, 'videoWidth', { configurable: true, value: 1280 });
    Object.defineProperty(video, 'videoHeight', { configurable: true, value: 720 });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Cambiar cámara/i })).toBeVisible();
    });

    fireEvent.click(screen.getByRole('button', { name: /Tomar foto/i }));

    await waitFor(() => {
      expect(screen.getByAltText('Vista previa de la fotografía seleccionada')).toBeVisible();
    });

    expect(stopTrack).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Enviar para diagnóstico/i })).toBeEnabled();
  });

  test('muestra aviso claro si el navegador deniega el permiso de cámara y conserva subida de archivo', async () => {
    const deniedErr = new Error('Permission denied');
    deniedErr.name = 'NotAllowedError';

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockRejectedValue(deniedErr),
      },
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(CROPS_RESPONSE), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const client = new AgroHttpClient('');
    const queue = new OfflineDiagnosisQueue(createInMemoryQueueBackend());

    render(
      <MemoryRouter initialEntries={['/diagnosticos/nuevo']}>
        <AuthProvider client={client} initialUser={FARMER}>
          <NewDiagnosisPage
            client={client}
            queue={queue}
            optimizeOptions={MOCK_OPTIMIZE_OPTIONS}
          />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Usar cámara/i }));

    await waitFor(() => {
      expect(screen.getByText(/Permiso de cámara denegado/i)).toBeVisible();
    });

    expect(screen.getByText(/Subir fotografía/i)).toBeVisible();
  });
});
