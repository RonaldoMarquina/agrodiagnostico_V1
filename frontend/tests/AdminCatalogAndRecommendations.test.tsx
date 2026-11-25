// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { AdminCatalogPage } from '../src/features/admin/AdminCatalogPage';
import { AdminRecommendationsPage } from '../src/features/admin/AdminRecommendationsPage';
import { AgroHttpClient } from '../src/shared/api/httpClient';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Etapa 3 (4.4) — Catálogo agrícola (/admin/catalogo)', () => {
  test('lista cultivos y condiciones, crea un cultivo y cambia estado activo', async () => {
    const client = new AgroHttpClient('');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/v1/admin/crops' && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                code: 'POTATO',
                name: 'Papa',
                active: true,
                created_at: '2026-11-20T00:00:00Z',
                updated_at: '2026-11-20T00:00:00Z',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === '/api/v1/admin/problems' && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify({ items: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === '/api/v1/admin/crops' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            ...body,
            created_at: '2026-11-24T00:00:00Z',
            updated_at: '2026-11-24T00:00:00Z',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === '/api/v1/admin/crops/POTATO' && init?.method === 'PATCH') {
        return new Response(
          JSON.stringify({
            code: 'POTATO',
            name: 'Papa',
            active: false,
            created_at: '2026-11-20T00:00:00Z',
            updated_at: '2026-11-24T01:00:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/admin/catalogo']}>
        <AdminCatalogPage client={client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('POTATO')).toBeVisible();
    });

    // Crear cultivo MAIZE
    fireEvent.click(screen.getByRole('button', { name: /Nuevo cultivo/i }));
    fireEvent.change(screen.getByLabelText('Código de cultivo'), { target: { value: 'MAIZE' } });
    fireEvent.change(screen.getByLabelText('Nombre visible'), { target: { value: 'Maíz amarillo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cultivo' }));

    await waitFor(() => {
      expect(screen.getByText('MAIZE')).toBeVisible();
    });

    // Desactivar POTATO
    fireEvent.click(screen.getAllByRole('button', { name: 'Desactivar' })[0]);
    await waitFor(() => {
      expect(screen.getByText(/Cultivo Papa actualizado a Inactivo/i)).toBeVisible();
    });
  });
});

describe('Etapa 3 (4.4) — Recomendaciones (/admin/recomendaciones)', () => {
  test('exige fuentes bibliográficas y evidencia de revisión antes de enviar y publica versión válida', async () => {
    const client = new AgroHttpClient('');
    let capturedPost: unknown = null;

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith('/api/v1/admin/recommendations') && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify({ items: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === '/api/v1/admin/recommendations' && init?.method === 'POST') {
        capturedPost = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            id: 'aaaa1111-1111-4111-8111-111111111111',
            version: 1,
            ...(capturedPost as Record<string, unknown>),
            created_at: '2026-11-24T12:00:00Z',
            updated_at: '2026-11-24T12:00:00Z',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/admin/recomendaciones']}>
        <AdminRecommendationsPage client={client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sin recomendaciones registradas' })).toBeVisible();
    });

    fireEvent.click(screen.getAllByRole('button', { name: /Nueva recomendación/i })[0]);

    // Intentar publicar SIN fuentes bibliográficas -> bloqueado por Zod
    fireEvent.change(screen.getByLabelText('Título'), {
      target: { value: 'Guía cultural para tizón temprano' },
    });
    fireEvent.change(screen.getByLabelText('Resumen orientativo'), {
      target: { value: 'Recomendación revisada sin dosis no validadas.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Publicar recomendación' }));

    expect(
      screen.getByText('Debes ingresar al menos una fuente o cita bibliográfica verificada.'),
    ).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalledWith(
      '/api/v1/admin/recommendations',
      expect.objectContaining({ method: 'POST' }),
    );

    // Completar citas y evidencia de revisión -> POST exitoso
    fireEvent.change(screen.getByLabelText(/Fuentes bibliográficas obligatorias/i), {
      target: { value: 'CIP - Manual de sanidad de papa (2024)\nFAO - Manejo integrado' },
    });
    fireEvent.change(screen.getByLabelText('Referencia de revisión'), {
      target: { value: 'ACTA-2026-07' },
    });
    fireEvent.change(screen.getByLabelText('Revisado por'), {
      target: { value: 'Ing. Ana Torres' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Publicar recomendación' }));

    await waitFor(() => {
      expect(screen.getByText(/Recomendación v1 para POTATO_EARLY_BLIGHT publicada/i)).toBeVisible();
    });
    expect(capturedPost).toMatchObject({
      problem_code: 'POTATO_EARLY_BLIGHT',
      source_refs: ['CIP - Manual de sanidad de papa (2024)', 'FAO - Manejo integrado'],
      review_reference: 'ACTA-2026-07',
      reviewed_by: 'Ing. Ana Torres',
    });
  });
});
