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
