// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { AdminDiagnosesPage } from '../src/features/admin/AdminDiagnosesPage';
import { AgroHttpClient } from '../src/shared/api/httpClient';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const DIAG_ID = 'aaaa1111-1111-4111-8111-111111111111';

describe('Etapa 3 (4.3) — Supervisión de diagnósticos y foto auditada D-19 (/admin/diagnosticos)', () => {
  test('carga solo metadatos sin pedir imágenes y solicita /image únicamente tras clic explícito revocando blob al cerrar', async () => {
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:audited-photo-1');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const client = new AgroHttpClient('');
    client.setSessionTokens({ accessToken: 'admin-tok', csrfToken: 'admin-csrf' });

    const seenUrls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      seenUrls.push(url);
      if (url.startsWith('/api/v1/admin/diagnoses?')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: DIAG_ID,
                owner_id: '22222222-2222-4222-8222-222222222222',
                status: 'NO_CONCLUYENTE',
                reason_code: 'LOW_CONFIDENCE',
                created_at: '2026-11-24T15:00:00Z',
                updated_at: '2026-11-24T15:01:00Z',
              },
            ],
            next_cursor: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === `/api/v1/admin/diagnoses/${DIAG_ID}/image`) {
        const headers = new Headers(init?.headers);
        expect(headers.get('Authorization')).toBe('Bearer admin-tok');
        return new Response(new Blob(['jpeg-audited'], { type: 'image/jpeg' }), { status: 200 });
      }
      return new Response(null, { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/admin/diagnosticos']}>
        <AdminDiagnosesPage client={client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('AG-AAAA1111').length).toBeGreaterThan(0);
    });

    // Invariante D-19: CERO peticiones de imagen al listar metadatos
    expect(seenUrls.some((u) => u.includes('/image'))).toBe(false);
    expect(createUrlSpy).not.toHaveBeenCalled();

    // Clic explícito para abrir la fotografía auditada
    fireEvent.click(screen.getAllByRole('button', { name: /Ver fotografía \(acción auditada\)/i })[0]);

    await waitFor(() => {
      const img = screen.getByAltText(/Fotografía auditada del diagnóstico AG-AAAA1111/i) as HTMLImageElement;
      expect(img.src).toBe('blob:audited-photo-1');
    });
    expect(
      within(screen.getByRole('dialog')).getByText(/ADMIN_VIEW_DIAGNOSIS_IMAGE/i),
    ).toBeVisible();
    expect(seenUrls).toContain(`/api/v1/admin/diagnoses/${DIAG_ID}/image`);

    // Cerrar con Escape debe desmontar el visor y revocar el Object URL
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:audited-photo-1');
  });
});
