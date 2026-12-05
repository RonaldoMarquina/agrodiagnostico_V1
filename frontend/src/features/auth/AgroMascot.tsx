import { useEffect, useId, useRef } from 'react';
import { Eye, Lock } from 'lucide-react';

export type AgroMascotMood = 'idle' | 'watching' | 'privacy' | 'peek' | 'error' | 'success';

interface SpringChannel {
  value: number;
  velocity: number;
  target: number;
  stiffness: number;
  damping: number;
}

function stepSpring(s: SpringChannel, dt: number): void {
  const force = (s.target - s.value) * s.stiffness;
  const accel = force - s.velocity * s.damping;
  s.velocity += accel * dt;
  s.value += s.velocity * dt;
}

function isReducedMotionOrTest(): boolean {
  if (typeof window === 'undefined') return true;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return true;
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  } catch {
    return false;
  }
}

/**
 * Busto interactivo 2.5D del eco-explorador de AgroDiagnóstico con motor de física
 * de resortes a 60fps (inspirado en el estado de máquina tipo Rive):
 * - Sin círculo ni maceta: medio cuerpo limpio apoyado justo encima del formulario.
 * - idle: respiración orgánica, parpadeo natural y brote balanceándose.
 * - watching: giro 2.5D real (paralaje entre casco, orejeras, rostro y pupilas) siguiendo la escritura.
 * - privacy: dos manos grandes con guantes verdes suben con rebote elástico desde abajo para tapar ambos ojos.
 * - peek: baja con inclinación la mano derecha para espiar con un ojo al mostrar la contraseña.
 * - error: ceño preocupado, boca triste y negación suave con la cabeza al fallar el acceso.
 * - success: ojos felices en arco, sonrisa amplia y destellos verdes de celebración.
 */
