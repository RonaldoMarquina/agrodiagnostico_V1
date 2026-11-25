// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { AuthProvider, useAuth } from '../src/app/providers/AuthProvider';
import { AgroHttpClient } from '../src/shared/api/httpClient';
import type { ProfileResponse } from '../src/shared/api/types';
import {
  createInMemoryQueueBackend,
  OfflineDiagnosisQueue,
  offlineDiagnosisQueue,
  PENDING_UPLOAD_TTL_MS,
} from '../src/shared/lib/offlineQueue';

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  await offlineDiagnosisQueue.clearAll();
});

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const IDEMPOTENCY_UUID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const PROFILE_A: ProfileResponse = {
  id: USER_A,
  email: 'maria@agro.test',
  display_name: 'María Quispe',
  role: 'USER',
  created_at: '2026-11-24T12:00:00Z',
};

describe('Etapa 1 (2.2) — Cola local consentida en IndexedDB (offlineQueue.ts)', () => {
  test('rechaza guardar sin consentimiento explícito del usuario', async () => {
    const queue = new OfflineDiagnosisQueue(createInMemoryQueueBackend());
    await expect(
      queue.saveConsentedUpload({
        userConsented: false,
        ownerUserId: USER_A,
        idempotencyKey: IDEMPOTENCY_UUID,
        imageBlob: new Blob(['img'], { type: 'image/jpeg' }),
        fileName: 'hoja.jpg',
        mimeType: 'image/jpeg',
      }),
    ).rejects.toThrow(/consentimiento explícito/i);
  });

  test('conserva exactamente la misma Idempotency-Key UUID y almacena cero credenciales', async () => {
    const backend = createInMemoryQueueBackend();
    const queue = new OfflineDiagnosisQueue(backend);
    const t0 = 1_700_000_000_000;

    const saved = await queue.saveConsentedUpload({
      userConsented: true,
      ownerUserId: USER_A,
      idempotencyKey: IDEMPOTENCY_UUID,
      cropCode: 'POTATO',
      notes: 'Manchas oscuras en hojas inferiores',
      imageBlob: new Blob(['optimized-bytes'], { type: 'image/jpeg' }),
      fileName: 'papa.jpg',
      mimeType: 'image/jpeg',
      now: t0,
    });

    expect(saved.idempotencyKey).toBe(IDEMPOTENCY_UUID);
    expect(saved.expiresAt).toBe(t0 + PENDING_UPLOAD_TTL_MS);

    const listed = await queue.listForOwner(USER_A, t0 + 60_000);
    expect(listed.items).toHaveLength(1);
    expect(listed.items[0].idempotencyKey).toBe(IDEMPOTENCY_UUID);
    expect(listed.purgedExpiredCount).toBe(0);

    const recordKeys = Object.keys(listed.items[0]).sort();
    expect(recordKeys).toEqual([
      'createdAt',
      'cropCode',
      'expiresAt',
      'fileName',
      'idempotencyKey',
      'imageBlob',
      'mimeType',
      'notes',
      'ownerUserId',
      'sizeBytes',
    ]);

    // Al completar o descartar, se elimina por su misma clave idempotente
    await queue.remove(IDEMPOTENCY_UUID);
    expect((await queue.listForOwner(USER_A, t0 + 120_000)).items).toHaveLength(0);
  });

  test('purga automáticamente registros vencidos tras 24 horas y aísla por propietario', async () => {
    const queue = new OfflineDiagnosisQueue(createInMemoryQueueBackend());
    const t0 = 1_700_000_000_000;

    await queue.saveConsentedUpload({
      userConsented: true,
      ownerUserId: USER_A,
      idempotencyKey: IDEMPOTENCY_UUID,
      imageBlob: new Blob(['old-img'], { type: 'image/jpeg' }),
      fileName: 'vieja.jpg',
      mimeType: 'image/jpeg',
      now: t0,
    });

    // Otro usuario en el mismo dispositivo nunca ve el archivo de USER_A y se limpia
    const seenByB = await queue.listForOwner(USER_B, t0 + 10_000);
    expect(seenByB.items).toHaveLength(0);

    // Volvemos a guardar para USER_A y avanzamos el reloj 24 h + 1 ms
    await queue.saveConsentedUpload({
      userConsented: true,
      ownerUserId: USER_A,
      idempotencyKey: IDEMPOTENCY_UUID,
      imageBlob: new Blob(['expiring-img'], { type: 'image/jpeg' }),
      fileName: 'caduca.jpg',
      mimeType: 'image/jpeg',
      now: t0,
    });

    const after24h = await queue.listForOwner(USER_A, t0 + PENDING_UPLOAD_TTL_MS + 1);
    expect(after24h.items).toHaveLength(0);
    expect(after24h.purgedExpiredCount).toBe(1);
  });

  test('cerrar sesión en AuthProvider purga automáticamente la cola local global', async () => {
    await offlineDiagnosisQueue.saveConsentedUpload({
      userConsented: true,
      ownerUserId: USER_A,
      idempotencyKey: IDEMPOTENCY_UUID,
      imageBlob: new Blob(['pending'], { type: 'image/jpeg' }),
      fileName: 'pendiente.jpg',
      mimeType: 'image/jpeg',
    });

    expect((await offlineDiagnosisQueue.listForOwner(USER_A)).items).toHaveLength(1);

    const client = new AgroHttpClient('');
    client.setSessionTokens({ accessToken: 'tok', csrfToken: 'csrf' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));

    function LogoutTrigger() {
      const { logout } = useAuth();
      return (
        <button type="button" onClick={() => void logout()}>
          Salir ahora
        </button>
      );
    }

    render(
      <AuthProvider client={client} initialUser={PROFILE_A}>
        <LogoutTrigger />
      </AuthProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Salir ahora' }));

    await waitFor(async () => {
      const remaining = await offlineDiagnosisQueue.listForOwner(USER_A);
      expect(remaining.items).toHaveLength(0);
    });
  });
});
