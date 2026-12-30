import { apiFetch } from "@/lib/apiClient";
import type { QueryClient } from "@tanstack/react-query";

export type TeamStatus = "ativo" | "ferias" | "afastado" | "licenca";
export interface TeamEvent {
  id: string;
  assignmentId: string;
  employeeId: number;
  status: TeamStatus;
  start: string;
  end: string | null;
  returnDate: string | null;
  notes: string;
  authorName: string;
  authorId: number;
  recordedAt: string;
  revision: number;
  cancelledAt: string | null;
  cancelledBy: string | null;
  cancellationReason: string | null;
}
export interface TeamMember {
  superiors?: Array<{
    level: number;
    employeeId: number;
    name: string;
    region: string;
  }>;
  id: string;
  employeeId: number;
  name: string;
  level: 3 | 4 | 5;
  key: number;
  label: string;
  areaKey: number;
  coordinationKey: number;
  regionKey: number;
  areaLabel: string;
  coordinationLabel: string;
  startedAt: string;
  endedAt: string | null;
  version: number;
  canManage: boolean;
  situation: Partial<TeamEvent> & { status: TeamStatus; registered: boolean };
  scheduled: TeamEvent[];
}
export interface TeamPage {
  date: string;
  items: TeamMember[];
  generatedAt: string;
}
export interface TeamNetworkCounts {
  id: string;
  agencies: number | null;
  pas: number | null;
  stores: number | null;
}
export interface TeamNetwork {
  period: number;
  snapshot: string | null;
  storesAvailable: boolean;
  items: TeamNetworkCounts[];
}
export interface TeamPreview2027 extends Omit<TeamNetwork, "items"> {
  items: Array<Pick<TeamNetworkRow, "code" | "hierarchy"> & { agencies: number; pas: number; stores: number }>;
}
export type TeamNetworkKind = "AG" | "PA" | "BE";
export interface TeamNetworkLeader {
  key: number | null;
  region: string | null;
  name: string | null;
  employeeId: number | null;
}
export interface TeamNetworkRow {
  code: string;
  name: string;
  agencyCode: string;
  agencyName: string | null;
  storeCounts?: { total: number | null; traditional: number | null; island: number | null };
  storeType?: "Tradicional" | "Ilha";
  hierarchy: Record<"area" | "coordination" | "commercial", TeamNetworkLeader>;
}
export interface TeamNetworkDetails {
  kind: TeamNetworkKind;
  preview2027?: boolean;
  period: number;
  snapshot: string | null;
  available: boolean;
  total: number;
  items: TeamNetworkRow[];
}
export interface TeamExportData extends TeamPage {
  events: TeamEvent[];
}
export interface TeamDetail {
  date: string;
  member: TeamMember;
  profile?: {
    email: string | null;
    mobilePhone: string | null;
    employeeAddress: string | null;
    admissionDate: string | null;
    departmentStartDate: string | null;
  };
  events: TeamEvent[];
}
export interface SituationInput {
  calendarDays?: number;
  indefinite?: boolean;
  status: TeamStatus;
  start: string;
  end: string;
  returnDate: string;
  notes: string;
}
const base = `${import.meta.env.VITE_API_BASE_URL ?? ""}/api/gestao-equipe`;
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(`${base}${path}`, init);
  const body = await response.json();
  if (!response.ok)
    throw Object.assign(new Error(
      body.detail || body.message || "Não foi possível carregar a equipe.",
    ), { code: body.code });
  return body as T;
}
export type TeamAdmin = { funcional: string; nome: string; email: string | null };
export const fetchTeamAdmins = (signal?: AbortSignal) =>
  request<{ items: TeamAdmin[] }>("/administradores", { signal });
export const removeTeamAdmin = (funcional: string) =>
  request<{ funcional: string }>(`/administradores/${encodeURIComponent(funcional)}`, { method: "DELETE" });
export async function lookupTeamAdmin(funcional: string): Promise<TeamAdmin | null> {
  try {
    return await request<TeamAdmin>(`/administradores/funcionario?funcional=${encodeURIComponent(funcional)}`);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "TEAM_EMPLOYEE_NOT_FOUND") return null;
    throw error;
  }
}
export const addTeamAdmin = (input: { funcional: string; manual?: Pick<TeamAdmin, "nome" | "email"> }) =>
  request<TeamAdmin>("/administradores", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
export const fetchTeam = (former: boolean, signal?: AbortSignal) =>
  request<TeamPage>(`?former=${former}`, { signal }).then((page) => ({
    ...page,
    items: page.items.map(formatMemberLabels),
  }));
export const fetchTeamMember = (id: string, signal?: AbortSignal) =>
  request<TeamDetail>(`/${id}`, { signal }).then(formatDetailLabels);
export type CommercialPeer = Pick<TeamMember, "key" | "areaKey" | "coordinationKey" | "name" | "label"> & { level: 3 | 4 };
export const fetchCommercialPeers = async (signal?: AbortSignal) => {
  const { items } = await request<{ items: CommercialPeer[] }>("/organograma/pares", { signal });
  return items.map(item => ({ ...item, label: formatHierarchyLabel(item.label) }));
};
export type TeamAgency = { code: string; name: string };
export type TeamSeat = { code: string | null; name: string | null };
export type OwnSeat = TeamSeat & { id: string; regionKey: number };
export function invalidateTeamSeatQueries(client: QueryClient) {
  for (const key of ["team-seat", "team-seats", "territory-commercial-seats", "territory-marker-details", "pade-territories", "territory-simulation"]) {
    void client.invalidateQueries({ queryKey: [key] });
  }
}
export const fetchOwnSeats = (signal?: AbortSignal) =>
  request<{ seats: OwnSeat[]; agencies: TeamAgency[] }>("/minhas-sedes", { signal });
export const fetchTeamSeats = (signal?: AbortSignal) =>
  request<{ seats: (TeamSeat & { id: string })[]; agencies: TeamAgency[] }>("/sedes", { signal });
export const saveTeamSeats = (changes: {id:string; code:string; previous:string | null}[]) =>
  request<{updated:number}>("/sedes", {
    method:"PUT", headers:{"Content-Type":"application/json"}, body:JSON.stringify({changes}),
  });
export const fetchTeamSeat = (id: string, list: boolean, signal?: AbortSignal) =>
  request<{ seat: TeamSeat; agencies: TeamAgency[] }>(`/${id}/sede?agencias=${list ? 1 : 0}`, { signal });
export const saveTeamSeat = (id: string, code: string, previous: string | null) =>
  request<TeamAgency>(`/${id}/sede`, {
    method: "PUT", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, previous }),
  });
