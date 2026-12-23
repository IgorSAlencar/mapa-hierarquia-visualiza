import { useEffect, useMemo, useState } from "react";
import { Download, Loader2, Printer } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SelectField } from "@/components/ui/select-field";
import { organogramSvg, paperMillimeters, type OrganogramScene, type PaperOrientation, type PaperSize } from "@/lib/teamOrganogramScene";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  getScene: () => Promise<OrganogramScene>;
}

export default function TeamOrganogramExportDialog({ open, onOpenChange, getScene }: Props) {
  const [scene, setScene] = useState<OrganogramScene | null>(null);
  const [paper, setPaper] = useState<PaperSize>("A4");
  const [orientation, setOrientation] = useState<PaperOrientation>("landscape");
  const [format, setFormat] = useState("jpeg");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    let active = true;
    setScene(null); setError("");
    void getScene().then((value) => { if (active) setScene(value); })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Não foi possível preparar o organograma."); });
    return () => { active = false; };
  }, [open, getScene]);
  const page = useMemo(() => ({ paper, orientation }), [paper, orientation]);
  const size = paperMillimeters(page);
  const preview = useMemo(() => scene ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(organogramSvg(scene, page))}` : "", [scene, page]);
  const run = async (print: boolean) => {
    if (!scene || busy) return;
    setBusy(true); setError("");
    try {
      const exporter = await import("@/lib/teamOrganogramExport");
      if (print) await exporter.printOrganogram(scene, page);
      else {
        const blob = format === "jpeg" ? await exporter.exportOrganogramJpeg(scene, page)
          : format === "pdf" ? await exporter.exportOrganogramPdf(scene, page)
          : await exporter.exportOrganogramPowerPoint(scene, page);
        exporter.downloadOrganogram(blob, `organograma-${paper.toLowerCase()}-${orientation === "landscape" ? "paisagem" : "retrato"}.${format === "jpeg" ? "jpg" : format}`);
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível exportar o organograma."); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(value) => { if (!busy) onOpenChange(value); }}>
      <DialogContent className="tm-org-export-dialog">
        <DialogHeader>
          <DialogTitle>Exportar ou imprimir organograma</DialogTitle>
          <DialogDescription>Inclui toda a hierarquia aberta, inclusive os cartões fora da área visível. Preserva o fundo e a exibição das situações.</DialogDescription>
        </DialogHeader>
        <div className="tm-org-export-options">
          <label>Papel<SelectField accent="brand" aria-label="Tamanho do papel" value={paper} disabled={busy}
            onValueChange={(value) => setPaper(value as PaperSize)}
            options={[{ value: "A4", label: "A4" }, { value: "A3", label: "A3" }]} /></label>
          <label>Orientação<SelectField accent="brand" aria-label="Orientação da página" value={orientation} disabled={busy}
            onValueChange={(value) => setOrientation(value as PaperOrientation)}
            options={[{ value: "landscape", label: "Paisagem" }, { value: "portrait", label: "Retrato" }]} /></label>
          <label>Arquivo<SelectField accent="brand" aria-label="Formato de exportação" value={format} disabled={busy} onValueChange={setFormat}
            options={[{ value: "jpeg", label: "JPEG · alta resolução" }, { value: "pdf", label: "PDF · pronto para imprimir" }, { value: "pptx", label: "PowerPoint · editável" }]} /></label>
        </div>
        <div className="tm-org-export-preview">
          {scene ? <img src={preview} alt="Prévia da página do organograma" style={{ aspectRatio: `${size.width} / ${size.height}` }} />
            : error ? <div>Prévia indisponível</div> : <div role="status"><Loader2 className="animate-spin" size={24} />Preparando prévia…</div>}
        </div>
        <p className="tm-org-export-note">
          {format === "jpeg" ? `300 dpi · ${Math.round(size.width / 25.4 * 300)} × ${Math.round(size.height / 25.4 * 300)} pixels.`
            : format === "pdf" ? "PDF em alta resolução (300 dpi), pronto para impressão."
            : "Cápsulas, avatares, conexões e textos editáveis, nas posições da tela."}
          {" "}O organograma será ajustado a uma página, sem cortes.
        </p>
        {error && <p className="tm-org-export-error" role="alert">{error}</p>}
        <div className="tm-org-export-actions">
          <button type="button" className="tm-org-control" disabled={!scene || busy} onClick={() => void run(true)}><Printer size={17} />Imprimir</button>
          <button type="button" className="tm-org-control tm-org-export-primary" disabled={!scene || busy} onClick={() => void run(false)}>
            {busy ? <Loader2 size={17} className="animate-spin" /> : <Download size={17} />}
            {busy ? "Preparando…" : format === "jpeg" ? "Baixar JPEG" : format === "pdf" ? "Baixar PDF" : "Baixar PowerPoint"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
