// @vitest-environment jsdom
import { describe, expect, test, vi } from 'vitest';
import {
  computeTargetDimensions,
  detectMagicMimeType,
  ImageValidationError,
  MAX_IMAGE_BYTES,
  optimizeImageFile,
  validateImageFile,
} from '../src/shared/lib/imageOptimizer';

function makeFileFromBytes(bytes: number[], name: string, type: string): File {
  return new File([new Uint8Array(bytes)], name, { type });
}

const JPEG_HEADER = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01];
const PNG_HEADER = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d];
const WEBP_HEADER = [0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50];
const HEIC_HEADER = [0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63];

describe('Etapa 1 (2.2) — Validación y optimización fotográfica (imageOptimizer.ts)', () => {
  test('acepta encabezados válidos JPEG, PNG y WebP dentro de 10 MiB', async () => {
    const jpg = makeFileFromBytes(JPEG_HEADER, 'hoja.jpg', 'image/jpeg');
    const png = makeFileFromBytes(PNG_HEADER, 'hoja.png', 'image/png');
    const webp = makeFileFromBytes(WEBP_HEADER, 'hoja.webp', 'image/webp');

    expect((await validateImageFile(jpg)).mimeType).toBe('image/jpeg');
    expect((await validateImageFile(png)).mimeType).toBe('image/png');
    expect((await validateImageFile(webp)).mimeType).toBe('image/webp');
  });

  test('rechaza HEIC/HEIF tanto por extensión/MIME como por bytes mágicos disfrazados de .jpg', async () => {
    const byExtension = makeFileFromBytes(JPEG_HEADER, 'foto.HEIC', 'image/heic');
    await expect(validateImageFile(byExtension)).rejects.toMatchObject({
      code: 'HEIC_NOT_SUPPORTED',
    });

    const spoofedHeic = makeFileFromBytes(HEIC_HEADER, 'falsa.jpg', 'image/jpeg');
    await expect(validateImageFile(spoofedHeic)).rejects.toMatchObject({
      code: 'HEIC_NOT_SUPPORTED',
    });
    expect(detectMagicMimeType(new Uint8Array(HEIC_HEADER))).toBe('HEIC');
  });

  test('rechaza archivos vacíos, extensión falsa no-imagen y archivos mayores a 10 MiB', async () => {
    const empty = makeFileFromBytes([], 'vacio.jpg', 'image/jpeg');
    await expect(validateImageFile(empty)).rejects.toMatchObject({ code: 'EMPTY_FILE' });

    const spoofedText = makeFileFromBytes([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31], 'hoja.jpg', 'image/jpeg');
    await expect(validateImageFile(spoofedText)).rejects.toMatchObject({
      code: 'UNSUPPORTED_FORMAT',
    });

    const oversized = new File([new Uint8Array(MAX_IMAGE_BYTES + 1)], 'enorme.jpg', {
      type: 'image/jpeg',
    });
    await expect(validateImageFile(oversized)).rejects.toMatchObject({ code: 'FILE_TOO_LARGE' });
  });

  test('computeTargetDimensions preserva relación de aspecto y no amplía imágenes pequeñas', () => {
    expect(computeTargetDimensions(4000, 3000, 1920)).toEqual({
      width: 1920,
      height: 1440,
      wasResized: true,
    });
    expect(computeTargetDimensions(1200, 900, 1920)).toEqual({
      width: 1200,
      height: 900,
      wasResized: false,
    });
  });

  test('optimizeImageFile redimensiona vía canvas cuando excede 1920 px y libera el bitmap', async () => {
    const jpg = makeFileFromBytes(JPEG_HEADER, 'campo-grande.jpg', 'image/jpeg');
    const release = vi.fn();
    const drawToCanvas = vi.fn();
    const encodeCanvas = vi.fn(async (width: number, height: number) => {
      expect(width).toBe(1920);
      expect(height).toBe(1080);
      return new Blob([new Uint8Array(JPEG_HEADER)], { type: 'image/jpeg' });
    });

    const result = await optimizeImageFile(jpg, {
      maxSidePx: 1920,
      decodeImage: async () => ({
        width: 3840,
        height: 2160,
        drawToCanvas,
        release,
      }),
      encodeCanvas,
    });

    expect(result.wasResized).toBe(true);
    expect(result.width).toBe(1920);
    expect(result.height).toBe(1080);
    expect(result.file.type).toBe('image/jpeg');
    expect(encodeCanvas).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
  });

  test('optimizeImageFile rechaza imágenes dañadas que no se pueden decodificar', async () => {
    const jpg = makeFileFromBytes(JPEG_HEADER, 'danada.jpg', 'image/jpeg');
    await expect(
      optimizeImageFile(jpg, {
        decodeImage: async () => {
          throw new Error('decode failed');
        },
      }),
    ).rejects.toBeInstanceOf(ImageValidationError);
  });
});