export function AgroMascot({
  mood = 'idle',
  gazeX = 0,
  gazeY = 0,
  className = '',
}: {
  mood?: AgroMascotMood;
  /** Mirada horizontal normalizada en [-1, 1] */
  gazeX?: number;
  /** Mirada vertical normalizada en [0, 1] */
  gazeY?: number;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const id = (name: string) => `agro-bust-${uid}-${name}`;

  const clampedX = Math.max(-1, Math.min(1, gazeX));
  const clampedY = Math.max(-0.3, Math.min(1, gazeY));

  // Referencias SVG manipuladas directamente a 60fps sin re-renders de React
  const bustGroupRef = useRef<SVGGElement | null>(null);
  const earsGroupRef = useRef<SVGGElement | null>(null);
  const headGroupRef = useRef<SVGGElement | null>(null);
  const sproutGroupRef = useRef<SVGGElement | null>(null);
  const visorGroupRef = useRef<SVGGElement | null>(null);
  const faceGroupRef = useRef<SVGGElement | null>(null);
  const featuresGroupRef = useRef<SVGGElement | null>(null);
  const pupilsLeftRef = useRef<SVGGElement | null>(null);
  const pupilsRightRef = useRef<SVGGElement | null>(null);
  const eyeLeftRef = useRef<SVGGElement | null>(null);
  const eyeRightRef = useRef<SVGGElement | null>(null);
  const handLeftRef = useRef<SVGGElement | null>(null);
  const handRightRef = useRef<SVGGElement | null>(null);

  const moodRef = useRef<AgroMascotMood>(mood);
  const shakeStartRef = useRef<number>(0);

  const springsRef = useRef({
    lookX: { value: 0, velocity: 0, target: 0, stiffness: 170, damping: 18 },
    lookY: { value: 0, velocity: 0, target: 0, stiffness: 170, damping: 18 },
    leftHand: { value: 0, velocity: 0, target: 0, stiffness: 210, damping: 19 },
    rightHand: { value: 0, velocity: 0, target: 0, stiffness: 210, damping: 19 },
    headDip: { value: 0, velocity: 0, target: 0, stiffness: 150, damping: 17 },
    sproutLag: { value: 0, velocity: 0, target: 0, stiffness: 90, damping: 9 },
  });

  // Actualiza objetivos físicos cuando cambian mood o mirada
  useEffect(() => {
    const prevMood = moodRef.current;
    moodRef.current = mood;
    const sp = springsRef.current;

    if (mood === 'watching') {
      sp.lookX.target = clampedX;
      sp.lookY.target = clampedY;
      sp.leftHand.target = 0;
      sp.rightHand.target = 0;
      sp.headDip.target = 0.28;
      sp.sproutLag.target = -clampedX * 10;
    } else if (mood === 'privacy') {
      sp.lookX.target = 0;
      sp.lookY.target = 0.25;
      sp.leftHand.target = 1;
      sp.rightHand.target = 1;
      sp.headDip.target = 0.65;
      sp.sproutLag.target = 0;
    } else if (mood === 'peek') {
      sp.lookX.target = -0.18;
      sp.lookY.target = 0.85;
      sp.leftHand.target = 1;
      sp.rightHand.target = 0.72;
      sp.headDip.target = 0.32;
      sp.sproutLag.target = 7;
    } else if (mood === 'error') {
      sp.lookX.target = 0;
      sp.lookY.target = 0.2;
      sp.leftHand.target = 0;
      sp.rightHand.target = 0;
      sp.headDip.target = 0.75;
      sp.sproutLag.target = 0;
      if (prevMood !== 'error') {
        shakeStartRef.current = performance.now();
      }
    } else if (mood === 'success') {
      sp.lookX.target = 0;
      sp.lookY.target = -0.2;
      sp.leftHand.target = 0;
      sp.rightHand.target = 0;
      sp.headDip.target = -0.55;
      sp.sproutLag.target = 0;
    } else {
      sp.lookX.target = 0;
      sp.lookY.target = 0;
      sp.leftHand.target = 0;
      sp.rightHand.target = 0;
      sp.headDip.target = 0;
      sp.sproutLag.target = 0;
    }
  }, [mood, clampedX, clampedY]);

  // Motor de animación continuo 60fps (desactivado en jsdom y prefers-reduced-motion)
  useEffect(() => {
    const applyTransforms = (nowMs: number, blinkScaleY: number) => {
      const sp = springsRef.current;
      const t = nowMs / 1000;
      const currentMood = moodRef.current;

      // Respiración sutil en busto + rebote alegre en success
      const breatheY =
        currentMood === 'success'
          ? Math.sin(t * 7.5) * 3.5 - 3
          : currentMood === 'idle'
            ? Math.sin(t * 2.1) * 2.0
            : Math.sin(t * 2.1) * 0.8;

      // Negación suave amortiguada al ocurrir error
      let shakeX = 0;
      let shakeRot = 0;
      if (currentMood === 'error' && shakeStartRef.current > 0) {
        const elapsed = (nowMs - shakeStartRef.current) / 1000;
        if (elapsed < 0.85) {
          const decay = Math.exp(-elapsed * 4.5);
          const wave = Math.sin(elapsed * 28);
          shakeX = wave * 7.5 * decay;
          shakeRot = wave * 4.8 * decay;
        }
      }

      const lx = sp.lookX.value;
      const ly = sp.lookY.value;
      const dip = sp.headDip.value;

      // Busto completo
      bustGroupRef.current?.setAttribute('transform', `translate(0 ${breatheY.toFixed(2)})`);

      // Cabeza (giro 2.5D + inclinación)
      const headTx = lx * 4.5 + shakeX;
      const headTy = dip * 4.5 + ly * 2.2;
      const headRot = lx * 5.2 + shakeRot;
      headGroupRef.current?.setAttribute(
        'transform',
        `translate(${headTx.toFixed(2)} ${headTy.toFixed(2)}) rotate(${headRot.toFixed(2)} 140 124)`,
      );

      // Orejeras con paralaje inverso para sensación 3D al girar la cabeza
      earsGroupRef.current?.setAttribute(
        'transform',
        `translate(${(-lx * 4.8).toFixed(2)} ${(-ly * 1.6).toFixed(2)})`,
      );

      // Brote superior balanceándose con inercia
      const sproutSway = Math.sin(t * 2.5) * 3.8 + sp.sproutLag.value;
      sproutGroupRef.current?.setAttribute(
        'transform',
        `rotate(${sproutSway.toFixed(2)} 140 24)`,
      );

      // Marco del visor (capa intermedia 2.5D)
      visorGroupRef.current?.setAttribute(
        'transform',
        `translate(${(lx * 4.2).toFixed(2)} ${(ly * 2.8).toFixed(2)})`,
      );

      // Rostro y flequillo (capa frontal 2.5D)
      faceGroupRef.current?.setAttribute(
        'transform',
        `translate(${(lx * 6.4).toFixed(2)} ${(ly * 4.0).toFixed(2)})`,
      );

      // Rasgos faciales: ojos, cejas, nariz, mejillas y boca (mayor paralaje 2.5D)
      featuresGroupRef.current?.setAttribute(
        'transform',
        `translate(${(lx * 9.5).toFixed(2)} ${(ly * 5.8).toFixed(2)})`,
      );

      // Pupilas dentro de la esclerótica
      const px = lx * 4.6;
      const py = ly * 3.8;
      pupilsLeftRef.current?.setAttribute('transform', `translate(${px.toFixed(2)} ${py.toFixed(2)})`);
      pupilsRightRef.current?.setAttribute('transform', `translate(${px.toFixed(2)} ${py.toFixed(2)})`);

      // Parpadeo natural (en idle y watching)
      const leftEyeSy = currentMood === 'privacy' || currentMood === 'peek' ? 0.1 : blinkScaleY;
      const rightEyeSy = currentMood === 'privacy' ? 0.1 : blinkScaleY;
      eyeLeftRef.current?.setAttribute(
        'transform',
        `translate(119 91) scale(1 ${leftEyeSy.toFixed(3)}) translate(-119 -91)`,
      );
      eyeRightRef.current?.setAttribute(
        'transform',
        `translate(161 91) scale(1 ${rightEyeSy.toFixed(3)}) translate(-161 -91)`,
      );

      // Mano izquierda (0 = oculta abajo, 1 = cubriendo ojo izquierdo)
      const lh = sp.leftHand.value;
      const leftInv = 1 - lh;
      const lhTx = -20 * leftInv + shakeX * 0.4;
      const lhTy = 132 * leftInv;
      const lhRot = -16 * leftInv;
      handLeftRef.current?.setAttribute(
        'transform',
        `translate(${lhTx.toFixed(2)} ${lhTy.toFixed(2)}) rotate(${lhRot.toFixed(2)} 115 128)`,
      );

      // Mano derecha (0 = oculta abajo, 0.48 = bajada para espiar, 1 = cubriendo ojo derecho)
      const rh = sp.rightHand.value;
      const rightInv = 1 - rh;
      const isPeeking = currentMood === 'peek';
      const rhTx = 20 * rightInv + (isPeeking ? 6 : 0) + shakeX * 0.4;
      const rhTy = 132 * rightInv;
      const rhRot = 16 * rightInv + (isPeeking ? 10 : 0);
      handRightRef.current?.setAttribute(
        'transform',
        `translate(${rhTx.toFixed(2)} ${rhTy.toFixed(2)}) rotate(${rhRot.toFixed(2)} 165 128)`,
      );
    };

    if (isReducedMotionOrTest()) {
      const sp = springsRef.current;
      Object.values(sp).forEach((s) => {
        s.value = s.target;
        s.velocity = 0;
      });
      applyTransforms(0, 1);
      return undefined;
    }

    let rafId = 0;
    let lastTime = performance.now();
    let nextBlinkAt = lastTime + 2400;

    const tick = (now: number) => {
      const dt = Math.min(0.034, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const sp = springsRef.current;
      stepSpring(sp.lookX, dt);
      stepSpring(sp.lookY, dt);
      stepSpring(sp.leftHand, dt);
      stepSpring(sp.rightHand, dt);
      stepSpring(sp.headDip, dt);
      stepSpring(sp.sproutLag, dt);

      // Parpadeo orgánico cada 2.8 - 5.2 segundos
      let blinkScaleY = 1;
      const blinkElapsed = now - nextBlinkAt;
      if (blinkElapsed >= 0 && blinkElapsed < 170) {
        const phase = blinkElapsed / 170;
        blinkScaleY = Math.max(0.08, 1 - Math.sin(phase * Math.PI) * 0.92);
      } else if (blinkElapsed >= 170) {
        nextBlinkAt = now + 2600 + Math.random() * 2400;
      }

      applyTransforms(now, blinkScaleY);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const ariaLabel =
    mood === 'privacy'
      ? 'Eco-explorador animado de AgroDiagnóstico cubriéndose los ojos por privacidad'
      : mood === 'peek'
        ? 'Eco-explorador animado de AgroDiagnóstico espiando con un ojo al mostrar contraseña'
        : mood === 'error'
          ? 'Eco-explorador animado indicando que revises los datos ingresados'
          : mood === 'success'
            ? 'Eco-explorador animado celebrando el acceso exitoso'
            : 'Eco-explorador animado de AgroDiagnóstico acompañando tu acceso';

  // Expresión de cejas y boca según estado
  const leftBrowPath =
    mood === 'error'
      ? 'M108 77 Q117 75 126 70'
      : mood === 'success'
        ? 'M108 71 Q117 65 126 70'
        : mood === 'watching'
          ? 'M108 73 Q117 68 126 72'
          : 'M109 75 Q118 71 126 74';

  const rightBrowPath =
    mood === 'error'
      ? 'M154 70 Q163 75 172 77'
      : mood === 'success'
        ? 'M154 70 Q163 65 172 71'
        : mood === 'peek'
          ? 'M154 70 Q163 65 172 71'
          : mood === 'watching'
            ? 'M154 72 Q163 68 172 73'
            : 'M154 74 Q162 71 171 75';

  return (
    <div className={`flex flex-col items-center select-none ${className}`}>
      <div className="relative flex flex-col items-center w-full">
        <svg
          className="w-[216px] sm:w-[238px] h-auto block overflow-visible"
          viewBox="0 0 280 186"
          role="img"
          aria-label={ariaLabel}
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            {/* Recorte limpio en la base del busto (sin círculo, estilo Rive apoyado sobre el formulario) */}
            <clipPath id={id('stageClip')}>
              <rect x="-20" y="-20" width="320" height="202" />
            </clipPath>

            <clipPath id={id('helmetClip')}>
              <ellipse cx="140" cy="83" rx="68" ry="61" />
            </clipPath>

            <clipPath id={id('faceClip')}>
              <ellipse cx="140" cy="92" rx="44" ry="36.5" />
            </clipPath>

            <linearGradient id={id('suitGrad')} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#94BE88" />
              <stop offset="100%" stopColor="#6C9963" />
            </linearGradient>

            <linearGradient id={id('scarfGrad')} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#2F8E4D" />
              <stop offset="100%" stopColor="#1A5C2F" />
            </linearGradient>

            <linearGradient id={id('gloveGrad')} x1="20%" y1="0%" x2="80%" y2="100%">
              <stop offset="0%" stopColor="#4CAF50" />
              <stop offset="55%" stopColor="#2E7D32" />
              <stop offset="100%" stopColor="#1D5923" />
            </linearGradient>

            <radialGradient id={id('auraGrad')} cx="50%" cy="62%" r="50%">
              <stop offset="0%" stopColor="#CBE5BE" stopOpacity="0.52" />
              <stop offset="70%" stopColor="#E6F3DE" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#E6F3DE" stopOpacity="0" />
            </radialGradient>

            <filter id={id('handShadow')} x="-25%" width="150%" y="-25%" height="150%">
              <feDropShadow dx="0" dy="4" stdDeviation="3.5" floodColor="#142C1A" floodOpacity="0.22" />
            </filter>
          </defs>

          {/* Resplandor ambiental muy sutil detrás del busto (sin bordes ni círculo) */}
          <ellipse cx="140" cy="116" rx="108" ry="68" fill={`url(#${id('auraGrad')})`} />

          {/* Destellos verdes en estado de éxito */}
          {mood === 'success' ? (
            <g className="agro-bust-sparkles" fill="#2E7D32">
              <path d="M52 54 L56 44 L60 54 L70 58 L60 62 L56 72 L52 62 L42 58 Z" opacity="0.85" />
              <path d="M222 44 L225 36 L228 44 L236 47 L228 50 L225 58 L222 50 L214 47 Z" opacity="0.9" />
              <circle cx="64" cy="106" r="4" fill="#66BB6A" opacity="0.85" />
              <circle cx="220" cy="96" r="3.5" fill="#81C784" opacity="0.85" />
            </g>
          ) : null}

          {/* Escena principal recortada limpiamente en la línea base y=182 */}
          <g clipPath={`url(#${id('stageClip')})`}>
            <g ref={bustGroupRef}>
              {/* HOMBROS Y BUFANDA BOTÁNICA (medio cuerpo limpio, sin piernas ni maceta) */}
              <g>
                {/* Hombros amplios estilo cel-shaded */}
                <path
                  d="M72 190 C76 146, 102 134, 140 134 C178 134, 204 146, 208 190 Z"
                  fill={`url(#${id('suitGrad')})`}
                />
                {/* Sombra cel en el hombro derecho */}
                <path
                  d="M158 136 C188 142, 204 156, 208 190 L174 190 C172 166, 166 148, 158 136 Z"
                  fill="#5A8452"
                  opacity="0.35"
                />
                {/* Brillo limpio en hombro izquierdo */}
                <path
                  d="M84 176 C88 154, 102 143, 120 140"
                  fill="none"
                  stroke="#C4E1B8"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  opacity="0.65"
                />

                {/* Bufanda verde bosque alrededor del cuello (sello AgroDiagnóstico) */}
                <path
                  d="M93 135 C112 149, 168 149, 187 135 C192 146, 187 158, 174 162 C154 167, 126 167, 106 162 C93 158, 88 146, 93 135 Z"
                  fill={`url(#${id('scarfGrad')})`}
                />
                {/* Cola de la bufanda colgando suavemente */}
                <path
                  d="M104 156 L124 159 L121 186 L99 186 Z"
                  fill="#236E3A"
                />
                <path
                  d="M104 172 L122 174"
                  stroke="#9CE3AE"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  opacity="0.7"
                />
                {/* Pliegue luminoso superior de la bufanda */}
                <path
                  d="M104 144 C124 154, 156 154, 176 144"
                  fill="none"
                  stroke="#4DB86E"
                  strokeWidth="3"
                  strokeLinecap="round"
                  opacity="0.55"
                />
              </g>

              {/* CABEZA 2.5D DEL ECO-EXPLORADOR */}
              <g ref={headGroupRef}>
                {/* Orejeras del casco (paralaje inverso para rotación 3D real) */}
                <g ref={earsGroupRef}>
                  <rect x="62" y="72" width="16" height="34" rx="8" fill="#236E3A" />
                  <rect x="65" y="77" width="4.5" height="20" rx="2.25" fill="#52B96E" opacity="0.65" />
                  <rect x="202" y="72" width="16" height="34" rx="8" fill="#236E3A" />
                  <rect x="205" y="77" width="4.5" height="20" rx="2.25" fill="#52B96E" opacity="0.5" />
                </g>

                {/* Brote botánico vivo en la cima del casco */}
                <g ref={sproutGroupRef}>
                  <path
                    d="M140 28 Q139 18 140 12"
                    fill="none"
                    stroke="#2E7D32"
                    strokeWidth="3.6"
                    strokeLinecap="round"
                  />
                  <path
                    d="M139 16 C127 14, 121 6, 124 1 C133 0, 140 6, 140 16 Z"
                    fill="#66BB6A"
                  />
                  <path
                    d="M141 16 C153 14, 159 6, 156 1 C147 0, 140 6, 140 16 Z"
                    fill="#43A047"
                  />
                </g>

                {/* Domo redondeado del casco (cel-shading limpio) */}
                <ellipse cx="140" cy="83" rx="68" ry="61" fill="#88B47C" />
                <g clipPath={`url(#${id('helmetClip')})`}>
                  {/* Sombra cel limpia inferior derecha */}
                  <path
                    d="M204 42 C216 92, 186 146, 120 148 C166 138, 192 98, 194 42 Z"
                    fill="#618A58"
                    opacity="0.48"
                  />
                  {/* Brillo suave superior izquierdo */}
                  <ellipse
                    cx="114"
                    cy="42"
                    rx="28"
                    ry="11"
                    transform="rotate(-16 114 42)"
                    fill="#D4ECCB"
                    opacity="0.58"
                  />
                </g>

                {/* Insignia circular blanca con hoja verde en el lateral del casco */}
                <g transform="translate(190 50) rotate(18)">
                  <ellipse cx="0" cy="0" rx="12" ry="15" fill="#FFFFFF" />
                  <path
                    d="M0 -9.5 C6 -5.5, 7 2, 0 8.5 C-7 2, -6 -5.5, 0 -9.5 Z"
                    fill="#3FA34D"
                  />
                  <path
                    d="M0 -5.5 V6.5 M0 0 L3 -2.2 M0 3 L-2.8 1"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="1.25"
                    strokeLinecap="round"
                  />
                </g>

                {/* Marco esmeralda del visor facial (capa intermedia 2.5D) */}
                <g ref={visorGroupRef}>
                  <ellipse cx="140" cy="89" rx="54" ry="46" fill="#236E3A" />
                  <ellipse cx="140" cy="89" rx="48" ry="40.5" fill="#3B2316" />
                </g>

                {/* Rostro cálido y flequillo (capa frontal 2.5D) */}
                <g ref={faceGroupRef}>
                  <ellipse cx="140" cy="92" rx="44" ry="36.5" fill="#FDE2CB" />
                  <g clipPath={`url(#${id('faceClip')})`}>
                    {/* Sombra suave en mentón */}
                    <path
                      d="M95 112 C116 126, 164 126, 185 112 L185 134 L95 134 Z"
                      fill="#F1BD97"
                      opacity="0.5"
                    />
                    {/* Cabello / flequillo castaño limpio */}
                    <path
                      d="M93 84 C95 58, 114 48, 140 48 C166 48, 185 58, 187 84 C180 71, 170 65, 160 65 C161 71, 158 76, 152 79 C148 72, 143 68, 137 68 C135 75, 128 81, 119 82 C121 76, 119 72, 116 70 C108 77, 100 80, 93 84 Z"
                      fill="#4B2B18"
                    />
                    <path
                      d="M118 58 Q134 53 150 56"
                      fill="none"
                      stroke="#74462B"
                      strokeWidth="3"
                      strokeLinecap="round"
                      opacity="0.55"
                    />
                  </g>
                </g>

                {/* Rasgos faciales expresivos (máximo paralaje 2.5D) */}
                <g ref={featuresGroupRef}>
                  {/* Mejillas sonrojadas */}
                  <ellipse
                    cx="106"
                    cy="104"
                    rx="9.5"
                    ry="5.2"
                    fill="#F39278"
                    opacity={mood === 'success' ? 0.72 : mood === 'error' ? 0.25 : 0.48}
                  />
                  <ellipse
                    cx="174"
                    cy="104"
                    rx="9.5"
                    ry="5.2"
                    fill="#F39278"
                    opacity={mood === 'success' ? 0.72 : mood === 'error' ? 0.25 : 0.48}
                  />

                  {/* Cejas dinámicas */}
                  <path
                    d={leftBrowPath}
                    fill="none"
                    stroke="#3E2212"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                  <path
                    d={rightBrowPath}
                    fill="none"
                    stroke="#3E2212"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />

                  {/* Ojos (felices en arco en success; glossy con pupilas móviles en los demás) */}
                  {mood === 'success' ? (
                    <g fill="none" stroke="#361C0D" strokeWidth="3.4" strokeLinecap="round">
                      <path d="M110 92 Q119 81 128 92" />
                      <path d="M152 92 Q161 81 170 92" />
                    </g>
                  ) : (
                    <>
                      <g ref={eyeLeftRef}>
                        <ellipse cx="119" cy="91" rx="9.5" ry="10.5" fill="#FFFFFF" />
                        <g ref={pupilsLeftRef}>
                          <ellipse cx="119" cy="91.5" rx="6.6" ry="7.6" fill="#2A1509" />
                          <circle cx="121.6" cy="88.3" r="2.4" fill="#FFFFFF" />
                          <circle cx="116.8" cy="94.5" r="1.15" fill="#FFFFFF" opacity="0.85" />
                        </g>
                      </g>

                      <g ref={eyeRightRef}>
                        <ellipse cx="161" cy="91" rx="9.5" ry="10.5" fill="#FFFFFF" />
                        <g ref={pupilsRightRef}>
                          <ellipse cx="161" cy="91.5" rx="6.6" ry="7.6" fill="#2A1509" />
                          <circle cx="163.6" cy="88.3" r="2.4" fill="#FFFFFF" />
                          <circle cx="158.8" cy="94.5" r="1.15" fill="#FFFFFF" opacity="0.85" />
                        </g>
                      </g>
                    </>
                  )}

                  {/* Naricita */}
                  <ellipse cx="140" cy="99.5" rx="3.4" ry="2.2" fill="#E89D7D" />

                  {/* Boca dinámica */}
                  {mood === 'success' ? (
                    <g>
                      <path d="M128 105 Q140 120 152 105 Z" fill="#7D2E21" />
                      <path d="M134 112 Q140 117 146 112 Q140 110 134 112 Z" fill="#F08074" />
                    </g>
                  ) : mood === 'error' ? (
                    <path
                      d="M130 113 Q140 105 150 113"
                      fill="none"
                      stroke="#7D2E21"
                      strokeWidth="2.8"
                      strokeLinecap="round"
                    />
                  ) : mood === 'peek' ? (
                    <path
                      d="M133 108 Q141 114 150 105"
                      fill="none"
                      stroke="#7D2E21"
                      strokeWidth="2.7"
                      strokeLinecap="round"
                    />
                  ) : mood === 'privacy' ? (
                    <path
                      d="M135 108 Q140 111 145 108"
                      fill="none"
                      stroke="#7D2E21"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                  ) : (
                    <path
                      d="M131 107 Q140 115 149 107"
                      fill="none"
                      stroke="#7D2E21"
                      strokeWidth="2.8"
                      strokeLinecap="round"
                    />
                  )}
                </g>
              </g>

              {/* MANOS GRANDES CON GUANTES VERDES (suben fluidamente desde abajo para tapar los ojos) */}
              <g
                ref={handLeftRef}
                transform="translate(-20 132) rotate(-16 115 128)"
                filter={`url(#${id('handShadow')})`}
              >
                {/* Manga verde que sube desde debajo del encuadre */}
                <path
                  d="M90 212 L98 118 L128 122 L126 212 Z"
                  fill="#7DA973"
                />
                {/* Puño esmeralda */}
                <rect
                  x="94"
                  y="112"
                  width="36"
                  height="11"
                  rx="5.5"
                  transform="rotate(6 112 117)"
                  fill="#236E3A"
                />
                {/* Guante redondeado cubriendo el ojo izquierdo (cx≈115, cy≈92) */}
                <path
                  d="M94 94 C94 75, 106 69, 118 71 C128 73, 134 81, 135 92 C139 94, 140 102, 134 108 C128 114, 112 117, 102 113 C95 109, 94 102, 94 94 Z"
                  fill={`url(#${id('gloveGrad')})`}
                />
                {/* Brillo suave y líneas de dedos */}
                <ellipse
                  cx="108"
                  cy="83"
                  rx="7.5"
                  ry="4"
                  transform="rotate(-18 108 83)"
                  fill="#8CE092"
                  opacity="0.35"
                />
                <path
                  d="M110 73 L109 86 M119 73 L118 87 M127 77 L125 90"
                  fill="none"
                  stroke="#17471C"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  opacity="0.45"
                />
              </g>

              <g
                ref={handRightRef}
                transform="translate(20 132) rotate(16 165 128)"
                filter={`url(#${id('handShadow')})`}
              >
                {/* Manga verde derecha */}
                <path
                  d="M190 212 L182 118 L152 122 L154 212 Z"
                  fill="#7DA973"
                />
                {/* Puño esmeralda */}
                <rect
                  x="150"
                  y="112"
                  width="36"
                  height="11"
                  rx="5.5"
                  transform="rotate(-6 168 117)"
                  fill="#236E3A"
                />
                {/* Guante redondeado cubriendo el ojo derecho (cx≈165, cy≈92) */}
                <path
                  d="M186 94 C186 75, 174 69, 162 71 C152 73, 146 81, 145 92 C141 94, 140 102, 146 108 C152 114, 168 117, 178 113 C185 109, 186 102, 186 94 Z"
                  fill={`url(#${id('gloveGrad')})`}
                />
                {/* Brillo suave y líneas de dedos */}
                <ellipse
                  cx="172"
                  cy="83"
                  rx="7.5"
                  ry="4"
                  transform="rotate(18 172 83)"
                  fill="#8CE092"
                  opacity="0.35"
                />
                <path
                  d="M170 73 L171 86 M161 73 L162 87 M153 77 L155 90"
                  fill="none"
                  stroke="#17471C"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  opacity="0.45"
                />
              </g>
            </g>
          </g>

          {/* Línea base sutil donde se apoya el busto justo sobre el formulario */}
          <line
            x1="48"
            y1="182"
            x2="232"
            y2="182"
            stroke="#D6E5D0"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>

        {/* Píldora discreta de estado */}
        <div className="mt-1 h-5 flex items-center justify-center">
          {mood === 'privacy' ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#16291D] text-[#C8F3D2] text-[11px] font-semibold shadow-sm border border-[#2D553B]">
              <Lock className="h-3 w-3" aria-hidden="true" />
              <span>Privacidad activa</span>
            </span>
          ) : mood === 'peek' ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-agro-warn-bg text-agro-warn text-[11px] font-semibold shadow-sm border border-agro-warn/30">
              <Eye className="h-3 w-3" aria-hidden="true" />
              <span>Contraseña visible</span>
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default AgroMascot;
