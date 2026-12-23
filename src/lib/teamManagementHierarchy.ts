import type { CommercialPeer, TeamMember, TeamNetworkCounts, TeamPreview2027 } from "./teamManagementApi";
export interface TeamHierarchyFocus { area: number; coordination?: number }

type HierarchyMember = Pick<TeamMember, "id" | "name" | "level" | "label" | "areaKey" | "areaLabel" | "coordinationKey" | "coordinationLabel" | "endedAt">;
export interface PreviewMember extends HierarchyMember {
  counts: TeamNetworkCounts;
}
export type DirectoryMember = HierarchyMember & { readOnly: true; key: number };

export function buildCommercialHierarchy(own: TeamMember[], directory: CommercialPeer[]) {
  const people: (TeamMember | DirectoryMember)[] = [...own];
  for (const [index, peer] of directory.entries()) {
    const parent = own.find(m => m.areaKey === peer.areaKey && m.coordinationKey === peer.coordinationKey);
    if (!parent) continue;
    people.push({ ...peer, id: `peer-${peer.level}-${peer.key}-${index}`, readOnly: true, endedAt: null,
      areaLabel: parent.areaLabel, coordinationLabel: parent.coordinationLabel });
  }
  return buildTeamHierarchy(people, people);
}

export interface TeamHierarchyCoordination<T = TeamMember> {
  key: number;
  label: string;
  managers: T[];
  members: T[];
}
export interface TeamHierarchyArea<T = TeamMember> {
  key: number;
  label: string;
  managers: T[];
  coordinations: TeamHierarchyCoordination<T>[];
}

// Group by the full path so that repeated keys in different branches stay separate.
export function buildPreviewHierarchy(data?: TeamPreview2027) {
  const nodes = new Map<string, PreviewMember>();
  const seen = new Set<string>();
  for (const row of data?.items ?? []) {
    if (seen.has(row.code)) continue;
    seen.add(row.code);
    const { area, coordination, commercial } = row.hierarchy;
    const areaKey = area.key ?? 0;
    const coordinationKey = coordination.key ?? 0;
    const areaLabel = area.region || (areaKey ? `Sênior ${areaKey}` : "Sênior não identificado");
    const coordinationLabel = coordination.region || (coordinationKey ? `Líder ${coordinationKey}` : "Líder não identificado");
    const areaId = String(areaKey);
    const leaderId = `${areaId}-${coordinationKey}`;
    const commercialLabel = commercial.region || `Comercial ${commercial.key ?? "sem identificação"}`;
    for (const [level, id, label, name] of [
      [5, areaId, areaLabel, area.name],
      [4, leaderId, coordinationLabel, coordination.name],
      [3, `${leaderId}-${commercial.key ?? 0}`, commercialLabel, commercial.name || commercialLabel],
    ] as const) {
      let node = nodes.get(id);
      if (!node) {
        node = { id, level, label, name: name || "Gestor não informado", areaKey,
          areaLabel, coordinationKey: level === 5 ? 0 : coordinationKey, coordinationLabel, endedAt: null,
          counts: { id, agencies: data.snapshot ? 0 : null, pas: data.snapshot ? 0 : null, stores: data.storesAvailable ? 0 : null } };
        nodes.set(id, node);
      }
      for (const field of ["agencies", "pas", "stores"] as const) {
        if (node.counts[field] !== null) node.counts[field] += row[field];
      }
    }
  }
  const members = [...nodes.values()];
  return buildTeamHierarchy(members, members);
}

// Build from authorized assignments, then prune matches. Ancestors remain as
// context when a search/status/role filter matches only their descendants.
export function buildTeamHierarchy<T extends HierarchyMember>(
  members: T[],
  matches: T[],
): TeamHierarchyArea<T>[] {
  const matchIds = new Set(matches.filter((m) => !m.endedAt).map((m) => m.id));
  const areas = new Map<number, TeamHierarchyArea<T>>();
  const seen = new Set<string>();
  for (const member of members) {
    if (member.endedAt || seen.has(member.id)) continue;
    seen.add(member.id);
    const areaKey = member.areaKey || 0;
    if (!areas.has(areaKey))
      areas.set(areaKey, {
        key: areaKey,
        label: member.areaLabel || "Gestão sem identificação",
        managers: [],
        coordinations: [],
      });
    const area = areas.get(areaKey)!;
    if (member.level === 5) {
      area.managers.push(member);
      continue;
    }
    const coordinationKey = member.coordinationKey || 0;
    let coordination = area.coordinations.find((c) => c.key === coordinationKey);
    if (!coordination) {
      coordination = {
        key: coordinationKey,
        label: member.coordinationLabel || "Agrupamento sem identificação",
        managers: [],
        members: [],
      };
      area.coordinations.push(coordination);
    }
    if (member.level === 4) coordination.managers.push(member);
    else coordination.members.push(member);
  }
  const sortPeople = (people: T[]) =>
    people.sort((a, b) => a.name.localeCompare(b.name, "pt-BR") || a.id.localeCompare(b.id));
  return [...areas.values()]
    .map((area) => ({
      ...area,
      managers: sortPeople(area.managers),
      coordinations: area.coordinations
        .map((coordination) => ({
          ...coordination,
          managers: sortPeople(coordination.managers),
          members: sortPeople(coordination.members.filter((m) => matchIds.has(m.id))),
        }))
        .filter((c) => c.members.length || c.managers.some((m) => matchIds.has(m.id)))
        .sort((a, b) => a.label.localeCompare(b.label, "pt-BR") || a.key - b.key),
    }))
    .filter((a) => a.coordinations.length || a.managers.some((m) => matchIds.has(m.id)))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR") || a.key - b.key);
}
