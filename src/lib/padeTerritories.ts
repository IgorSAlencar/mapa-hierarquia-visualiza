import type { PadeEntity, PadeTeamData, PadeTeamItem } from './padeTeam';
import { formatPadePercentage, formatPadeValue, type PadeView } from './padePerformance.ts';
import type { TerritoryData, TerritoryMapState } from './territoryApi';

export type PadeTerritoryMetric = 'target' | 'delivered' | 'percentage';
export const PADE_TERRITORY_METRICS: Record<PadeTerritoryMetric, string> = {
  target: 'Meta', delivered: 'Realizado', percentage: 'Atingimento',
};
export const TERRITORY_NO_DATA_COLOR = '#94a3b8';
const VOLUME_COLORS = ['#dbeafe', '#93c5fd', '#60a5fa', '#2563eb', '#1e40af'];
export const ATTAINMENT_LEGEND = [
  { color: '#dc2626', label: 'Abaixo de 50%' },
  { color: '#f97316', label: '50 a <80%' },
  { color: '#eab308', label: '80 a <100%' },
  { color: '#22c55e', label: '100 a <120%' },
  { color: '#15803d', label: '120% ou mais' },
];

export function padeTerritoryFilters(entity: PadeEntity | null) {
  return {
    ga: entity?.entityType === 5 && entity.entityKey != null ? String(entity.entityKey) : '',
    coord: entity?.entityType === 4 && entity.entityKey != null ? String(entity.entityKey) : '',
  };
}

export function buildPadeTerritoryPerformance(territories: TerritoryData, team: PadeTeamData, view: PadeView, metric: PadeTerritoryMetric, selectedBands: number[] | null = null) {
  // Always join supervision keys, never names or coordinates. Higher levels request commercial children.
  const members: PadeTeamItem[] = team.entity.entityType === 3
    ? team.entity.entityKey != null && team.product ? [{ ...team.entity, entityKey: team.entity.entityKey, product: team.product }] : []
    : team.items.filter((item) => item.entityType === 3);
  const territoryByKey = new Map(territories.items.map((item) => [item.chaveSupervisao, item]));
  const geometryKeys = new Set(territories.areas.features.map((feature) => Number(feature.properties?.chave_supervisao)));
  const rows = members.map((member) => {
    const result = member.product[view];
    const rawValue = metric === 'percentage' && result.status !== 'ok' ? null : result[metric];
    const value = rawValue != null && Number.isFinite(rawValue) ? rawValue : null;
    const territory = territoryByKey.get(member.entityKey);
    return { ...member, territory, regionName: territory?.nome?.trim() || member.label,
      managerName: member.name || territory?.gerenteComercial || 'Gerente não informado',
      result, value, mapped: geometryKeys.has(member.entityKey) };
  });
  let min = 0; let max = 0;
  for (const row of rows) if (row.mapped && row.value !== null) { min = Math.min(min, row.value); max = Math.max(max, row.value); }
  const bandFor = (value: number | null) => {
    if (value === null) return -1;
    if (metric === 'percentage') return value < 50 ? 0 : value < 80 ? 1 : value < 100 ? 2 : value < 120 ? 3 : 4;
    const position = max === min ? 0 : (value - min) / (max - min);
    return Math.min(4, Math.max(0, Math.floor(position * 5)));
  };
  const coloredRows = rows.map((row) => {
    const band = bandFor(row.value);
    return { ...row, band, color: band === -1 ? TERRITORY_NO_DATA_COLOR : (metric === 'percentage' ? ATTAINMENT_LEGEND[band].color : VOLUME_COLORS[band]) };
  });
  const visibleRows = selectedBands === null ? coloredRows : coloredRows.filter((row) => selectedBands.includes(row.band));
  const byKey = new Map(visibleRows.map((row) => [row.entityKey, row]));
  const selectedKeys = visibleRows.map((row) => row.entityKey);
  const legendEntries: { color: string; label?: string }[] = metric === 'percentage' ? ATTAINMENT_LEGEND
    : (max === min ? VOLUME_COLORS.slice(0, 1) : VOLUME_COLORS).map((color) => ({ color }));
  const bands = legendEntries.map((entry, id) => ({ id, color: entry.color, label: entry.label ?? null,
      from: min + (max - min) * id / 5, to: min + (max - min) * (id + 1) / 5,
      count: coloredRows.filter((row) => row.band === id).length }));
  const state: TerritoryMapState = {
    presentation: 'performance', selectedKeys, filterKey: selectedBands === null ? 'all' : [...selectedBands].sort((a, b) => a - b).join(','),
    data: {
      ...territories,
      items: territories.items.filter((item) => byKey.has(item.chaveSupervisao)),
      areas: { ...territories.areas, features: territories.areas.features.flatMap((feature) => {
        const row = byKey.get(Number(feature.properties?.chave_supervisao));
        return row ? [{ ...feature, properties: { ...feature.properties, compare_color: row.color,
          performance_region: row.regionName, performance_manager: row.managerName,
          performance_value: metric === 'percentage' ? formatPadePercentage(row.value) : formatPadeValue(row.value, row.product.unit) } }] : [];
      }) },
    },
  };
  return { state, rows: visibleRows, allRows: coloredRows, bands, min, max, volumeColors: VOLUME_COLORS,
    unmapped: visibleRows.filter((row) => !row.mapped).length,
    unavailable: coloredRows.filter((row) => row.value === null).length };
}
