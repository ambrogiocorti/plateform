import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

export interface SheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Bottom sheet for phones, centred panel on larger screens. Uses the native
 * <dialog> element: focus trap, Esc to close and inert background for free.
 */
export function Sheet({ open, title, onClose, children, footer }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal?.();
    if (!open && dialog.open) dialog.close?.();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="m-0 mt-auto max-h-[85dvh] w-full max-w-none rounded-t-[16px] bg-surface p-0 text-text backdrop:bg-nav/60 sm:m-auto sm:max-w-lg sm:rounded-[12px]"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <h2 className="text-lg font-extrabold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Chiudi" className="grid size-11 place-items-center text-muted">
            <X size={22} aria-hidden />
          </button>
        </header>
        <div className="pf-scroll-hidden flex-1 overflow-y-auto px-4 py-3">{children}</div>
        {footer && <footer className="border-t border-border px-4 py-3">{footer}</footer>}
      </div>
    </dialog>
  );
}
