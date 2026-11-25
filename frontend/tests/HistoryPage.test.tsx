// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { HistoryPage } from '../src/features/history/HistoryPage';
import { AgroHttpClient } from '../src/shared/api/httpClient';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const PAGE_1 = {
  items: [
    {
      id: 'aaaa1111-1111-4111-8111-111111111111',
      status: 'COMPLETADO',
      created_at: '2026-11-24T16:00:00Z',
    },
    {
      id: 'bbbb2222-2222-4222-8222-222222222222',
      status: 'NO_CONCLUYENTE',
      created_at: '2026-11-24T15:00:00Z',
    },
  ],
  next_cursor: 'cursor-page-2',
};

const PAGE_2 = {
  items: [
    {
      id: 'cccc3333-3333-4333-8333-333333333333',
      status: 'FALLIDO',
      created_at: '2026-11-24T14:00:00Z',
    },
  ],
  next_cursor: null,
};

describe('Etapa 1 (2.5) — Historial (/historial)', () => {
  test('pagina mediante cursor keyset (Siguiente y Anterior) y enlaza al detalle', async () => {
    const client = new AgroHttpClient('');
    const seenUrls: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      seenUrls.push(url);
      if (url.includes('cursor=cursor-page-2')) {
        return new Response(JSON.stringify(PAGE_2), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(PAGE_1), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(
      <MemoryRouter initialEntries={['/historial']}>
        <HistoryPage client={client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('AG-AAAA1111').length).toBeGreaterThan(0);
    });
    expect(screen.getByRole('button', { name: /Anterior/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Siguiente/i })).toBeEnabled();

    // Avanzar a página 2 usando next_cursor
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }));

    await waitFor(() => {
      expect(screen.getAllByText('AG-CCCC3333').length).toBeGreaterThan(0);
    });
    expect(screen.getByRole('button', { name: /Siguiente/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Anterior/i })).toBeEnabled();

    // Volver a página 1
    fireEvent.click(screen.getByRole('button', { name: /Anterior/i }));
    await waitFor(() => {
      expect(screen.getAllByText('AG-AAAA1111').length).toBeGreaterThan(0);
    });

    expect(seenUrls[0]).toBe('/api/v1/diagnoses?limit=20');
    expect(seenUrls[1]).toBe('/api/v1/diagnoses?limit=20&cursor=cursor-page-2');
    expect(seenUrls[2]).toBe('/api/v1/diagnoses?limit=20');
  });

  test('filtra por estado y referencia, y permite limpiar filtros', async () => {
    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(PAGE_1), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(
      <MemoryRouter initialEntries={['/historial']}>
        <HistoryPage client={client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('AG-AAAA1111').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('button', { name: /Filtros/i }));
    fireEvent.change(screen.getByLabelText('Estado'), {
      target: { value: 'NO_CONCLUYENTE' },
    });

    expect(screen.queryAllByText('AG-AAAA1111')).toHaveLength(0);
    expect(screen.getAllByText('AG-BBBB2222').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /Limpiar filtros/i }));
    expect(screen.getAllByText('AG-AAAA1111').length).toBeGreaterThan(0);
  });

  test('muestra estado vacío y estado de error con código de soporte', async () => {
    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ items: [], next_cursor: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const first = render(
      <MemoryRouter initialEntries={['/historial']}>
        <HistoryPage client={client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Todavía no tienes diagnósticos registrados' }),
      ).toBeVisible();
    });
    first.unmount();

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 'INTERNAL_ERROR',
          message: 'Error',
          correlation_id: '77777777-7777-4777-8777-777777777777',
        }),
        { status: 500, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <MemoryRouter initialEntries={['/historial']}>
        <HistoryPage client={client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByText('Tuvimos un problema. Inténtalo de nuevo en unos minutos.'),
      ).toBeVisible();
    });
    expect(screen.getByText('77777777-7777-4777-8777-777777777777')).toBeInTheDocument();
  });
});
