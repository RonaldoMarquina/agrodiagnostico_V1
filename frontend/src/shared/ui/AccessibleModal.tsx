import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

export function AccessibleModal({
  open,
  title,
  onClose,
  maxWidthClassName = 'max-w-lg',
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  maxWidthClassName?: string;
  children: ReactNode;
}) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`agro-card w-full ${maxWidthClassName} max-h-[90vh] overflow-y-auto p-6 space-y-4`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-agro-border pb-3">
          <h2 className="text-lg font-semibold text-agro-ink">{title}</h2>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="inline-flex items-center justify-center min-h-touch min-w-touch rounded-agro text-agro-muted hover:bg-agro-bg hover:text-agro-ink"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div>{children}</div>
      </div>
    </div>
  );
}
