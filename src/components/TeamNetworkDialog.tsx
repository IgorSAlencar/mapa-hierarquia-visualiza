import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, ChevronLeft, ChevronRight, Download, Loader2, Network, Search, Store, UsersRound } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { PreviewMember } from "@/lib/teamManagementHierarchy";
import { fetchTeamNetworkDetails, fetchTeamPreviewDetails, formatTeamDate, initials, LEVEL_LABEL, type TeamMember, type TeamNetworkKind, type TeamNetworkLeader } from "@/lib/teamManagementApi";
import { PREVIEW_LEVEL_LABEL, PREVIEW_NETWORK_LEVELS, filterTeamNetworkRows, linkedAgencyLabel, TEAM_NETWORK_CODE_LABELS, TEAM_NETWORK_LEVELS, TEAM_NETWORK_STORE_COLUMNS, TEAM_NETWORK_TITLES, teamNetworkDisplay, teamNetworkSummary } from "@/lib/teamNetworkModel";

const pageSize = 50;

function HierarchyCell({ leader }: { leader?: TeamNetworkLeader }) {
  return <div className="tm-network-leader" title={leader?.employeeId ? `Funcional ${leader.employeeId} · Chave ${leader.key}` : undefined}>
    <span className="tm-network-leader__avatar" aria-hidden="true">{leader?.name ? initials(leader.name) : "—"}</span>
    <span><strong>{leader?.name || "Gestor não informado"}</strong>
      <small>{leader?.region || (leader?.key ? `Chave ${leader.key}` : "Região não informada")}</small></span>
  </div>;
}

