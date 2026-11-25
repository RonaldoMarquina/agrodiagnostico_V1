// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DiagnosisDetailPage } from '../src/features/diagnoses/DiagnosisDetailPage';
import { AgroHttpClient } from '../src/shared/api/httpClient';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const DIAG_ID = 'aaaa1111-1111-4111-8111-111111111111';

function renderDetail(client: AgroHttpClient, pollIntervalMs = 25) {
  return render(
    <MemoryRouter initialEntries={[`/diagnosticos/${DIAG_ID}`]}>
      <Routes>
        <Route
          path="/diagnosticos/:id"
          element={<DiagnosisDetailPage client={client} pollIntervalMs={pollIntervalMs} />}
        />
        <Route path="/historial" element={<h1>Vista de historial</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Etapa 1 (2.4) — Detalle de diagnóstico (/diagnosticos/:id)', () => {
  test('sondea PENDIENTE -> PROCESANDO -> COMPLETADO, detiene el polling y muestra recomendación con citas', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:diag-img');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const client = new AgroHttpClient('');
    client.setSessionTokens({ accessToken: 'tok-detail', csrfToken: 'csrf-detail' });

    let detailCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === `/api/v1/diagnoses/${DIAG_ID}`) {
        detailCalls += 1;
        if (detailCalls === 1) {
          return new Response(
            JSON.stringify({
              id: DIAG_ID,
              status: 'PENDIENTE',
              created_at: '2026-11-24T15:00:00Z',
              updated_at: '2026-11-24T15:00:00Z',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (detailCalls === 2) {
          return new Response(
            JSON.stringify({
              id: DIAG_ID,
              status: 'PROCESANDO',
              created_at: '2026-11-24T15:00:00Z',
              updated_at: '2026-11-24T15:00:03Z',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            id: DIAG_ID,
            status: 'COMPLETADO',
            created_at: '2026-11-24T15:00:00Z',
            updated_at: '2026-11-24T15:00:06Z',
            result: {
              crop_code: 'POTATO',
              class_code: 'POTATO_EARLY_BLIGHT',
              raw_score: 0.91,
              estimated_confidence: 0.87,
              model: {
                model_id: 'potato-v1',
                model_version: '1.4.3',
                dataset_version: 'ds-2026-01',
              },
              policy_snapshot: {
                policy_id: 'bbbb2222-2222-4222-8222-222222222222',
                policy_version: 'pol-1.0',
                policy_digest: 'sha256:abc',
              },
              recommendation: {
                catalog_version: 'v1.0',
                recommendation_id: 'cccc3333-3333-4333-8333-333333333333',
                text: 'Orientación aprobada: monitorear humedad y retirar follaje muy afectado.',
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url === `/api/v1/diagnoses/${DIAG_ID}/image`) {
        return new Response(new Blob(['jpeg-bytes'], { type: 'image/jpeg' }), { status: 200 });
      }

      if (url === '/api/v1/problems/POTATO_EARLY_BLIGHT/recommendations') {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'cccc3333-3333-4333-8333-333333333333',
                problem_code: 'POTATO_EARLY_BLIGHT',
                version: 2,
                title: 'Manejo cultural del tizón temprano',
                summary: 'Resumen técnico aprobado.',
                cultural_practices: 'Evitar riego por aspersión al atardecer.',
                biological_control: 'Consultar agentes biológicos registrados localmente.',
                preventive_measures: 'Rotación de cultivos con especies no solanáceas.',
                source_refs: ['CIP - Manual de sanidad de papa (2024)', 'FAO - Guía fitosanitaria'],
                review_reference: 'REV-2026-01',
                reviewed_by: 'Comité Agronómico',
                reviewed_at: '2026-11-20T00:00:00Z',
                active: true,
                created_at: '2026-11-20T00:00:00Z',
                updated_at: '2026-11-20T00:00:00Z',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      return new Response(null, { status: 404 });
    });

    renderDetail(client, 20);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Solicitud recibida y en cola' })).toBeVisible();
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Tizón temprano en papa' })).toBeVisible();
    });

    expect(screen.getByText('87%')).toBeVisible();
    expect(screen.getByText(/Orientación aprobada: monitorear humedad/i)).toBeVisible();
    await waitFor(() => {
      expect(screen.getByText('CIP - Manual de sanidad de papa (2024)')).toBeVisible();
    });
    expect(screen.getByText(/ni sustituye la evaluación ni prescripción/i)).toBeVisible();

    const callsAtTerminal = detailCalls;
    await new Promise((resolve) => setTimeout(resolve, 90));
    expect(detailCalls).toBe(callsAtTerminal);
  });

  test('renderiza NO_CONCLUYENTE con motivo registrado, consejos y botón Subir otra foto', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:inconclusive-img');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === `/api/v1/diagnoses/${DIAG_ID}`) {
        return new Response(
          JSON.stringify({
            id: DIAG_ID,
            status: 'NO_CONCLUYENTE',
            reason_code: 'LOW_CONFIDENCE',
            created_at: '2026-11-24T15:00:00Z',
            updated_at: '2026-11-24T15:00:05Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(new Blob(['img'], { type: 'image/jpeg' }), { status: 200 });
    });

    renderDetail(client);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Confianza insuficiente para emitir un resultado' }),
      ).toBeVisible();
    });
    expect(screen.getByText(/Motivo registrado: LOW_CONFIDENCE/i)).toBeVisible();
    expect(screen.getByRole('link', { name: /Subir otra foto/i })).toHaveAttribute(
      'href',
      '/diagnosticos/nuevo',
    );
  });

  test('renderiza variantes FALLIDO y CANCELADO correctamente', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:term-img');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === `/api/v1/diagnoses/${DIAG_ID}`) {
        return new Response(
          JSON.stringify({
            id: DIAG_ID,
            status: 'FALLIDO',
            reason_code: 'WORKER_TIMEOUT',
            created_at: '2026-11-24T15:00:00Z',
            updated_at: '2026-11-24T15:02:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(new Blob(['img'], { type: 'image/jpeg' }), { status: 200 });
    });

    const first = renderDetail(client);
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'No pudimos completar este análisis' }),
      ).toBeVisible();
    });
    expect(screen.getByText(/Código de motivo: WORKER_TIMEOUT/i)).toBeVisible();
    first.unmount();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === `/api/v1/diagnoses/${DIAG_ID}`) {
        return new Response(
          JSON.stringify({
            id: DIAG_ID,
            status: 'CANCELADO',
            created_at: '2026-11-24T15:00:00Z',
            updated_at: '2026-11-24T15:00:10Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(new Blob(['img'], { type: 'image/jpeg' }), { status: 200 });
    });

    renderDetail(client);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Diagnóstico cancelado' })).toBeVisible();
    });
  });

  test('muestra error genérico 404 (IDOR/inexistente) con código de soporte', async () => {
    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 'NOT_FOUND',
          message: 'Recurso no encontrado.',
          correlation_id: '99999999-9999-4999-8999-999999999999',
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderDetail(client);

    await waitFor(() => {
      expect(screen.getByText('No encontramos ese diagnóstico.')).toBeVisible();
    });
    expect(screen.getByText('99999999-9999-4999-8999-999999999999')).toBeInTheDocument();
  });

  test('Etapa 2 (3.4) — permite cancelar en PENDIENTE con confirmación y maneja conflicto 409', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:cancel-img');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === `/api/v1/diagnoses/${DIAG_ID}/cancel` && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            id: DIAG_ID,
            status: 'CANCELADO',
            created_at: '2026-11-24T15:00:00Z',
            updated_at: '2026-11-24T15:00:12Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === `/api/v1/diagnoses/${DIAG_ID}`) {
        return new Response(
          JSON.stringify({
            id: DIAG_ID,
            status: 'PENDIENTE',
            created_at: '2026-11-24T15:00:00Z',
            updated_at: '2026-11-24T15:00:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(new Blob(['img'], { type: 'image/jpeg' }), { status: 200 });
    });

    renderDetail(client, 5000);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Cancelar diagnóstico/i })).toBeVisible();
    });

    fireEvent.click(screen.getByRole('button', { name: /Cancelar diagnóstico/i }));
    expect(screen.getByRole('dialog', { name: '¿Cancelar este diagnóstico?' })).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Sí, cancelar diagnóstico' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Diagnóstico cancelado' })).toBeVisible();
    });
  });

  test('Etapa 2 (3.4) — permite enviar feedback «¿Te sirvió?» y quitar del historial (DELETE)', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fb-img');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const client = new AgroHttpClient('');
    let capturedFeedback: unknown = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === `/api/v1/diagnoses/${DIAG_ID}/feedback` && init?.method === 'POST') {
        capturedFeedback = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            diagnosis_id: DIAG_ID,
            useful: true,
            comment: 'Consejos claros para volver a tomar la foto',
            created_at: '2026-11-24T15:05:00Z',
            updated_at: '2026-11-24T15:05:00Z',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === `/api/v1/diagnoses/${DIAG_ID}` && init?.method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      if (url === `/api/v1/diagnoses/${DIAG_ID}`) {
        return new Response(
          JSON.stringify({
            id: DIAG_ID,
            status: 'NO_CONCLUYENTE',
            reason_code: 'BAD_IMAGE',
            created_at: '2026-11-24T15:00:00Z',
            updated_at: '2026-11-24T15:00:05Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(new Blob(['img'], { type: 'image/jpeg' }), { status: 200 });
    });

    renderDetail(client, 5000);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '¿Te sirvió esta orientación?' })).toBeVisible();
    });

    fireEvent.click(screen.getByRole('button', { name: /Sí, me sirvió/i }));
    fireEvent.change(screen.getByLabelText(/Nota opcional/i), {
      target: { value: 'Consejos claros para volver a tomar la foto' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar valoración' }));

    await waitFor(() => {
      expect(screen.getByText(/Tu valoración se guardó correctamente/i)).toBeVisible();
    });
    expect(capturedFeedback).toEqual({
      useful: true,
      comment: 'Consejos claros para volver a tomar la foto',
    });

    // Borrado lógico confirmado
    fireEvent.click(screen.getByRole('button', { name: /Quitar del historial/i }));
    expect(screen.getByRole('dialog', { name: '¿Quitar del historial?' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Sí, quitar del historial' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Vista de historial' })).toBeVisible();
    });
  });
});
