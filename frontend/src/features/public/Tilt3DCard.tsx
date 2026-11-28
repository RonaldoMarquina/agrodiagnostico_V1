import { useRef, type PointerEvent, type ReactNode } from 'react';

interface Tilt3DCardProps {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
  glare?: boolean;
}

export function Tilt3DCard({
  children,
  className = '',
  maxTilt = 8,
  glare = true,
}: Tilt3DCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse') return;
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const node = cardRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    const rotateY = (px - 0.5) * (maxTilt * 2);
    const rotateX = (0.5 - py) * (maxTilt * 2);

    node.style.transform = `perspective(950px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translate3d(0, -2px, 0)`;
    node.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
    node.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
    node.style.setProperty('--go', '1');
  }

  function handlePointerLeave() {
    const node = cardRef.current;
    if (!node) return;
    node.style.transform = '';
    node.style.setProperty('--go', '0');
  }

  return (
    <div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`agro-tilt-card relative overflow-hidden ${className}`}
    >
      {children}
      {glare ? (
        <div
          aria-hidden="true"
          className="agro-tilt-glare pointer-events-none absolute inset-0 rounded-[inherit]"
        />
      ) : null}
    </div>
  );
}
