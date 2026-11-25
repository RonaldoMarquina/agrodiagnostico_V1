/**
 * Validación de bytes mágicos, tamaño y optimización de fotografías en cliente
 * alineada a services/diagnosis/app/domain/image.py (JPEG, PNG y WebP <= 10 MiB).
 */

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MiB exactos (10_485_760 B)
export const MAX_DECODED_PIXELS = 24_000_000; // 24 megapíxeles
export const DEFAULT_MAX_SIDE_PX = 1920;
export const DEFAULT_JPEG_QUALITY = 0.85;

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export type ImageValidationErrorCode =
  | 'EMPTY_FILE'
  | 'FILE_TOO_LARGE'
  | 'HEIC_NOT_SUPPORTED'
  | 'UNSUPPORTED_FORMAT'
  | 'CORRUPTED_IMAGE'
  | 'IMAGE_TOO_MANY_PIXELS';

export class ImageValidationError extends Error {
  readonly code: ImageValidationErrorCode;

  constructor(code: ImageValidationErrorCode, message: string) {
    super(message);
    this.name = 'ImageValidationError';
    this.code = code;
  }
}

export interface ValidatedImageMeta {
  mimeType: AllowedImageMimeType;
  sizeBytes: number;
  fileName: string;
}

export interface OptimizedImageResult {
  file: File;
  mimeType: AllowedImageMimeType;
  originalSizeBytes: number;
  optimizedSizeBytes: number;
  width: number;
  height: number;
  wasResized: boolean;
}

export interface ImageDecodeResult {
  width: number;
  height: number;
  drawToCanvas: (ctx: CanvasRenderingContext2D, targetWidth: number, targetHeight: number) => void;
  release: () => void;
}

export interface OptimizeImageOptions {
  maxSidePx?: number;
  quality?: number;
  decodeImage?: (blob: Blob) => Promise<ImageDecodeResult>;
  encodeCanvas?: (
    width: number,
    height: number,
    draw: (ctx: CanvasRenderingContext2D) => void,
    mimeType: AllowedImageMimeType,
    quality: number,
  ) => Promise<Blob>;
}

const HEIC_MIME_TYPES = new Set([
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence',
]);

const HEIC_BRANDS = ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'];

function hasHeicExtension(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith('.heic') || lower.endsWith('.heif');
}

function bytesToAscii(bytes: Uint8Array, start: number, end: number): string {
  let out = '';
  const limit = Math.min(end, bytes.length);
  for (let i = start; i < limit; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

/**
 * Detecta el formato real leyendo los primeros 32 bytes mágicos del archivo,
 * replicando la validación del servidor para rechazar extensiones falsas y HEIC.
 */
export function detectMagicMimeType(
  header: Uint8Array,
): AllowedImageMimeType | 'HEIC' | 'UNKNOWN' {
  if (header.length >= 12 && bytesToAscii(header, 4, 8) === 'ftyp') {
    const brandSlice = bytesToAscii(header, 0, 32).toLowerCase();
    if (HEIC_BRANDS.some((brand) => brandSlice.includes(brand))) {
      return 'HEIC';
    }
  }

  if (header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
    return 'image/jpeg';
  }

  if (
    header.length >= 8 &&
    header[0] === 0x89 &&
    header[1] === 0x50 &&
    header[2] === 0x4e &&
    header[3] === 0x47 &&
    header[4] === 0x0d &&
    header[5] === 0x0a &&
    header[6] === 0x1a &&
    header[7] === 0x0a
  ) {
    return 'image/png';
  }

  if (
    header.length >= 12 &&
    bytesToAscii(header, 0, 4) === 'RIFF' &&
    bytesToAscii(header, 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }

  return 'UNKNOWN';
}

async function readHeaderBytes(file: Blob): Promise<Uint8Array> {
  const slice = file.slice(0, 32);
  if (typeof slice.arrayBuffer === 'function') {
    const buffer = await slice.arrayBuffer();
    return new Uint8Array(buffer);
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error('No se pudo leer el encabezado del archivo.'));
      }
    };
    reader.onerror = () => reject(new Error('No se pudo leer el encabezado del archivo.'));
    reader.readAsArrayBuffer(slice);
  });
}

