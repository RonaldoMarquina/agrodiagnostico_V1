// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { AdminDashboardPage } from '../src/features/admin/AdminDashboardPage';
import { AgroHttpClient } from '../src/shared/api/httpClient';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SAMPLE_METRICS = {
  from_utc: '2026-10-25T21:00:00Z',
  to_utc: '2026-11-24T21:00:00Z',
  total: 10,
  by_status: {
    PENDIENTE: 1,
    PROCESANDO: 0,
    COMPLETADO: 6,
    NO_CONCLUYENTE: 2,
    FALLIDO: 1,
    CANCELADO: 0,
  },
  by_inconclusive_reason: {
    LOW_CONFIDENCE: 2,
  },
  average_confidence: 0.84,
  daily_series: [
    { date: '2026-11-23', total: 4, completed: 3, inconclusive: 1, failed: 0 },
    { date: '2026-11-24', total: 6, completed: 3, inconclusive: 1, failed: 1 },
  ],
};

describe('Etapa 3 (4.1) — Resumen administrativo (/admin)', () => {
  test('carga KPIs, semicírculo SVG, serie diaria SVG y actualiza rango temporal', async () => {
    const client = new AgroHttpClient('');
    const seenUrls: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      seenUrls.push(String(input));
      return new Response(JSON.stringify(SAMPLE_METRICS), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AdminDashboardPage client={client} />
      </MemoryRouter>,
    );

    expect(screen.getByText('Calculando métricas operativas...')).toBeVisible();

    await waitFor(() => {
      expect(screen.getByText('84%')).toBeVisible();
    });

    expect(screen.getByRole('img', { name: /Distribución de 10 diagnósticos por estado/i })).toBeVisible();
    expect(screen.getByRole('img', { name: /Serie diaria de diagnósticos/i })).toBeVisible();
    expect(screen.getByText('LOW_CONFIDENCE')).toBeVisible();

    // Cambiar ventana a 7 días
    fireEvent.click(screen.getByRole('button', { name: '7 días' }));
    await waitFor(() => {
      expect(seenUrls.length).toBeGreaterThanOrEqual(2);
    });
    expect(seenUrls[0]).toContain('/api/v1/admin/metrics/summary?from=');
  });

  test('muestra estado vacío cuando total es 0 y estado de error con código de soporte', async () => {
    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ...SAMPLE_METRICS,
          total: 0,
          by_status: {
            PENDIENTE: 0,
            PROCESANDO: 0,
            COMPLETADO: 0,
            NO_CONCLUYENTE: 0,
            FALLIDO: 0,
            CANCELADO: 0,
          },
          by_inconclusive_reason: {},
          average_confidence: null,
          daily_series: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const first = render(
      <MemoryRouter initialEntries={['/admin']}>
        <AdminDashboardPage client={client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Sin diagnósticos en la ventana seleccionada' }),
      ).toBeVisible();
    });
    first.unmount();

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 'INTERNAL_ERROR',
          message: 'Error',
          correlation_id: '12121212-1212-4121-8121-121212121212',
        }),
        { status: 500, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AdminDashboardPage client={client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByText('Tuvimos un problema. Inténtalo de nuevo en unos minutos.'),
      ).toBeVisible();
    });
    expect(screen.getByText('12121212-1212-4121-8121-121212121212')).toBeInTheDocument();
  });
});