export default function TeamNetworkDialog({ member, kind, onClose, onRestoreFocus }: {
  member: TeamMember | PreviewMember;
  kind: TeamNetworkKind;
  onClose: () => void;
  onRestoreFocus: () => void;
}) {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const preview = "counts" in member;
  const levels = preview ? PREVIEW_NETWORK_LEVELS : TEAM_NETWORK_LEVELS;
  const display = teamNetworkDisplay(member.level, kind, preview);
  const query = useQuery({
    queryKey: ["team-network-details", user.funcional, user.role, user.isAdmin, preview, member.id, kind],
    queryFn: ({ signal }) => preview ? fetchTeamPreviewDetails(member.id, kind, signal) : fetchTeamNetworkDetails(member.id, kind, signal),
    staleTime: 30_000,
    retry: 1,
  });
  const rows = useMemo(() => filterTeamNetworkRows(query.data?.items ?? [], search, display.hierarchy), [query.data, search, display.hierarchy]);
  const summary = useMemo(() => teamNetworkSummary(query.data?.items ?? []), [query.data]);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pages);
  const visible = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const period = query.data?.period ? `${String(query.data.period).slice(4)}/${String(query.data.period).slice(0, 4)}` : "mês anterior";
  const reference = kind === "BE" ? `Lojas ativas em ${period}`
    : query.data?.snapshot ? `Fotografia de ${formatTeamDate(query.data.snapshot.slice(0, 10))}` : "Rede de agências e PAs";
  const UnitIcon = kind === "BE" ? Store : Building2;
  const number = (value: number) => query.data?.available ? value.toLocaleString("pt-BR") : "—";
  const download = async () => {
    if (!query.data?.available || !rows.length) return;
    setExporting(true);
    setExportError("");
    try {
      const { downloadTeamNetworkExcel } = await import("@/lib/teamNetworkExcelExport");
      await downloadTeamNetworkExcel({ member, data: query.data, rows, search });
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Não foi possível baixar o Excel. Tente novamente.");
    } finally {
      setExporting(false);
    }
  };

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className={`tm-network-dialog ${!display.hierarchy ? "tm-network-dialog--commercial" : ""}`} onCloseAutoFocus={event => { event.preventDefault(); onRestoreFocus(); }}>
      <div className="tm-network-heading">
        <DialogHeader className="tm-network-title-block">
          <span className="tm-network-eyebrow"><Network size={14} aria-hidden="true" />{preview ? "Prévia 2027 · Simulação" : "Carteira da região"}</span>
          <DialogTitle>{TEAM_NETWORK_TITLES[kind]}{query.data?.available && <span className="tm-network-title-count"> ({number(query.data.total)})</span>}</DialogTitle>
          <DialogDescription>{reference}{display.hierarchy ? " · Hierarquia comercial" : ""}
            {display.storeCounts && <span className="tm-network-reference">Lojas ativas em {period} · Varejo: Tradicional + Ilha</span>}
          </DialogDescription>
        </DialogHeader>
        <div className="tm-network-owner">
          <span className="tm-network-owner__avatar" aria-hidden="true">{initials(member.name)}</span>
          <div><small>Carteira de</small><strong>{member.name}</strong><span>{(preview ? PREVIEW_LEVEL_LABEL : LEVEL_LABEL)[member.level]}{member.label !== member.name && ` · ${member.label}`}</span></div>
        </div>
      </div>
      {display.summary && <div className="tm-network-summary" aria-label="Resumo da região">
        <div><span className="tm-network-summary__icon"><UnitIcon size={20} aria-hidden="true" /></span><span><strong>{number(summary.records)}</strong><small>{kind === "AG" ? "Agências abertas" : kind === "PA" ? "PAs abertos" : "BEs ativos"}</small></span></div>
        <div><span className="tm-network-summary__icon"><Network size={20} aria-hidden="true" /></span><span><strong>{number(summary.coordinations)}</strong><small>{preview ? "Gerências líderes" : "Ger. Comerciais III"}</small></span></div>
        <div><span className="tm-network-summary__icon"><UsersRound size={20} aria-hidden="true" /></span><span><strong>{number(summary.commercialManagers)}</strong><small>{preview ? "Gerências comerciais" : "Ger. Comerciais"}</small></span></div>
      </div>}
      {query.isPending ? <div className="tm-network-message" role="status"><Loader2 size={20} className="animate-spin" />Carregando lista…</div>
        : query.isError ? <div className="tm-network-message" role="alert"><p>{query.error.message}</p><button type="button" onClick={() => void query.refetch()}>Tentar novamente</button></div>
        : !query.data.available ? <p className="tm-network-message">{kind === "BE" ? `Não há dados de lojas ativas para ${period}.` : "Não há fotografia da rede disponível."}</p>
        : <>
          <div className="tm-network-toolbar">
            <label className="tm-network-search"><Search size={17} aria-hidden="true" /><input
              aria-label="Buscar por código, nome ou agência" placeholder={display.hierarchy ? "Buscar agência, gestor, região ou código" : "Buscar por código, nome ou agência"}
              value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></label>
            <button type="button" className="tm-network-export" onClick={() => void download()} disabled={!rows.length || exporting}
              title="Baixar todos os resultados da busca, de todas as páginas">
              {exporting ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <Download size={17} aria-hidden="true" />}
              {exporting ? "Preparando Excel…" : "Baixar Excel"}
            </button>
          </div>
          {exportError && <p className="tm-network-export-error" role="alert">{exportError}</p>}
          {rows.length ? <>
            <div className="tm-network-table-wrap">
              <table className="tm-network-table" aria-label={`Lista de ${TEAM_NETWORK_TITLES[kind].toLocaleLowerCase("pt-BR")}`}>
                <thead><tr><th scope="col">{TEAM_NETWORK_CODE_LABELS[kind]}</th><th scope="col">Nome</th>{display.linkedAgency && <th scope="col">Agência vinculada</th>}
                  {display.storeType && <th scope="col">Tipo de posto</th>}
                  {display.storeCounts && TEAM_NETWORK_STORE_COLUMNS.map(column => <th scope="col" key={column.key} className="tm-network-store-count">{column.label}</th>)}
                  {display.hierarchy && levels.map(level => <th scope="col" key={level.key}>{level.label}</th>)}</tr></thead>
                <tbody>{visible.map(row => <tr key={row.code}><td className="tm-network-code">{row.code}</td><td><strong className="tm-network-unit-name">{row.name}</strong></td>
                  {display.linkedAgency && <td className="tm-network-linked-agency">{linkedAgencyLabel(row)}</td>}
                  {display.storeType && <td className="tm-network-store-type">{row.storeType || "—"}</td>}
                  {display.storeCounts && TEAM_NETWORK_STORE_COLUMNS.map(column => <td key={column.key} className="tm-network-store-count"
                    title={`Lojas ativas em ${period} · Varejo: Tradicional + Ilha`}>{row.storeCounts?.[column.key]?.toLocaleString("pt-BR") ?? "—"}</td>)}
                  {display.hierarchy && levels.map(level => <td key={level.key}><HierarchyCell leader={row.hierarchy?.[level.key]} /></td>)}
                </tr>)}</tbody>
              </table>
            </div>
            <div className="tm-network-pagination">
              <span aria-live="polite"><strong>{(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, rows.length)}</strong> de {rows.length.toLocaleString("pt-BR")} registros{search.trim() ? " na busca" : ""}<small>Excel inclui todas as páginas da busca</small></span>
              <div><button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={15} aria-hidden="true" />Anterior</button>
                <span className="tm-network-page-number">{currentPage} / {pages}</span>
                <button type="button" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>Próxima<ChevronRight size={15} aria-hidden="true" /></button></div>
            </div>
          </> : <p className="tm-network-message">{search.trim() ? "Nenhum resultado para esta busca." : "Nenhum registro neste vínculo."}</p>}
        </>}
    </DialogContent>
  </Dialog>;
}