/**
 * Valida tamaño, extensión/MIME y bytes mágicos antes de procesar o subir.
 */
export async function validateImageFile(file: File): Promise<ValidatedImageMeta> {
  const fileName = file.name || 'fotografia.jpg';
  const declaredMime = (file.type || '').toLowerCase();

  if (HEIC_MIME_TYPES.has(declaredMime) || hasHeicExtension(fileName)) {
    throw new ImageValidationError(
      'HEIC_NOT_SUPPORTED',
      'El formato HEIC/HEIF aún no está habilitado en el servidor. Convierte o guarda la fotografía como JPG, PNG o WebP (hasta 10 MB).',
    );
  }

  if (file.size === 0) {
    throw new ImageValidationError(
      'EMPTY_FILE',
      'El archivo seleccionado está vacío. Elige otra fotografía.',
    );
  }

  if (file.size > MAX_IMAGE_BYTES) {
    throw new ImageValidationError(
      'FILE_TOO_LARGE',
      'La foto es demasiado grande. Selecciona una imagen de hasta 10 MB.',
    );
  }

  const header = await readHeaderBytes(file);
  const detected = detectMagicMimeType(header);

  if (detected === 'HEIC') {
    throw new ImageValidationError(
      'HEIC_NOT_SUPPORTED',
      'El archivo corresponde a una imagen HEIC/HEIF, que aún no está habilitada en el servidor. Usa JPG, PNG o WebP (hasta 10 MB).',
    );
  }

  if (detected === 'UNKNOWN') {
    throw new ImageValidationError(
      'UNSUPPORTED_FORMAT',
      'La imagen no es válida. Usa una foto JPG, PNG o WebP de hasta 10 MB.',
    );
  }

  return {
    mimeType: detected,
    sizeBytes: file.size,
    fileName,
  };
}

/**
 * Calcula las dimensiones objetivo preservando la relación de aspecto y sin ampliar imágenes pequeñas.
 */
export function computeTargetDimensions(
  width: number,
  height: number,
  maxSidePx: number = DEFAULT_MAX_SIDE_PX,
): { width: number; height: number; wasResized: boolean } {
  if (width <= 0 || height <= 0) {
    throw new ImageValidationError(
      'CORRUPTED_IMAGE',
      'No fue posible leer las dimensiones de la imagen. Selecciona otra fotografía.',
    );
  }
  const longestSide = Math.max(width, height);
  if (longestSide <= maxSidePx) {
    return { width, height, wasResized: false };
  }
  const scale = maxSidePx / longestSide;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    wasResized: true,
  };
}

async function defaultDecodeImage(blob: Blob): Promise<ImageDecodeResult> {
  if (typeof globalThis.createImageBitmap === 'function') {
    try {
      const bitmap = await globalThis.createImageBitmap(blob);
      return {
        width: bitmap.width,
        height: bitmap.height,
        drawToCanvas: (ctx, targetWidth, targetHeight) => {
          ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
        },
        release: () => {
          bitmap.close();
        },
      };
    } catch {
      throw new ImageValidationError(
        'CORRUPTED_IMAGE',
        'El archivo de imagen está dañado o no se pudo decodificar. Intenta con otra fotografía.',
      );
    }
  }

  if (typeof Image === 'undefined' || typeof URL.createObjectURL !== 'function') {
    throw new ImageValidationError(
      'CORRUPTED_IMAGE',
      'Este navegador no pudo decodificar la fotografía seleccionada.',
    );
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('decode_failed'));
      element.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      drawToCanvas: (ctx, targetWidth, targetHeight) => {
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
      },
      release: () => {
        URL.revokeObjectURL(objectUrl);
      },
    };
  } catch {
    URL.revokeObjectURL(objectUrl);
    throw new ImageValidationError(
      'CORRUPTED_IMAGE',
      'El archivo de imagen está dañado o no se pudo decodificar. Intenta con otra fotografía.',
    );
  }
}

