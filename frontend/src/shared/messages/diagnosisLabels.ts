import type { ClassCode, CropCode, DiagnosisStatus } from '../api/types';

export const CROP_LABELS: Record<CropCode, string> = {
  POTATO: 'Papa',
  MAIZE: 'Maíz',
};

export const CLASS_LABELS: Record<ClassCode, { title: string; subtitle: string; isHealthy: boolean }> = {
  POTATO_HEALTHY: {
    title: 'Hoja de papa sin signos visibles de enfermedad',
    subtitle: 'Estado aparente saludable en el cultivo de papa',
    isHealthy: true,
  },
  POTATO_EARLY_BLIGHT: {
    title: 'Tizón temprano en papa',
    subtitle: 'Condición candidata detectada en cultivo de papa',
    isHealthy: false,
  },
  POTATO_LATE_BLIGHT: {
    title: 'Tizón tardío en papa',
    subtitle: 'Condición candidata detectada en cultivo de papa',
    isHealthy: false,
  },
  MAIZE_HEALTHY: {
    title: 'Hoja de maíz sin signos visibles de enfermedad',
    subtitle: 'Estado aparente saludable en el cultivo de maíz',
    isHealthy: true,
  },
  MAIZE_COMMON_RUST: {
    title: 'Roya común en maíz',
    subtitle: 'Condición candidata detectada en cultivo de maíz',
    isHealthy: false,
  },
  MAIZE_LEAF_BLIGHT: {
    title: 'Tizón foliar en maíz',
    subtitle: 'Condición candidata detectada en cultivo de maíz',
    isHealthy: false,
  },
  MAIZE_GRAY_LEAF_SPOT: {
    title: 'Mancha gris foliar en maíz',
    subtitle: 'Condición candidata detectada en cultivo de maíz',
    isHealthy: false,
  },
};

export interface ReasonExplanation {
  title: string;
  description: string;
  tips: string[];
}

const REASON_EXPLANATIONS: Record<string, ReasonExplanation> = {
  LOW_CONFIDENCE: {
    title: 'Confianza insuficiente para emitir un resultado',
    description:
      'La evaluación no alcanzó el umbral mínimo de confianza exigido por la política de publicación vigente.',
    tips: [
      'Toma una nueva fotografía más cerca de la hoja afectada con foco nítido.',
      'Usa luz natural uniforme y evita sombras fuertes o movimiento.',
      'Si el síntoma persiste en el cultivo, consulta a un profesional agronómico local.',
    ],
  },
  UNSUPPORTED_CROP: {
    title: 'Cultivo fuera del alcance actual',
    description:
      'La fotografía no corresponde con claridad a una hoja de papa (único cultivo activo en esta versión; maíz y otros cultivos se ampliarán más adelante).',
    tips: [
      'Verifica que la fotografía muestre principalmente una hoja de papa.',
      'Evita incluir demasiado suelo, cielo u otras plantas en el encuadre.',
    ],
  },
  BAD_IMAGE: {
    title: 'La calidad de la imagen impidió evaluarla',
    description:
      'La fotografía presenta desenfoque, poca iluminación o encuadre insuficiente para un análisis confiable.',
    tips: [
      'Limpia el lente de la cámara y enfoca directamente la zona con síntomas.',
      'Toma la foto con luz de día sin reflejos directos ni contraluz.',
    ],
  },
  CATALOG_UNAVAILABLE: {
    title: 'Orientación aún no disponible en el catálogo',
    description:
      'Todavía no contamos con recomendaciones revisadas y aprobadas para publicar este resultado.',
    tips: [
      'No apliques tratamientos ni dosis sin confirmación de un profesional agronómico.',
      'Puedes conservar este registro en tu historial para seguimiento técnico.',
    ],
  },
  PROVISIONAL_MODE: {
    title: 'Inferencia real en espera de autorización',
    description:
      'El servicio opera actualmente en modo provisional sin modelo productivo autorizado, por lo que no se publica una predicción clínica.',
    tips: [
      'Tu fotografía quedó registrada de forma privada en tu historial.',
      'Consulta con un profesional agronómico para la evaluación fitosanitaria en campo.',
    ],
  },
};

