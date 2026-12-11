import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

type OpenChange = (open: boolean) => void;
const MenuGroupContext = createContext<
  ((change: OpenChange) => () => void) | null
>(null);

export function MapLayerMenuGroup({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const active = useRef<OpenChange | null>(null);
  const activate = useCallback((change: OpenChange) => {
    const previous = active.current;
    active.current = change;
    if (previous !== change) previous?.(false);
    return () => {
      if (active.current === change) active.current = null;
    };
  }, []);
  return (
    <MenuGroupContext.Provider value={activate}>
      <div className={className}>{children}</div>
    </MenuGroupContext.Provider>
  );
}

export default function MapLayerMenu({
  open,
  onOpenChange,
  label,
  trigger,
  children,
  hint,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  trigger: ReactNode;
  children: ReactNode;
  hint: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const activate = useContext(MenuGroupContext);
  const [left, setLeft] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const cancelPending = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = undefined;
  };
  const show = () => {
    cancelPending();
    onOpenChange(true);
  };
  const scheduleOpen = () => {
    cancelPending();
    if (!open) timer.current = setTimeout(show, 300);
  };
  const scheduleClose = () => {
    cancelPending();
    timer.current = setTimeout(() => onOpenChange(false), 120);
  };
  useLayoutEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (open) return activate?.(onOpenChange);
  }, [activate, open, onOpenChange]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  useLayoutEffect(() => {
    if (!open) return;
    const position = () => {
      const x = root.current?.getBoundingClientRect().left ?? 0;
      const width = Math.min(220, window.innerWidth - 32);
      setLeft(
        Math.max(16 - x, Math.min(0, window.innerWidth - 16 - x - width)),
      );
    };
    position();
    window.addEventListener("resize", position);
    return () => window.removeEventListener("resize", position);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) onOpenChange(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (timer.current) clearTimeout(timer.current);
      if (root.current?.contains(document.activeElement))
        root.current.querySelector("button")?.focus();
      onOpenChange(false);
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open, onOpenChange]);
  return (
    <div
      ref={root}
      className="relative"
      onMouseEnter={scheduleOpen}
      onMouseLeave={scheduleClose}
      onFocus={(event) => {
        if (event.target.matches(":focus-visible")) show();
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          scheduleClose();
      }}
    >
      {trigger}
      <div
        data-map-layer-menu
        data-state={open ? "open" : "closed"}
        role="group"
        aria-label={label}
        aria-hidden={!open}
        {...(!open ? { inert: "" } : {})}
        style={{ left }}
        className={`absolute top-full z-40 pt-1.5 transition-[opacity,transform,visibility] duration-200 ease-out motion-reduce:transform-none motion-reduce:transition-none ${open ? "visible translate-y-0 opacity-100" : "pointer-events-none invisible -translate-y-1 opacity-0"}`}
      >
        <div className="w-[220px] max-w-[calc(100vw-32px)] rounded-xl border border-slate-200 bg-white p-2 shadow-lg shadow-slate-900/10">
          <p className="px-1 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Mostrar no mapa
          </p>
          <div className="space-y-1">{children}</div>
          <p className="pt-2 text-[11px] text-slate-500">{hint}</p>
        </div>
      </div>
    </div>
  );
}

export function MapLayerOption({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={onChange}
      className={`flex w-full items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-xs transition-colors disabled:cursor-default disabled:opacity-50 ${checked ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:bg-slate-50"}`}
    >
      <span>{label}</span>
      <span
        aria-hidden="true"
        className={`h-4 w-4 shrink-0 rounded border text-center text-[10px] leading-[14px] ${checked ? "border-slate-700 bg-slate-700 text-white" : "border-slate-300 bg-white text-transparent"}`}
      >
        ✓
      </span>
    </button>
  );
}
