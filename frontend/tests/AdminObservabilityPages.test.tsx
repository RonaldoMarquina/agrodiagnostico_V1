// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { AdminAuditPage } from '../src/features/admin/AdminAuditPage';
import { AdminModelsPage } from '../src/features/admin/AdminModelsPage';
import { AdminMonitoringPage } from '../src/features/admin/AdminMonitoringPage';
import { AgroHttpClient } from '../src/shared/api/httpClient';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Etapa 3 (4.5) — Auditoría, Modelos IA (solo lectura) y Monitoreo', () => {
  test('Auditoría consulta Identity y Diagnosis por separado con filtros y cursores independientes', async () => {
    const client = new AgroHttpClient('');
    const seenUrls: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      seenUrls.push(url);
      if (url.startsWith('/api/v1/admin/audit/identity')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: '11111111-1111-4111-8111-111111111111',
                action: 'USER_BLOCKED',
                actor_id: 'aaaa1111-1111-4111-8111-111111111111',
                target_id: 'bbbb2222-2222-4222-8222-222222222222',
                correlation_id: 'cccc3333-3333-4333-8333-333333333333',
                legacy: false,
                details: { reason: 'Soporte' },
                created_at: '2026-11-24T15:00:00Z',
              },
            ],
            next_cursor: 'id-cursor-2',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.startsWith('/api/v1/admin/audit/diagnosis')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: '22222222-2222-4222-8222-222222222222',
                actor_id: 'aaaa1111-1111-4111-8111-111111111111',
                action: 'ADMIN_VIEW_DIAGNOSIS_IMAGE',
                target_type: 'diagnosis',
                target_id: 'dddd4444-4444-4444-8444-444444444444',
                correlation_id: 'eeee5555-5555-4555-8555-555555555555',
                details: { content_type: 'image/jpeg' },
                created_at: '2026-11-24T16:00:00Z',
              },
            ],
            next_cursor: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/admin/auditoria']}>
        <AdminAuditPage client={client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('USER_BLOCKED')).toBeVisible();
    });

    // Cambiar a pestaña Diagnosis
    fireEvent.click(screen.getByRole('tab', { name: /Auditoría Diagnosis/i }));
    await waitFor(() => {
      expect(screen.getByText('ADMIN_VIEW_DIAGNOSIS_IMAGE')).toBeVisible();
    });

    expect(seenUrls.some((u) => u.startsWith('/api/v1/admin/audit/identity'))).toBe(true);
    expect(seenUrls.some((u) => u.startsWith('/api/v1/admin/audit/diagnosis'))).toBe(true);
  });

  test('Modelos IA respeta REAL_INFERENCE_AUTHORIZED=false en modo estrictamente solo lectura', async () => {
    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          real_inference_authorized: false,
          runtime_status: 'INACTIVE_GATE_BLOCKED',
          active_model: null,
          active_policy_version: 'pol-1.0',
          historical_versions: [
            {
              model_id: 'potato-cand',
              model_version: '1.4.3',
              dataset_version: 'ds-2026-01',
              diagnoses_count: 12,
              last_used_at: '2026-11-24T12:00:00Z',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <MemoryRouter initialEntries={['/admin/modelos']}>
        <AdminModelsPage client={client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('INACTIVE_GATE_BLOCKED').length).toBeGreaterThan(0);
    });
    expect(screen.getByText('Ninguno (null)')).toBeVisible();
    expect(screen.getByText('potato-cand')).toBeVisible();
    expect(screen.getByText('v1.4.3')).toBeVisible();
    // Sin botones de activación ni promoción
    expect(screen.queryByRole('button', { name: /activar|promover|desplegar/i })).toBeNull();
  });

  test('Modelos IA permite pausar y reanudar con motivo auditado cuando la inferencia está autorizada', async () => {
    const client = new AgroHttpClient('');
    const seenCalls: { url: string; method: string; body?: unknown }[] = [];

    const policySummary = {
      id: 'aaaa1111-1111-4111-8111-111111111111',
      policy_version: '1.5.0-local.14',
      model_id: 'agrodiagnostico-effnetb0-r13-cpu',
      model_version: 'v1.5.0-dev.13',
      dataset_version: '1.5.0-run13',
      active: true,
      activated_at: '2026-12-04T10:00:00Z',
      retired_at: null,
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      seenCalls.push({ url, method, body });

      if (url === '/api/v1/admin/models' && method === 'GET') {
        return new Response(
          JSON.stringify({
            real_inference_authorized: true,
            runtime_status: 'AUTHORIZED',
            active_model: {
              model_id: policySummary.model_id,
              model_version: policySummary.model_version,
              dataset_version: policySummary.dataset_version,
            },
            active_policy_version: policySummary.policy_version,
            publication_control: {
              can_pause: true,
              can_resume: false,
              paused: false,
              latest_policy: policySummary,
              last_change: null,
            },
            historical_versions: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url === '/api/v1/admin/models/pause' && method === 'POST') {
        return new Response(
          JSON.stringify({
            real_inference_authorized: true,
            runtime_status: 'PAUSED',
            active_model: null,
            active_policy_version: null,
            publication_control: {
              can_pause: false,
              can_resume: true,
              paused: true,
              latest_policy: { ...policySummary, active: false, retired_at: '2026-12-04T19:30:00Z' },
              last_change: {
                action: 'POLICY_RETIRED',
                reason: (body as { reason: string }).reason,
                actor_id: '11111111-1111-4111-8111-111111111111',
                created_at: '2026-12-04T19:30:00Z',
              },
            },
            historical_versions: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url === '/api/v1/admin/models/resume' && method === 'POST') {
        return new Response(
          JSON.stringify({
            real_inference_authorized: true,
            runtime_status: 'AUTHORIZED',
            active_model: {
              model_id: policySummary.model_id,
              model_version: policySummary.model_version,
              dataset_version: policySummary.dataset_version,
            },
            active_policy_version: policySummary.policy_version,
            publication_control: {
              can_pause: true,
              can_resume: false,
              paused: false,
              latest_policy: policySummary,
              last_change: {
                action: 'POLICY_ACTIVATED',
                reason: (body as { reason: string }).reason,
                actor_id: '11111111-1111-4111-8111-111111111111',
                created_at: '2026-12-04T19:35:00Z',
              },
            },
            historical_versions: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/admin/modelos']}>
        <AdminModelsPage client={client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Modelo activo autorizado')).toBeVisible();
    });
    expect(screen.getByText('v1.5.0-dev.13')).toBeVisible();
    expect(screen.queryByText(/vv1\.5\.0/i)).toBeNull();

    // Pausar publicación exige motivo
    fireEvent.click(screen.getByRole('button', { name: /Pausar publicación/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirmar pausa de emergencia/i }));
    expect(screen.getByText(/mínimo 5 caracteres/i)).toBeVisible();

    fireEvent.change(screen.getByLabelText(/Motivo de la pausa/i), {
      target: { value: 'Quejas de falsos positivos en papa' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Confirmar pausa de emergencia/i }));

    await waitFor(() => {
      expect(screen.getByText('Publicación del modelo pausada')).toBeVisible();
    });
    expect(seenCalls).toContainEqual({
      url: '/api/v1/admin/models/pause',
      method: 'POST',
      body: { reason: 'Quejas de falsos positivos en papa' },
    });

    // Reanudar publicación
    fireEvent.click(screen.getByRole('button', { name: /Reanudar publicación/i }));
    fireEvent.change(screen.getByLabelText(/Motivo de la reanudación/i), {
      target: { value: 'Revisión completada y validada en campo' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Confirmar reanudación/i }));

    await waitFor(() => {
      expect(screen.getByText('Modelo activo autorizado')).toBeVisible();
    });
    expect(seenCalls).toContainEqual({
      url: '/api/v1/admin/models/resume',
      method: 'POST',
      body: { reason: 'Revisión completada y validada en campo' },
    });
  });

  test('Monitoreo muestra overall_status, servicios degradados, outbox y cuarentena', async () => {
    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          overall_status: 'DEGRADED',
          checked_at: '2026-11-24T18:00:00Z',
          services: [
            { name: 'identity', status: 'OK', optional: false, latency_ms: 12 },
            { name: 'diagnosis', status: 'OK', optional: false, latency_ms: 4 },
            { name: 'ai_inference', status: 'DEGRADED', optional: false, latency_ms: 45 },
            { name: 'notification', status: 'OK', optional: false, latency_ms: 15 },
            { name: 'assistant', status: 'DOWN', optional: true, latency_ms: null },
          ],
          outbox_pending_count: 3,
          quarantine_count: 1,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <MemoryRouter initialEntries={['/admin/monitoreo']}>
        <AdminMonitoringPage client={client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('DEGRADED')).toBeVisible();
    });
    expect(screen.getByText(/ai_inference \(DEGRADED\)/i)).toBeVisible();
    expect(screen.getByText(/assistant \(DOWN, opcional\)/i)).toBeVisible();
    expect(screen.getByText('12 ms')).toBeVisible();
    expect(screen.getByText('3')).toBeVisible();
    expect(screen.getByText('1')).toBeVisible();
  });
});