export function explainInconclusiveReason(reasonCode?: string | null): ReasonExplanation {
  const normalized = (reasonCode ?? '').toUpperCase();
  if (normalized && REASON_EXPLANATIONS[normalized]) {
    return REASON_EXPLANATIONS[normalized];
  }
  return {
    title: 'Resultado no concluyente',
    description:
      'Con la información disponible en esta fotografía no fue posible emitir una orientación confiable sin forzar una clasificación.',
    tips: [
      'Toma otra fotografía enfocada de la hoja afectada con buena luz natural.',
      'Ante dudas en campo, acude a un profesional agronómico de tu zona.',
    ],
  };
}

export function isTerminalDiagnosisStatus(status: DiagnosisStatus): boolean {
  return (
    status === 'COMPLETADO' ||
    status === 'NO_CONCLUYENTE' ||
    status === 'FALLIDO' ||
    status === 'CANCELADO'
  );
}

export interface FieldObservationGuide {
  scientificName: string;
  urgencyLevel: 'healthy' | 'moderate' | 'high';
  urgencyLabel: string;
  urgencyNote: string;
  visualChecks: string[];
}

export const FIELD_OBSERVATION_GUIDES: Partial<Record<ClassCode, FieldObservationGuide>> = {
  POTATO_HEALTHY: {
    scientificName: 'Solanum tuberosum',
    urgencyLevel: 'healthy',
    urgencyLabel: 'Sin signos visibles de tizón',
    urgencyNote:
      'El follaje evaluado no muestra lesiones características de tizón temprano ni tardío; mantén el monitoreo preventivo en la parcela.',
    visualChecks: [
      'Revisa también las hojas inferiores y el envés, donde suelen empezar los primeros síntomas.',
      'Inspecciona plantas vecinas después de lluvias, neblina o varios días de humedad alta.',
      'Si aparecen manchas nuevas, registra una fotografía enfocada y consulta a un técnico agrícola.',
    ],
  },
  POTATO_EARLY_BLIGHT: {
    scientificName: 'Alternaria solani',
    urgencyLevel: 'moderate',
    urgencyLabel: 'Seguimiento recomendado',
    urgencyNote:
      'Suele avanzar de forma gradual, especialmente en plantas sometidas a estrés hídrico o nutricional.',
    visualChecks: [
      'Manchas oscuras redondeadas con anillos concéntricos característicos (aspecto de diana).',
      'Suele aparecer primero en las hojas inferiores o más maduras de la planta.',
      'Puede observarse un halo amarillento alrededor de las lesiones cuando progresa.',
    ],
  },
  POTATO_LATE_BLIGHT: {
    scientificName: 'Phytophthora infestans',
    urgencyLevel: 'high',
    urgencyLabel: 'Prioridad alta de verificación',
    urgencyNote:
      'Puede propagarse rápidamente con lluvias, neblina o humedad prolongada; conviene solicitar evaluación técnica temprana.',
    visualChecks: [
      'Lesiones irregulares de aspecto húmedo, verde oscuro a marrón o negro, sin anillos concéntricos definidos.',
      'Con humedad alta o neblina, revisa el envés de la hoja en busca de un borde blanquecino fino.',
      'Puede comprometer follaje, peciolos y tallos en pocos días si persiste el clima húmedo.',
    ],
  },
};

export interface DescribedSourceRef {
  label: string;
  href: string | null;
  host: string | null;
}

const KNOWN_SOURCE_LABELS: Array<{ match: string; label: string }> = [
  {
    match: 'senasa.gob.pe/senasa/descargasarchivos/2020/07/Guia-BPA-PAPA.pdf',
    label: 'SENASA Perú — Guía de Buenas Prácticas Agrícolas para el Cultivo de Papa',
  },
  {
    match: 'cipotato.org/wp-content/uploads/2014/09/003858.pdf',
    label: 'Centro Internacional de la Papa (CIP) — Manejo Integrado del Tizón Tardío',
  },
];

export function describeSourceRef(raw: string): DescribedSourceRef {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        const known = KNOWN_SOURCE_LABELS.find((entry) => trimmed.includes(entry.match));
        return {
          label: known ? known.label : trimmed,
          href: trimmed,
          host: parsed.hostname.replace(/^www\./, ''),
        };
      }
    } catch {
      // Fallback to plain text if URL parsing fails
    }
  }
  return { label: trimmed, href: null, host: null };
}

export function normalizeGuidanceItems(value?: string | string[] | null): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => item.trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? [trimmed] : [];
  }
  return [];
}

export function describeConfidenceBand(value: number): string {
  const clamped = Math.max(0, Math.min(1, value));
  if (clamped >= 0.8) return 'Estimación alta';
  if (clamped >= 0.6) return 'Estimación moderada';
  return 'Estimación preliminar';
}
