import { assignTerritoryColors } from '../../shared/territoryColors.js';
import { mergeTerritories, territoryLabel } from '../../shared/territoryGeometry.js';
import type { TerritoryAreaGroup, TerritoryData } from './territoryApi';

export type TerritoryColorLevel = 'commercial' | 'coordination' | 'area';

export function territoryRegionName(description: string) {
  return description.split(' · ', 1)[0].trim();
}

/** Only the visible members participate, even when a complete group is in the legend. */
export function dissolveTerritoryGroups(areas: GeoJSON.FeatureCollection, groups: TerritoryAreaGroup[],
  selectedKeys: readonly number[], hiddenKey?: number) {
  const selected = new Set(selectedKeys);
  if (hiddenKey != null) selected.delete(hiddenKey);
  const members = new Map<number, TerritoryAreaGroup>();
  for (const group of groups) for (const key of group.managerKeys) {
    if (selected.has(key)) members.set(key, group);
  }
  const grouped = new Map<TerritoryAreaGroup, GeoJSON.Feature[]>();
  for (const feature of areas.features) {
    const key = Number(feature.properties?.chave_supervisao);
    if (!selected.has(key)) continue;
    // An executive proposal may include only part of the selected portfolios.
    const group = members.get(key) ?? { managerKeys: [key], color: feature.properties?.compare_color ?? '#64748B',
      name: feature.properties?.nome_supervisao || String(key) };
    members.set(key, group);
    if (!grouped.has(group)) grouped.set(group, []);
    grouped.get(group)!.push(feature);
  }
  const features: GeoJSON.Feature[] = [];
  for (const [group, parts] of grouped) {
    const managerKeys = parts.map(part => Number(part.properties?.chave_supervisao));
    const geometry = mergeTerritories(areas, managerKeys) as GeoJSON.MultiPolygon;
    const municipios = parts.flatMap(part => part.properties?.municipios ?? []);
    const name = territoryRegionName(group.name) || group.name;
    features.push({ type: 'Feature', geometry, properties: {
      managerKeys, municipios, qtd_municipios: municipios.length, nome_supervisao: name,
      compare_color: group.color, ...territoryLabel(geometry),
    } });
  }
  return { areas: { type: 'FeatureCollection' as const, features }, members };
}

export function sharedAcrossGroups(keys: number[], members: Map<number, TerritoryAreaGroup>) {
  const visible = keys.map(key => members.get(key)).filter(Boolean);
  return new Set(visible).size > 1;
}

/** Keep manual checks intact while temporarily isolating one legend entry. */
export function territoryLegendGroups(data: TerritoryData, colors: ReturnType<typeof territoryHierarchyColors>, selected: number[]) {
  const visible = new Set(selected);
  const groups = colors?.groups ?? data.items.map(item => ({
    key: item.chaveSupervisao, name: item.nome, color: item.color, managerKeys: [item.chaveSupervisao],
  }));
  return groups.map(group => ({ ...group, managerKeys: group.managerKeys.filter(key => visible.has(key)) }))
    .filter(group => group.managerKeys.length > 0);
}

// The options cover the full authorized hierarchy even when filters narrow the map.
export function territoryHierarchyColors(data: TerritoryData | undefined, level: TerritoryColorLevel) {
  if (!data || level === 'commercial') return undefined;
  const groups = level === 'area' ? data.options.gerencias : data.options.coordenacoes;
  const palette = assignTerritoryColors(groups.map(group => ({ key: Number(group.chave) })));
  const colorByManager = new Map<number, string>();
  const members = new Map<number, number[]>();
  for (const item of data.items) {
    const key = (level === 'area' ? item.chaveGerenciaArea : item.chaveCoordenacao) ?? 0;
    const group = palette.has(key) ? key : 0;
    if (!members.has(group)) members.set(group, []);
    members.get(group)!.push(item.chaveSupervisao);
    colorByManager.set(item.chaveSupervisao, palette.get(group) ?? '#64748B');
  }
  const entries = groups.map(group => ({ key: Number(group.chave), name: territoryRegionName(group.descricao) }));
  if (members.has(0)) entries.push({ key: 0, name: 'Sem vínculo informado' });
  return { colorByManager, groups: entries.map(({ key, name }) => ({
    key, name, color: palette.get(key) ?? '#64748B', managerKeys: members.get(key) ?? [],
  })) };
}