async function defaultEncodeCanvas(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  mimeType: AllowedImageMimeType,
  quality: number,
): Promise<Blob> {
  if (typeof document === 'undefined') {
    throw new ImageValidationError(
      'CORRUPTED_IMAGE',
      'No se pudo inicializar el lienzo de optimización de imagen.',
    );
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new ImageValidationError(
      'CORRUPTED_IMAGE',
      'No se pudo inicializar el contexto gráfico para optimizar la imagen.',
    );
  }
  draw(ctx);

  const outputMime: AllowedImageMimeType = mimeType === 'image/png' ? 'image/png' : 'image/jpeg';

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(
            new ImageValidationError(
              'CORRUPTED_IMAGE',
              'No se pudo generar la fotografía optimizada.',
            ),
          );
          return;
        }
        resolve(blob);
      },
      outputMime,
      outputMime === 'image/jpeg' ? quality : undefined,
    );
  });
}

function normalizeFileName(fileName: string, mimeType: AllowedImageMimeType): string {
  const base = fileName.replace(/\.[^.]+$/, '') || 'fotografia';
  if (mimeType === 'image/png') return `${base}.png`;
  if (mimeType === 'image/webp') return `${base}.webp`;
  return `${base}.jpg`;
}

/**
 * Valida, decodifica y redimensiona en <canvas> cuando excede maxSidePx (1920 px),
 * preservando legibilidad y sin superar 10 MiB.
 */
export async function optimizeImageFile(
  file: File,
  options: OptimizeImageOptions = {},
): Promise<OptimizedImageResult> {
  const meta = await validateImageFile(file);
  const maxSidePx = options.maxSidePx ?? DEFAULT_MAX_SIDE_PX;
  const quality = options.quality ?? DEFAULT_JPEG_QUALITY;
  const decode = options.decodeImage ?? defaultDecodeImage;
  const encode = options.encodeCanvas ?? defaultEncodeCanvas;

  let decoded: ImageDecodeResult;
  try {
    decoded = await decode(file);
  } catch (err) {
    if (err instanceof ImageValidationError) throw err;
    throw new ImageValidationError(
      'CORRUPTED_IMAGE',
      'El archivo de imagen está dañado o no se pudo decodificar. Intenta con otra fotografía.',
    );
  }

  try {
    if (decoded.width * decoded.height > MAX_DECODED_PIXELS) {
      throw new ImageValidationError(
        'IMAGE_TOO_MANY_PIXELS',
        'La resolución de la fotografía excede el máximo admitido (24 megapíxeles). Reduce el tamaño e inténtalo de nuevo.',
      );
    }

    const target = computeTargetDimensions(decoded.width, decoded.height, maxSidePx);

    if (!target.wasResized) {
      return {
        file,
        mimeType: meta.mimeType,
        originalSizeBytes: file.size,
        optimizedSizeBytes: file.size,
        width: target.width,
        height: target.height,
        wasResized: false,
      };
    }

    const encodedBlob = await encode(
      target.width,
      target.height,
      (ctx) => decoded.drawToCanvas(ctx, target.width, target.height),
      meta.mimeType,
      quality,
    );

    if (encodedBlob.size > MAX_IMAGE_BYTES) {
      throw new ImageValidationError(
        'FILE_TOO_LARGE',
        'La foto optimizada todavía supera los 10 MB permitidos. Elige otra imagen.',
      );
    }

    const resolvedMime: AllowedImageMimeType =
      encodedBlob.type === 'image/png' || encodedBlob.type === 'image/webp'
        ? encodedBlob.type
        : 'image/jpeg';

    const optimizedFile = new File(
      [encodedBlob],
      normalizeFileName(meta.fileName, resolvedMime),
      { type: resolvedMime },
    );

    return {
      file: optimizedFile,
      mimeType: resolvedMime,
      originalSizeBytes: file.size,
      optimizedSizeBytes: optimizedFile.size,
      width: target.width,
      height: target.height,
      wasResized: true,
    };
  } finally {
    decoded.release();
  }
}
