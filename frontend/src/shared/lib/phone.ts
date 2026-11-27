export const DEFAULT_PHONE_PREFIX = '+51';

export const PHONE_E164_REGEX = /^\+[1-9]\d{7,14}$/;

export const COMMON_PHONE_PREFIXES = [
  { code: '+51', label: 'Perú (+51)' },
  { code: '+57', label: 'Colombia (+57)' },
  { code: '+593', label: 'Ecuador (+593)' },
  { code: '+591', label: 'Bolivia (+591)' },
  { code: '+56', label: 'Chile (+56)' },
  { code: '+52', label: 'México (+52)' },
  { code: '+54', label: 'Argentina (+54)' },
  { code: '+1', label: 'EE. UU. / Canadá (+1)' },
  { code: '+34', label: 'España (+34)' },
] as const;

export interface ComposedPhoneResult {
  value: string | null;
  error?: string;
}

/**
 * Normaliza un prefijo internacional + número local al formato estándar E.164.
 * Si el número local está vacío, devuelve { value: null } (campo opcional).
 */
export function composePhoneE164(prefix: string, localNumber: string): ComposedPhoneResult {
  const trimmedLocal = localNumber.trim();
  if (!trimmedLocal) {
    return { value: null };
  }

  // Si el usuario pegó directamente un número completo con '+', lo validamos tal cual tras quitar separadores comunes.
  const strippedLocal = trimmedLocal.replace(/[\s\-().]/g, '');
  let candidate: string;
  if (strippedLocal.startsWith('+')) {
    candidate = strippedLocal;
  } else {
    const cleanPrefix = prefix.trim().replace(/[\s\-().]/g, '');
    const normalizedPrefix = cleanPrefix.startsWith('+') ? cleanPrefix : `+${cleanPrefix}`;
    candidate = `${normalizedPrefix}${strippedLocal}`;
  }

  if (!PHONE_E164_REGEX.test(candidate)) {
    return {
      value: null,
      error: 'Ingresa un número válido en formato internacional (ej. +51 987 654 321).',
    };
  }

  return { value: candidate };
}

/**
 * Separa un teléfono E.164 persistido en prefijo conocido + número local para edición cómoda.
 */
export function splitPhoneE164(
  e164: string | null | undefined,
): { prefix: string; localNumber: string } {
  if (!e164) {
    return { prefix: DEFAULT_PHONE_PREFIX, localNumber: '' };
  }
  const clean = e164.trim();
  // Ordenar por longitud de prefijo descendente para evitar colisión (+593 antes que +5)
  const ordered = [...COMMON_PHONE_PREFIXES].sort((a, b) => b.code.length - a.code.length);
  for (const item of ordered) {
    if (clean.startsWith(item.code)) {
      return {
        prefix: item.code,
        localNumber: clean.slice(item.code.length),
      };
    }
  }
  return { prefix: DEFAULT_PHONE_PREFIX, localNumber: clean };
}
