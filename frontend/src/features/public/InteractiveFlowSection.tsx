import { useState } from 'react';
import {
  BookOpenCheck,
  Camera,
  CheckCircle2,
  Clock,
  FileSearch,
  ShieldAlert,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import { Tilt3DCard } from './Tilt3DCard';

interface FlowStep {
  number: string;
  title: string;
  description: string;
  badge: string;
  Icon: LucideIcon;
}

const FLOW_STEPS: FlowStep[] = [
  {
    number: 'PASO 01',
    title: 'Fotografía la hoja de papa',
    description:
      'Toma una foto enfocada con buena luz natural. Validamos formato y tamaño antes de enviar y, si falla la señal, puedes guardarla en cola local con tu permiso.',
    badge: 'JPEG · PNG · WebP ≤ 10 MiB',
    Icon: Camera,
  },
  {
    number: 'PASO 02',
    title: 'Sigue el estado con honestidad',
    description:
      'El análisis avanza de forma asíncrona desde Pendiente y Procesando hasta Completado o No concluyente, explicando siempre si faltó claridad o cobertura.',
    badge: 'Seguimiento en tiempo real',
    Icon: FileSearch,
  },
  {
    number: 'PASO 03',
    title: 'Consulta orientación con citas',
    description:
      'Revisa prácticas culturales, control biológico y prevención de nuestro catálogo revisado, conserva tu historial y comparte dudas con un agrónomo.',
    badge: 'Catálogo versionado',
    Icon: BookOpenCheck,
  },
];

export function InteractiveFlowSection() {
  const [selectedStep, setSelectedStep] = useState(0);

  return (
    <section
      id="como-funciona"
      aria-labelledby="como-funciona-heading"
      className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8"
    >
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-agro-primary">
            <span className="inline-grid place-items-center h-6 w-6 rounded-lg bg-agro-primary-soft border border-agro-primary/25 font-mono text-[11px] text-agro-primary-dark">
              02
            </span>
            <span>Flujo simple en campo</span>
          </span>
          <h2
            id="como-funciona-heading"
            className="text-2xl sm:text-4xl font-extrabold tracking-tight text-agro-ink"
          >
            Cómo funciona AgroDiagnóstico
          </h2>
        </div>
        <p className="text-sm sm:text-base text-agro-muted max-w-md">
          Toca cada paso para ver cómo te acompaña la aplicación desde la toma de la fotografía
          hasta la orientación con fuentes.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Lista interactiva de 3 pasos */}
        <div className="lg:col-span-6 space-y-3">
          {FLOW_STEPS.map((step, index) => {
            const active = selectedStep === index;
            const Icon = step.Icon;
            return (
              <button
                key={step.number}
                type="button"
                onClick={() => setSelectedStep(index)}
                aria-pressed={active}
                className={`w-full text-left rounded-3xl p-5 border transition-all duration-300 flex items-start gap-4 ${
                  active
                    ? 'bg-agro-surface border-agro-primary shadow-[0_16px_36px_-18px_rgba(27,94,32,0.38)] ring-1 ring-agro-primary/20'
                    : 'bg-agro-surface/75 border-agro-border/80 hover:bg-agro-surface hover:border-agro-primary/35'
                }`}
              >
                <span
                  className={`h-12 w-12 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${
                    active
                      ? 'bg-[#16291D] text-[#9CE3AE]'
                      : 'bg-agro-primary-soft text-agro-primary-dark'
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono font-bold tracking-wider text-agro-primary">
                      {step.number}
                    </span>
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-agro-bg border border-agro-border text-agro-muted">
                      {step.badge}
                    </span>
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-agro-ink">{step.title}</h3>
                  <p className="text-sm text-agro-muted leading-relaxed">{step.description}</p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Vista previa 3D sincronizada con el paso activo */}
        <div className="lg:col-span-6 flex">
          <Tilt3DCard
            maxTilt={6}
            className="w-full rounded-[28px] bg-gradient-to-br from-[#16291D] via-[#122419] to-[#0E1B13] text-white border border-[#9CE3AE]/25 p-6 sm:p-7 flex flex-col justify-between shadow-[0_24px_56px_-24px_rgba(16,32,22,0.65)]"
          >
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/10">
              <span className="text-xs font-mono font-bold uppercase tracking-widest text-[#9CE3AE]">
                Vista previa · {FLOW_STEPS[selectedStep].number}
              </span>
              <div className="flex items-center gap-1.5" aria-hidden="true">
                {FLOW_STEPS.map((s, idx) => (
                  <span
                    key={s.number}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === selectedStep ? 'w-6 bg-[#9CE3AE]' : 'w-1.5 bg-white/25'
                    }`}
                  />
                ))}
              </div>
            </div>

            {selectedStep === 0 ? (
              <div className="my-6 space-y-4">
                <div className="rounded-2xl border border-dashed border-[#9CE3AE]/45 bg-white/[0.04] p-5 text-center space-y-2.5">
                  <div className="mx-auto h-12 w-12 rounded-2xl bg-[#2E7D32]/35 text-[#9CE3AE] flex items-center justify-center">
                    <Camera className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-bold">Validación previa antes de subir</p>
                  <p className="text-xs text-white/75 max-w-sm mx-auto">
                    Comprueba formato real (JPEG, PNG, WebP), tamaño máximo de 10 MiB y optimiza la
                    resolución sin perder nitidez de la hoja.
                  </p>
                </div>
                <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-4 flex items-center gap-3">
                  <WifiOff className="h-5 w-5 text-[#F6C86E] shrink-0" aria-hidden="true" />
                  <p className="text-xs text-white/85 leading-relaxed">
                    <strong className="text-white">¿Sin señal en parcela?</strong> Puedes autorizar
                    guardarla en tu cola local (IndexedDB) y reenviarla con la misma clave
                    idempotente al recuperar internet.
                  </p>
                </div>
              </div>
            ) : null}

            {selectedStep === 1 ? (
              <div className="my-6 space-y-3">
                <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-4 space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#9CE3AE]">
                    Ciclo de estados oficial
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-white/[0.06] border border-white/10 p-3 flex items-center gap-2">
                      <Clock className="h-4 w-4 text-[#93C5FD]" aria-hidden="true" />
                      <span className="text-xs font-semibold">Pendiente → Procesando</span>
                    </div>
                    <div className="rounded-xl bg-[#1A3F28] border border-[#9CE3AE]/35 p-3 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-[#9CE3AE]" aria-hidden="true" />
                      <span className="text-xs font-semibold text-[#D9F7DF]">Completado</span>
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#3D2A0D]/80 border border-[#F6C86E]/35 p-3.5 flex items-start gap-2.5">
                    <ShieldAlert
                      className="h-4 w-4 text-[#F6C86E] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold text-[#FBD98E]">No concluyente con motivo</p>
                      <p className="text-xs text-white/80">
                        Reporta códigos claros (imagen borrosa, baja confianza o cultivo fuera de
                        alcance) en lugar de inventar un resultado.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {selectedStep === 2 ? (
              <div className="my-6 space-y-3">
                <div className="rounded-2xl bg-white/[0.06] border border-[#9CE3AE]/25 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#9CE3AE] inline-flex items-center gap-1.5">
                      <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
                      Recomendación versionada
                    </span>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-white/10 text-white/80">
                      Con cita
                    </span>
                  </div>
                  <ul className="space-y-2 text-xs text-white/85">
                    <li className="flex items-start gap-2">
                      <CheckCircle2
                        className="h-4 w-4 text-[#9CE3AE] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>Prácticas culturales y manejo preventivo revisados en catálogo.</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2
                        className="h-4 w-4 text-[#9CE3AE] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>Sin dosis ni recetas químicas improvisadas.</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2
                        className="h-4 w-4 text-[#9CE3AE] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>Historial privado listo para compartir consulta con un agrónomo.</span>
                    </li>
                  </ul>
                </div>
              </div>
            ) : null}

            <p className="text-xs text-white/70 pt-3 border-t border-white/10">
              Herramienta de apoyo orientativo: siempre acompaña y nunca sustituye la evaluación en
              campo de un profesional agronómico.
            </p>
          </Tilt3DCard>
        </div>
      </div>
    </section>
  );
}