interface PeerCalendarRow {
  name: string;
  label: string;
  periods: { start: string; end: string | null }[];
}
export async function fetchPeerVacations(year: number, signal?: AbortSignal) {
  const { items } = await request<{ items: PeerCalendarRow[] }>(`/calendario/pares?ano=${year}`, { signal });
  return items.map(row => ({ ...row, label: formatHierarchyLabel(row.label) }));
}
export const fetchTeamNetwork = (signal?: AbortSignal) =>
  request<TeamNetwork>("/organograma/rede", { signal });
export const fetchTeamPreview2027 = (signal?: AbortSignal) =>
  request<TeamPreview2027>("/organograma/previa-2027", { signal });
export const fetchTeamPreviewDetails = (path: string, kind: TeamNetworkKind, signal?: AbortSignal) =>
  request<TeamNetworkDetails>(`/organograma/previa-2027/${encodeURIComponent(path)}/${kind}`, { signal });
export const fetchTeamNetworkDetails = (id: string, kind: TeamNetworkKind, signal?: AbortSignal) =>
  request<TeamNetworkDetails>(`/organograma/rede/${encodeURIComponent(id)}/${kind}`, { signal });
export const fetchTeamReturnDate = (end: string, signal?: AbortSignal) =>
  request<{ end: string; returnDate: string }>(
    `/retorno-previsto?fim=${encodeURIComponent(end)}`,
    { signal },
  );
export const fetchTeamVacationPeriod = (start: string, calendarDays: number, signal?: AbortSignal) =>
  request<{ start: string; calendarDays: number; end: string; returnDate: string }>(
    `/periodo-ferias?inicio=${encodeURIComponent(start)}&diasCorridos=${calendarDays}`,
    { signal },
  );
export const fetchTeamExport = (former: boolean, signal?: AbortSignal) =>
  request<TeamExportData>(`/exportacao?former=${former}`, { signal }).then(
    (data) => ({ ...data, items: data.items.map(formatMemberLabels) }),
  );
export const saveSituation = (member: TeamMember, value: SituationInput) =>
  request<TeamDetail>(`/${member.id}/situacoes`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "If-Match": `"${member.version}"`,
    },
    body: JSON.stringify(value),
  }).then(formatDetailLabels);
export const deleteSituation = (
  member: TeamMember,
  eventId: string,
) =>
  request<TeamDetail>(`/${member.id}/situacoes/${eventId}`, {
    method: "DELETE",
    headers: {
      "If-Match": `"${member.version}"`,
    },
  }).then(formatDetailLabels);
export const STATUS_LABEL: Record<TeamStatus, string> = {
  ativo: "Ativo",
  ferias: "Férias",
  afastado: "Afastado",
  licenca: "Licença",
};
export const LEVEL_LABEL: Record<number, string> = {
  3: "Ger. Comercial",
  4: "Ger. Comercial III",
  5: "Ger. Gestão",
};
function formatHierarchyLabel(value: string): string {
  return value
    .replace(
      /\bger[eê]ncias?\s+de\s+[aá]rea\b|\bgest[aã]o\s+de\s+[aá]rea\b|\bgerente\s+de\s+(?:[aá]rea|gest[aã]o)\b/gi,
      "Ger. Gestão",
    )
    .replace(
      /\bcoordena(?:[cç][aã]o|[cç][oõ]es|dor(?:es)?)\b|\bgerente\s+comercial\s+III\b/gi,
      "Ger. Comercial III",
    )
    .replace(
      /\bsupervis(?:[aã]o|[oõ]es|or(?:es)?)\b|\bgerente\s+comercial\b/gi,
      "Ger. Comercial",
    );
}
function formatMemberLabels(member: TeamMember): TeamMember {
  return {
    ...member,
    label: formatHierarchyLabel(member.label),
    areaLabel: formatHierarchyLabel(member.areaLabel),
    coordinationLabel: formatHierarchyLabel(member.coordinationLabel),
    ...(member.superiors
      ? {
          superiors: member.superiors.map((superior) => ({
            ...superior,
            region: formatHierarchyLabel(superior.region),
          })),
        }
      : {}),
  };
}
function formatDetailLabels(detail: TeamDetail): TeamDetail {
  return { ...detail, member: formatMemberLabels(detail.member) };
}
export const formatTeamDate = (value?: string | null) =>
  value
    ? new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(
        new Date(`${value.slice(0, 10)}T12:00:00Z`),
      )
    : "—";
export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .filter((n) => !["de", "da", "do", "dos", "das"].includes(n.toLowerCase()))
    .filter((_, i, all) => i === 0 || i === all.length - 1)
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
