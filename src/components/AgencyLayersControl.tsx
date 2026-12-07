import { useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import type { InssMapData } from "@/lib/inssApi";
import MapLayerMenu, { MapLayerOption } from "@/components/MapLayerMenu";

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
  const active = bankingVisible || inssVisible;
  const selection = active
    ? { bank: bankingVisible, inss: inssVisible }
    : preferred;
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
    <MapLayerMenu
      open={open}
      onOpenChange={setOpen}
      label="Camadas de agências"
      hint="Selecione pelo menos um tipo."
      trigger={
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
            setOpen(true);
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
      }
    >
      <MapLayerOption
        label="Agências Bradesco"
        checked={selection.bank}
        disabled={bankingLoading || !bankingAvailable}
        onChange={() => choose("bank")}
      />
      <MapLayerOption
        label="Agências INSS"
        checked={selection.inss}
        onChange={() => choose("inss")}
      />
      {inssVisible && (
        <div
          className="border-t border-slate-100 px-2 pt-2 text-[11px] leading-4 text-slate-500"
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
            <p>{metadata.points.toLocaleString("pt-BR")} pontos INSS</p>
          ) : null}
        </div>
      )}
    </MapLayerMenu>
  );
}
