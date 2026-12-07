import { useEffect, useRef, useState } from "react";
import { Building2, Landmark, Loader2, RefreshCw } from "lucide-react";
import type { InssMapData } from "@/lib/inssApi";

type Selection = { bank: boolean; inss: boolean };
export default function AgencyLayersControl({
  bankingVisible,
  bankingLoading,
  bankingAvailable = true,
  onBankingToggle,
  inssVisible,
  inssLoading,
  onInssChange,
  metadata,
  error,
  onRetry,
}: {
  bankingVisible: boolean;
  bankingLoading: boolean;
  bankingAvailable?: boolean;
  onBankingToggle: () => void | Promise<void>;
  inssVisible: boolean;
  inssLoading: boolean;
  onInssChange: (value: boolean) => void;
  metadata?: InssMapData["metadata"];
  error?: string | null;
  onRetry: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [preferred, setPreferred] = useState<Selection>({
    bank: true,
    inss: false,
  });
  const root = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const active = bankingVisible || inssVisible;
  const selection = active
    ? { bank: bankingVisible, inss: inssVisible }
    : preferred;
  const cancelClose = () => {
    if (timer.current) clearTimeout(timer.current);
  };
  const show = () => {
    cancelClose();
    setOpen(true);
  };
  const scheduleClose = () => {
    cancelClose();
    timer.current = setTimeout(() => setOpen(false), 180);
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);
  const apply = (next: Selection) => {
    if (next.bank !== bankingVisible && bankingAvailable && !bankingLoading)
      void onBankingToggle();
    if (next.inss !== inssVisible) onInssChange(next.inss);
  };
  const choose = (key: keyof Selection) => {
    const next = { ...selection, [key]: !selection[key] };
    if (!next.bank && !next.inss) return;
    setPreferred(next);
    apply(next);
  };
  return (
    <div
      ref={root}
      className="relative"
      onMouseEnter={show}
      onMouseLeave={scheduleClose}
      onFocus={show}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          scheduleClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          root.current?.querySelector("button")?.focus();
          setOpen(false);
        }
      }}
    >
      <button
        data-tutorial="map-agencies-toggle"
        type="button"
        title={
          active
            ? "Ocultar agências · passe o mouse para escolher as camadas"
            : "Mostrar agências · passe o mouse para escolher as camadas"
        }
        aria-label="Mostrar agências no mapa"
        aria-haspopup="true"
        aria-expanded={open}
        aria-pressed={active}
        disabled={bankingLoading}
        onClick={() => {
          if (active) {
            setPreferred({ bank: bankingVisible, inss: inssVisible });
            apply({ bank: false, inss: false });
          } else apply(preferred);
          show();
        }}
        className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold shadow-sm transition-colors ${active ? "border-slate-600 bg-slate-700 text-white shadow-slate-900/15" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"}`}
      >
        {bankingLoading || inssLoading ? (
          <Loader2
            className="h-3.5 w-3.5 animate-spin"
            aria-label="Carregando agências"
          />
        ) : (
          "AG"
        )}
        {inssVisible && (
          <span
            aria-hidden="true"
            className={`absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${error ? "bg-amber-500" : "bg-blue-600"}`}
          />
        )}
      </button>
      {open && (
        <div
          role="group"
          aria-label="Camadas de agências"
          className="absolute left-0 top-[calc(100%+0.4rem)] z-40 w-[min(284px,calc(100vw-100px))] rounded-xl border border-slate-200 bg-white p-2 shadow-lg shadow-slate-900/10 sm:w-[284px]"
        >
          <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Mostrar no mapa
          </p>
          {(
            [
              {
                key: "bank",
                label: "Agências bancárias",
                Icon: Building2,
                color: "text-red-600",
              },
              {
                key: "inss",
                label: "Agências INSS",
                Icon: Landmark,
                color: "text-blue-700",
              },
            ] as const
          ).map(({ key, label, Icon, color }) => (
            <label
              key={key}
              className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-xs text-slate-700 hover:bg-slate-50 has-[:disabled]:cursor-default has-[:disabled]:opacity-50"
            >
              <Icon className={`h-4 w-4 ${color}`} aria-hidden="true" />
              <span className="flex-1 font-medium">{label}</span>
              <input
                type="checkbox"
                className="h-4 w-4 accent-slate-700"
                checked={selection[key]}
                disabled={
                  key === "bank" && (bankingLoading || !bankingAvailable)
                }
                onChange={() => choose(key)}
              />
            </label>
          ))}
          <p className="px-2 pt-1 text-[11px] leading-4 text-slate-500">
            Você pode exibir as duas juntas. Use AG para ocultar.
          </p>
          {inssVisible && (
            <div
              className="mt-2 border-t border-slate-100 px-2 pt-2 text-[11px] leading-4 text-slate-500"
              aria-live="polite"
            >
              {inssLoading ? (
                <p>Carregando base INSS…</p>
              ) : error ? (
                <>
                  <p className="text-amber-800">{error}</p>
                  <button
                    type="button"
                    onClick={onRetry}
                    className="mt-1 inline-flex items-center gap-1 font-medium text-blue-800"
                  >
                    <RefreshCw size={12} />
                    Tentar novamente
                  </button>
                </>
              ) : metadata ? (
                <>
                  <p>
                    <strong className="font-semibold text-blue-800">
                      {metadata.points.toLocaleString("pt-BR")} pontos INSS
                    </strong>{" "}
                    · {metadata.pendingCoordinates.toLocaleString("pt-BR")} sem
                    coordenadas
                  </p>
                  <p className="mt-1">Fonte: INSS</p>
                </>
              ) : null}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
