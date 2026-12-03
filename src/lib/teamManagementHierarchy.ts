import type { TeamMember } from "./teamManagementApi";
export interface TeamHierarchyFocus { area: number; coordination?: number }

export interface TeamHierarchyCoordination {
  key: number;
  label: string;
  managers: TeamMember[];
  members: TeamMember[];
}
export interface TeamHierarchyArea {
  key: number;
  label: string;
  managers: TeamMember[];
  coordinations: TeamHierarchyCoordination[];
}

// Build from authorized assignments, then prune matches. Ancestors remain as
// context when a search/status/role filter matches only their descendants.
export function buildTeamHierarchy(
  members: TeamMember[],
  matches: TeamMember[],
): TeamHierarchyArea[] {
  const matchIds = new Set(matches.filter((m) => !m.endedAt).map((m) => m.id));
  const areas = new Map<number, TeamHierarchyArea>();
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
  const sortPeople = (people: TeamMember[]) =>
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
