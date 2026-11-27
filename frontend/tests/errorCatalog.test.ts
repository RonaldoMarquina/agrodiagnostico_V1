// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { resolveUserError } from '../src/shared/messages/errorCatalog';

function listSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      results.push(...listSourceFiles(fullPath));
    } else if (fullPath.endsWith('.ts') || fullPath.endsWith('.tsx')) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('Catálogo único de errores (§13)', () => {
  test('traduce errores críticos de autenticación, RBAC, diagnósticos y asistente', () => {
    expect(resolveUserError({ status: 401, code: 'INVALID_CREDENTIALS' }, 'login').message).toBe(
      'Correo o contraseña incorrectos.',
    );
    expect(resolveUserError({ status: 401, code: 'TOKEN_EXPIRED' }).message).toBe(
      'Tu sesión venció. Inicia sesión de nuevo.',
    );
    expect(resolveUserError({ status: 403, code: 'ACCOUNT_BLOCKED' }).message).toBe(
      'Tu cuenta está suspendida. Contacta al administrador.',
    );
    expect(resolveUserError({ status: 403 }).message).toBe('No tienes permiso para esta sección.');
    expect(resolveUserError({ status: 404 }, 'diagnosis').message).toBe(
      'No encontramos ese diagnóstico.',
    );
    expect(resolveUserError({ status: 409, code: 'ACCOUNT_UNAVAILABLE' }, 'register').message).toBe(
      'No pudimos completar el registro con los datos ingresados.',
    );
    expect(resolveUserError({ status: 409, code: 'ACCOUNT_UNAVAILABLE' }, 'profile').message).toBe(
      'No fue posible guardar los datos con la información proporcionada.',
    );
    expect(resolveUserError({ status: 409, code: 'SELF_BLOCK_NOT_ALLOWED' }).message).toBe(
      'No puedes bloquear tu propia cuenta de administrador.',
    );
    expect(resolveUserError({ status: 409 }, 'diagnosis_cancel').message).toBe(
      'Este diagnóstico ya empezó a procesarse y no se puede cancelar.',
    );
    expect(resolveUserError({ status: 413 }).message).toContain('demasiado grande');
    expect(resolveUserError({ status: 415 }, 'diagnosis_upload').message).toContain('HEIC/HEIF');
    expect(resolveUserError({ status: 429, retryAfterSeconds: 30 }).actionHint).toContain('30');
    expect(resolveUserError({ status: 503, code: 'ASSISTANT_UNAVAILABLE' }, 'assistant').message).toBe(
      'El asistente no está disponible ahora. Puedes seguir usando la plataforma.',
    );
    expect(resolveUserError({ code: 'CATALOG_UNAVAILABLE' }).message).toBe(
      'Todavía no contamos con recomendaciones revisadas para este resultado.',
    );
    expect(resolveUserError({ isNetworkError: true }, 'diagnosis_upload').message).toContain(
      'No se confirmó el envío',
    );
  });

  test('ningún archivo en src/ usa dangerouslySetInnerHTML, localStorage ni sessionStorage', () => {
    const srcRoot = resolve(process.cwd(), 'src');
    const files = listSourceFiles(srcRoot);
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const content = readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      expect(content, `Prohibido dangerouslySetInnerHTML en ${file}`).not.toContain(
        'dangerouslySetInnerHTML',
      );
      expect(content, `Prohibido localStorage en ${file}`).not.toMatch(/\blocalStorage\b/);
      expect(content, `Prohibido sessionStorage en ${file}`).not.toMatch(/\bsessionStorage\b/);
    }
  });
});
