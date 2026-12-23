import type { TeamMember, TeamNetworkKind, TeamNetworkRow } from "./teamManagementApi";

export const TEAM_NETWORK_TITLES: Record<TeamNetworkKind, string> = {
  AG: "Agências", PA: "Postos de atendimento", BE: "Bradesco Expresso",
};
export const TEAM_NETWORK_CODE_LABELS: Record<TeamNetworkKind, string> = {
  AG: "Cod. AG", PA: "Cod. PA", BE: "Chave Loja",
};
export const TEAM_NETWORK_LEVELS = [
  { key: "area", label: "Ger. Gestão" },
  { key: "coordination", label: "Ger. Comercial III" },
  { key: "commercial", label: "Ger. Comercial" },
] as const;
export const TEAM_NETWORK_STORE_COLUMNS = [
  { key: "total", label: "Lojas ativas (Varejo)" },
  { key: "traditional", label: "Tradicional" },
  { key: "island", label: "Ilha" },
] as const;

export const PREVIEW_LEVEL_LABEL = {
  5: "Gerente Sênior", 4: "Gerente Líder", 3: "Gerente Comercial",
};
export const PREVIEW_NETWORK_LEVELS = [
  { key: "area", label: "Gerência Sênior" },
  { key: "coordination", label: "Gerência Líder" },
  { key: "commercial", label: "Gerência Comercial" },
] as const;

export function teamNetworkDisplay(level: TeamMember["level"], kind: TeamNetworkKind, preview = false) {
  return { hierarchy: preview || level !== 3, summary: level !== 3, linkedAgency: kind !== "AG", storeCounts: kind === "AG", storeType: kind === "BE" };
}

export function linkedAgencyLabel(row: Pick<TeamNetworkRow, "agencyCode" | "agencyName">) {
  return `${row.agencyCode} - ${row.agencyName || "Nome não informado"}`;
}

export function teamNetworkFilename(kind: TeamNetworkKind, region: string) {
  const names = { AG: "Carteira de Agências", PA: "Carteira de PAs", BE: "Carteira de BEs" };
  const printable = Array.from(region.normalize("NFC"), character => character.charCodeAt(0) < 32 ? " " : character).join("");
  const clean = printable.replace(/[<>:"/\\|?*_]/g, " ").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "").slice(0, 120) || "Região";
  return `${names[kind]} - ${clean}.xlsx`;
}
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

export function filterTeamNetworkRows(rows: TeamNetworkRow[], search: string, includeHierarchy = true) {
  const term = normalize(search.trim());
  if (!term) return rows;
  return rows.filter(row => normalize([
    row.code, row.name, row.agencyCode, row.agencyName, row.storeType,
    ...(includeHierarchy ? TEAM_NETWORK_LEVELS.flatMap(({ key }) => {
      const leader = row.hierarchy?.[key];
      return leader ? [leader.key, leader.region, leader.name, leader.employeeId] : [];
    }) : []),
  ].join(" ")).includes(term));
}

export function teamNetworkSummary(rows: TeamNetworkRow[]) {
  const keys = (level: "coordination" | "commercial") => new Set(
    rows.map(row => row.hierarchy?.[level]?.key).filter(key => key != null),
  ).size;
  return { records: rows.length, coordinations: keys("coordination"), commercialManagers: keys("commercial") };
}
