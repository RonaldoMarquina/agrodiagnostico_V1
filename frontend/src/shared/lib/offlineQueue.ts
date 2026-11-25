import { registerLogoutCleaner } from '../../app/providers/AuthProvider';
import type { CropCode } from '../api/types';
import { createUuid } from './correlation';

export const OFFLINE_QUEUE_DB_NAME = 'agrodiagnostico_pending_uploads';
export const OFFLINE_QUEUE_DB_VERSION = 1;
export const OFFLINE_QUEUE_STORE_NAME = 'pending_diagnoses';
export const PENDING_UPLOAD_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas exactas

/**
 * Registro almacenado en IndexedDB únicamente tras consentimiento explícito del usuario.
 * Invariante de seguridad (§14.1): jamás almacena tokens, contraseñas ni credenciales.
 */
export interface PendingDiagnosisUpload {
  idempotencyKey: string;
  ownerUserId: string;
  cropCode?: CropCode | null;
  notes: string;
  imageBlob: Blob;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: number;
  expiresAt: number;
}

export interface SaveConsentedUploadInput {
  userConsented: boolean;
  ownerUserId: string;
  idempotencyKey?: string;
  cropCode?: CropCode | null;
  notes?: string;
  imageBlob: Blob;
  fileName: string;
  mimeType: string;
  now?: number;
}

export interface PendingUploadsListResult {
  items: PendingDiagnosisUpload[];
  purgedExpiredCount: number;
}

export interface OfflineQueueBackend {
  put(record: PendingDiagnosisUpload): Promise<void>;
  getAll(): Promise<PendingDiagnosisUpload[]>;
  delete(idempotencyKey: string): Promise<void>;
  clear(): Promise<void>;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sanitizeRecord(record: PendingDiagnosisUpload): PendingDiagnosisUpload {
  // Lista blanca estricta de campos: garantiza cero fuga de credenciales o propiedades extra.
  return {
    idempotencyKey: record.idempotencyKey,
    ownerUserId: record.ownerUserId,
    cropCode: record.cropCode ?? null,
    notes: record.notes,
    imageBlob: record.imageBlob,
    fileName: record.fileName,
    mimeType: record.mimeType,
    sizeBytes: record.sizeBytes,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
  };
}

export function createInMemoryQueueBackend(): OfflineQueueBackend {
  const store = new Map<string, PendingDiagnosisUpload>();
  return {
    async put(record) {
      store.set(record.idempotencyKey, sanitizeRecord(record));
    },
    async getAll() {
      return Array.from(store.values()).map(sanitizeRecord);
    },
    async delete(idempotencyKey) {
      store.delete(idempotencyKey);
    },
    async clear() {
      store.clear();
    },
  };
}

export function createIndexedDbQueueBackend(
  idbFactory?: IDBFactory,
): OfflineQueueBackend {
  const factory =
    idbFactory ?? (typeof globalThis !== 'undefined' ? globalThis.indexedDB : undefined);

  if (!factory) {
    return createInMemoryQueueBackend();
  }

  function openDatabase(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = factory!.open(OFFLINE_QUEUE_DB_NAME, OFFLINE_QUEUE_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(OFFLINE_QUEUE_STORE_NAME)) {
          const objectStore = db.createObjectStore(OFFLINE_QUEUE_STORE_NAME, {
            keyPath: 'idempotencyKey',
          });
          objectStore.createIndex('ownerUserId', 'ownerUserId', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () =>
        reject(request.error ?? new Error('No se pudo abrir la cola local en IndexedDB.'));
    });
  }

  async function withStore<T>(
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    const db = await openDatabase();
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(OFFLINE_QUEUE_STORE_NAME, mode);
        const store = tx.objectStore(OFFLINE_QUEUE_STORE_NAME);
        const req = run(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('Error operando la cola local.'));
        tx.onabort = () => reject(tx.error ?? new Error('Transacción cancelada en cola local.'));
      });
    } finally {
      db.close();
    }
  }

  return {
    async put(record) {
      await withStore('readwrite', (store) => store.put(sanitizeRecord(record)));
    },
    async getAll() {
      const rows = await withStore<PendingDiagnosisUpload[]>('readonly', (store) => store.getAll());
      return rows.map(sanitizeRecord);
    },
    async delete(idempotencyKey) {
      await withStore('readwrite', (store) => store.delete(idempotencyKey));
    },
    async clear() {
      await withStore('readwrite', (store) => store.clear());
    },
  };
}

export class OfflineDiagnosisQueue {
  private readonly backend: OfflineQueueBackend;

  constructor(backend?: OfflineQueueBackend) {
    this.backend = backend ?? createIndexedDbQueueBackend();
  }

  /**
   * Guarda una fotografía optimizada pendiente ÚNICAMENTE tras consentimiento explícito.
   * Conserva exactamente la misma Idempotency-Key UUID para futuros reintentos.
   */
  async saveConsentedUpload(input: SaveConsentedUploadInput): Promise<PendingDiagnosisUpload> {
    if (!input.userConsented) {
      throw new Error('Se requiere consentimiento explícito del usuario para guardar en cola local.');
    }
    if (!input.ownerUserId.trim()) {
      throw new Error('Se requiere el identificador del propietario para guardar en cola local.');
    }

    const key = input.idempotencyKey ?? createUuid();
    if (!UUID_REGEX.test(key)) {
      throw new Error('La clave de idempotencia debe ser un UUID válido.');
    }

    const createdAt = input.now ?? Date.now();
    const record: PendingDiagnosisUpload = sanitizeRecord({
      idempotencyKey: key,
      ownerUserId: input.ownerUserId,
      cropCode: input.cropCode ?? null,
      notes: (input.notes ?? '').slice(0, 500),
      imageBlob: input.imageBlob,
      fileName: input.fileName,
      mimeType: input.mimeType,
      sizeBytes: input.imageBlob.size,
      createdAt,
      expiresAt: createdAt + PENDING_UPLOAD_TTL_MS,
    });

    await this.backend.put(record);
    return record;
  }

  /**
   * Lista los envíos pendientes del usuario propietario, purgando automáticamente
   * cualquier elemento vencido (> 24 h) o perteneciente a otro usuario en este dispositivo.
   */
  async listForOwner(
    ownerUserId: string,
    now: number = Date.now(),
  ): Promise<PendingUploadsListResult> {
    const all = await this.backend.getAll();
    const activeForOwner: PendingDiagnosisUpload[] = [];
    let purgedExpiredCount = 0;

    for (const item of all) {
      if (item.expiresAt <= now) {
        await this.backend.delete(item.idempotencyKey);
        if (item.ownerUserId === ownerUserId) {
          purgedExpiredCount += 1;
        }
        continue;
      }
      if (item.ownerUserId !== ownerUserId) {
        await this.backend.delete(item.idempotencyKey);
        continue;
      }
      activeForOwner.push(item);
    }

    activeForOwner.sort((a, b) => b.createdAt - a.createdAt);
    return {
      items: activeForOwner,
      purgedExpiredCount,
    };
  }

  async remove(idempotencyKey: string): Promise<void> {
    await this.backend.delete(idempotencyKey);
  }

  async clearAll(): Promise<void> {
    await this.backend.clear();
  }
}

export const offlineDiagnosisQueue = new OfflineDiagnosisQueue();

// Purga automática de la cola local al cerrar sesión o vencer la sesión (§14.1).
registerLogoutCleaner(() => offlineDiagnosisQueue.clearAll());
