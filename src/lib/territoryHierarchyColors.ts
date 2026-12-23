import { assignTerritoryColors } from '../../shared/territoryColors.js';
import type { TerritoryData } from './territoryApi';

export type TerritoryColorLevel = 'commercial' | 'coordination' | 'area';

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
  const entries = groups.map(group => ({ key: Number(group.chave), name: group.descricao }));
  if (members.has(0)) entries.push({ key: 0, name: 'Sem vínculo informado' });
  return { colorByManager, groups: entries.map(({ key, name }) => ({
    key, name, color: palette.get(key) ?? '#64748B', managerKeys: members.get(key) ?? [],
  })) };
}
