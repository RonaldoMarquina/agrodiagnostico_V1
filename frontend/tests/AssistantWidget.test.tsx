// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from '../src/app/providers/AuthProvider';
import { AssistantWidget } from '../src/features/assistant/AssistantWidget';
import {
  resolveAssistantNavigation,
  resolveAssistantScreen,
} from '../src/features/assistant/assistantTargets';
import { AgroHttpClient } from '../src/shared/api/httpClient';
import type { ProfileResponse } from '../src/shared/api/types';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  delete (window as unknown as Record<string, unknown>).SpeechRecognition;
  delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
  delete (window as unknown as Record<string, unknown>).speechSynthesis;
  delete (window as unknown as Record<string, unknown>).SpeechSynthesisUtterance;
});

const USER_PROFILE: ProfileResponse = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'agricultor@agro.test',
  display_name: 'María Productora',
  role: 'USER',
  created_at: '2026-11-24T12:00:00Z',
};

const ADMIN_PROFILE: ProfileResponse = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'admin@agro.test',
  display_name: 'Carlos Admin',
  role: 'ADMIN',
  created_at: '2026-11-24T12:00:00Z',
};

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="current-path">{`${loc.pathname}${loc.search}`}</div>;
}

describe('Etapa 4 (5.2) + ADR-0019 — Widget conversacional AgroBot V2 (AT-20)', () => {
  test('tabla cerrada bloquea targets desconocidos, URLs externas y destinos ADMIN para USER', () => {
    expect(resolveAssistantNavigation({ type: 'NAVIGATE', target: 'HISTORY' }, 'USER')).toEqual({
      kind: 'NAVIGATE',
      path: '/historial',
      label: 'Historial de diagnósticos',
      target: 'HISTORY',
    });
    expect(
      resolveAssistantNavigation({ type: 'NAVIGATE', target: 'ACCOUNT_SECURITY' }, 'USER'),
    ).toEqual({
      kind: 'NAVIGATE',
      path: '/cuenta?tab=security',
      label: 'Seguridad de cuenta',
      target: 'ACCOUNT_SECURITY',
    });
    expect(resolveAssistantNavigation({ type: 'NAVIGATE', target: 'ADMIN_MODELS' }, 'ADMIN')).toEqual(
      {
        kind: 'NAVIGATE',
        path: '/admin/modelos',
        label: 'Modelos ML',
        target: 'ADMIN_MODELS',
      },
    );
    expect(resolveAssistantNavigation({ type: 'NAVIGATE', target: 'AUDIT' }, 'USER')).toEqual({
      kind: 'BLOCKED',
      reason: 'ROLE_FORBIDDEN',
    });
    expect(resolveAssistantNavigation({ type: 'NAVIGATE', target: 'ADMIN_MODELS' }, 'USER')).toEqual(
      {
        kind: 'BLOCKED',
        reason: 'ROLE_FORBIDDEN',
      },
    );
    expect(
      resolveAssistantNavigation({ type: 'NAVIGATE', target: 'https://evil.example' }, 'ADMIN'),
    ).toEqual({
      kind: 'BLOCKED',
      reason: 'INVALID_TARGET',
    });
    expect(
      resolveAssistantNavigation({ type: 'NAVIGATE', target: '__proto__' }, 'ADMIN'),
    ).toEqual({
      kind: 'BLOCKED',
      reason: 'INVALID_TARGET',
    });
    expect(resolveAssistantScreen('/admin/auditoria')).toBe('ADMIN_AUDIT');
    expect(resolveAssistantScreen('/diagnosticos/123')).toBe('DIAGNOSIS_DETAIL');
  });

  test('usuario USER envía current_screen y navega a /historial sin persistir en storage', async () => {
    const client = new AgroHttpClient('');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          request_id: 'req-1',
          status: 'SUCCESS',
          intent: 'OPEN_HISTORY',
          message: 'Te llevo a tu historial de diagnósticos.',
          action: { type: 'NAVIGATE', target: 'HISTORY' },
          suggested_action: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <MemoryRouter initialEntries={['/inicio']}>
        <AuthProvider client={client} initialUser={USER_PROFILE}>
          <Routes>
            <Route path="*" element={<LocationProbe />} />
          </Routes>
          <AssistantWidget client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Abrir asistente de navegación' }));
    fireEvent.change(screen.getByLabelText('Escribe tu consulta para el asistente'), {
      target: { value: 'Llévame a mi historial' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje al asistente' }));

    await waitFor(() => {
      expect(screen.getByTestId('current-path')).toHaveTextContent('/historial');
    });
    expect(screen.getByText('Te llevo a tu historial de diagnósticos.')).toBeVisible();
    const firstCallInit = fetchSpy.mock.calls[0]?.[1] as RequestInit | undefined;
    const firstBody = JSON.parse(String(firstCallInit?.body ?? '{}'));
    expect(firstBody.message).toBe('Llévame a mi historial');
    expect(firstBody.context.current_screen).toBe('HOME');
    expect(firstBody.context.last_intent).toBeNull();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  test('usuario ADMIN recibe resumen contextual multilínea con suggested_action clicable y envía last_intent', async () => {
    const client = new AgroHttpClient('');
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            request_id: 'req-2a',
            status: 'SUCCESS',
            intent: 'OPEN_AUDIT',
            message: 'Te llevo al registro administrativo de auditoría.',
            action: { type: 'NAVIGATE', target: 'AUDIT' },
            suggested_action: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            request_id: 'req-2b',
            status: 'SUCCESS',
            intent: 'ANALYZE_AUDIT',
            message:
              'Interpretación de auditoría reciente:\n• Identidad (5 eventos): 4 inicios de sesión.\n• Señales a revisar: 1 intento fallido.',
            action: null,
            suggested_action: { type: 'NAVIGATE', target: 'MONITORING' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AuthProvider client={client} initialUser={ADMIN_PROFILE}>
          <Routes>
            <Route path="*" element={<LocationProbe />} />
          </Routes>
          <AssistantWidget client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Abrir asistente de navegación' }));
    expect(screen.getByText('Copiloto operativo · Solo lectura')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir auditoría' }));

    await waitFor(() => {
      expect(screen.getByTestId('current-path')).toHaveTextContent('/admin/auditoria');
    });

    // Ahora los chips son contextuales a ADMIN_AUDIT
    expect(screen.getByRole('button', { name: 'Interpretar auditoría' })).toBeVisible();
    fireEvent.change(screen.getByLabelText('Escribe tu consulta para el asistente'), {
      target: { value: 'interprétalos' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje al asistente' }));

    await waitFor(() => {
      expect(screen.getByText(/Señales a revisar: 1 intento fallido\./)).toBeVisible();
    });

    // Verificamos que envió current_screen=ADMIN_AUDIT, last_intent=OPEN_AUDIT y recent_turns
    const secondCallInit = fetchSpy.mock.calls[1]?.[1] as RequestInit | undefined;
    const secondBody = JSON.parse(String(secondCallInit?.body ?? '{}'));
    expect(secondBody.message).toBe('interprétalos');
    expect(secondBody.context.current_screen).toBe('ADMIN_AUDIT');
    expect(secondBody.context.last_intent).toBe('OPEN_AUDIT');
    expect(secondBody.context.recent_turns).toEqual([
      { role: 'user', text: 'Abrir auditoría' },
      { role: 'assistant', text: 'Te llevo al registro administrativo de auditoría.' },
    ]);

    // El botón suggested_action navega solo cuando el usuario hace clic
    fireEvent.click(screen.getByRole('button', { name: /Ir a: Monitoreo operativo/i }));
    await waitFor(() => {
      expect(screen.getByTestId('current-path')).toHaveTextContent('/admin/monitoreo');
    });
  });

  test('guarda RBAC en cliente bloquea navegación a destino ADMIN si usuario es USER', async () => {
    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          request_id: 'req-3',
          status: 'SUCCESS',
          intent: 'OPEN_AUDIT',
          message: 'Intento de acceso a auditoría.',
          action: { type: 'NAVIGATE', target: 'AUDIT' },
          suggested_action: { type: 'NAVIGATE', target: 'ADMIN_MODELS' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <MemoryRouter initialEntries={['/inicio']}>
        <AuthProvider client={client} initialUser={USER_PROFILE}>
          <Routes>
            <Route path="*" element={<LocationProbe />} />
          </Routes>
          <AssistantWidget client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Abrir asistente de navegación' }));
    fireEvent.change(screen.getByLabelText('Escribe tu consulta para el asistente'), {
      target: { value: 'Abre auditoría' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje al asistente' }));

    await waitFor(() => {
      expect(
        screen.getByText(/No tienes permiso para abrir esa sección administrativa/i),
      ).toBeVisible();
    });
    expect(screen.queryByRole('button', { name: /Modelos ML/i })).toBeNull();
    expect(screen.getByTestId('current-path')).toHaveTextContent('/inicio');
  });

  test('dictado por voz envía automáticamente al terminar y responde en audio con SpeechSynthesis', async () => {
    const client = new AgroHttpClient('');

    // Sin soporte -> botón de micrófono y altavoz ausentes
    const { unmount } = render(
      <MemoryRouter initialEntries={['/inicio']}>
        <AuthProvider client={client} initialUser={USER_PROFILE}>
          <AssistantWidget client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Abrir asistente de navegación' }));
    expect(screen.queryByRole('button', { name: 'Dictar consulta por voz' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Activar respuestas en voz' })).toBeNull();
    const inputNoVoice = screen.getByLabelText('Escribe tu consulta para el asistente');
    expect(inputNoVoice).toHaveAttribute('autocomplete', 'off');
    expect(inputNoVoice).toHaveAttribute('placeholder', 'Escríbele a AgroBot...');
    unmount();

    // Con soporte simulado de SpeechRecognition + SpeechSynthesis
    const spokenUtterances: Array<{ text: string; lang: string }> = [];
    const speakSpy = vi.fn((utt: { text: string; lang: string; onend?: (() => void) | null }) => {
      spokenUtterances.push({ text: utt.text, lang: utt.lang });
      utt.onend?.();
    });
    const cancelSpy = vi.fn();

    class MockUtterance {
      text: string;
      lang = '';
      rate = 1;
      voice: SpeechSynthesisVoice | null = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }

    (window as unknown as Record<string, unknown>).speechSynthesis = {
      speak: speakSpy,
      cancel: cancelSpy,
      getVoices: () => [],
    };
    (window as unknown as Record<string, unknown>).SpeechSynthesisUtterance = MockUtterance;

    const speechState: {
      lang: string;
      onstart: (() => void) | null;
      onresult:
        | ((ev: { results: Array<{ isFinal: boolean; 0: { transcript: string } }> }) => void)
        | null;
      onerror: ((ev: { error: string }) => void) | null;
      onend: (() => void) | null;
    } = {
      lang: '',
      onstart: null,
      onresult: null,
      onerror: null,
      onend: null,
    };

    class MockSpeechRecognition {
      interimResults = false;
      continuous = false;
      maxAlternatives = 1;

      get lang() {
        return speechState.lang;
      }
      set lang(value: string) {
        speechState.lang = value;
      }

      get onstart() {
        return speechState.onstart;
      }
      set onstart(fn: (() => void) | null) {
        speechState.onstart = fn;
      }

      get onresult() {
        return speechState.onresult;
      }
      set onresult(
        fn:
          | ((ev: { results: Array<{ isFinal: boolean; 0: { transcript: string } }> }) => void)
          | null,
      ) {
        speechState.onresult = fn;
      }

      get onerror() {
        return speechState.onerror;
      }
      set onerror(fn: ((ev: { error: string }) => void) | null) {
        speechState.onerror = fn;
      }

      get onend() {
        return speechState.onend;
      }
      set onend(fn: (() => void) | null) {
        speechState.onend = fn;
      }

      start() {
        speechState.onstart?.();
      }

      stop() {
        speechState.onend?.();
      }

      abort() {
        speechState.onend?.();
      }
    }

    (window as unknown as Record<string, unknown>).SpeechRecognition = MockSpeechRecognition;

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          request_id: 'req-voice-1',
          status: 'SUCCESS',
          intent: 'OPEN_HISTORY',
          message: 'Te llevo a tu historial de diagnósticos.',
          action: { type: 'NAVIGATE', target: 'HISTORY' },
          suggested_action: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <MemoryRouter initialEntries={['/inicio']}>
        <AuthProvider client={client} initialUser={USER_PROFILE}>
          <Routes>
            <Route path="*" element={<LocationProbe />} />
          </Routes>
          <AssistantWidget client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Abrir asistente de navegación' }));
    expect(screen.getByRole('button', { name: 'Activar respuestas en voz' })).toBeVisible();

    const micBtn = screen.getByRole('button', { name: 'Dictar consulta por voz' });
    fireEvent.click(micBtn);

    expect(speechState.lang).toBe('es-PE');
    expect(screen.getByText(/Escuchando…/i)).toBeVisible();

    act(() => {
      speechState.onresult?.({
        results: [{ isFinal: true, 0: { transcript: 'Llévame a mi historial' } }],
      });
      speechState.onend?.();
    });

    // Se envía en automático al finalizar el dictado y navega
    await waitFor(() => {
      expect(screen.getByTestId('current-path')).toHaveTextContent('/historial');
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Responde automáticamente en audio (modo manos libres)
    await waitFor(() => {
      expect(speakSpy).toHaveBeenCalledTimes(1);
    });
    expect(spokenUtterances[0]?.text).toBe('Te llevo a tu historial de diagnósticos.');

    // También permite pulsar Escuchar manualmente en cualquier burbuja
    const listenButtons = screen.getAllByRole('button', { name: 'Escuchar respuesta' });
    fireEvent.click(listenButtons[0]);
    expect(speakSpy).toHaveBeenCalledTimes(2);
  });

  test('degrada limpiamente ante 503 ASSISTANT_UNAVAILABLE y 429, y cierra con Escape', async () => {
    const client = new AgroHttpClient('');
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 'ASSISTANT_UNAVAILABLE',
            message: 'Asistente no disponible',
            correlation_id: '99999999-9999-4999-8999-999999999999',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 'RATE_LIMITED',
            message: 'Demasiadas solicitudes',
          }),
          { status: 429, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    render(
      <MemoryRouter initialEntries={['/inicio']}>
        <AuthProvider client={client} initialUser={USER_PROFILE}>
          <AssistantWidget client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Abrir asistente de navegación' }));
    fireEvent.click(screen.getByRole('button', { name: 'Llévame a mi historial' }));

    await waitFor(() => {
      expect(
        screen.getByText(/El asistente no está disponible en este momento/i),
      ).toBeVisible();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Quiero subir una nueva foto' }));
    await waitFor(() => {
      expect(screen.getByText(/límite temporal de consultas al asistente/i)).toBeVisible();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Escape cierra el diálogo
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('no se renderiza cuando el usuario no está autenticado', () => {
    const client = new AgroHttpClient('');
    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider client={client}>
          <AssistantWidget client={client} />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.queryByRole('button', { name: 'Abrir asistente de navegación' })).toBeNull();
  });
});
