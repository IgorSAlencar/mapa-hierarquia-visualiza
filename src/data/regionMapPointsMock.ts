/**
 * Pontos modelo para camadas regionais (agências / supervisores / lojas) no mapa.
 * Independentes dos filtros da escada comercial.
 */

import { isStoreClosed, storeMapDate } from '../lib/storeMapVisibility.ts';

export type RegionMapPointKind = 'agencia' | 'supervisor' | 'loja';
export type CommercialTeamLevel = 'supervisor' | 'coordenador' | 'gerente_area';
export type ChecklistStatus = 'NÃO APTO' | 'OK' | 'VENCIDO';

export const COMMERCIAL_TEAM_LEVEL_LABEL: Record<CommercialTeamLevel, string> = {
  supervisor: 'Gerente Comercial',
  coordenador: 'Gerente Comercial III',
  gerente_area: 'Gerente de Gestão',
};

/** Rótulos no plural para textos de UI (legenda, comparativo de áreas). */
export const COMMERCIAL_TEAM_LEVEL_LABEL_PLURAL: Record<CommercialTeamLevel, string> = {
  supervisor: 'Gerentes Comerciais',
  coordenador: 'Gerentes Comerciais III',
  gerente_area: 'Gerentes de Gestão',
};

export interface RegionMapPoint {
  id: string;
  nome: string;
  /** [lng, lat] */
  lngLat: [number, number];
  /** Apenas legível / debug */
  uf?: string;
  kind: RegionMapPointKind;
  commercialLevel?: CommercialTeamLevel;
  codAg?: string;
  nomeAg?: string | null;
  descSupervisao?: string | null;
  gerenteComercial?: string | null;
  orgaoPagador?: boolean | null;
  personName?: string | null;
  warName?: string | null;
  email?: string | null;
  enderecoFormatado?: string;
  chaveGerenciaArea?: number | null;
  chaveCoordenacao?: number | null;
  chaveEntidade?: number | null;
  seatColor?: string | null;
  routeRole?: 'origin' | 'destination' | 'corridor' | null;
  chaveLoja?: string | null;
  dataEncerramentoBacen?: string | null;
  statusTablet?: string | null;
  dataBloqueio?: string | null;
  motivoBloqueio?: string | null;
  tipoPosto?: string | null;
  segmento?: string | null;
  dataUltimaTransacao?: string | null;
  dataInauguracaoLoja?: string | null;
  cieloM0?: boolean | null;
  cieloFaturamentoM0?: number | null;
  propostaValor?: boolean | null;
  checklist?: ChecklistStatus | null;
}

type GeoJSONPosition = [number, number];

function pointInRing(point: GeoJSONPosition, ring: GeoJSONPosition[]): boolean {
  let inside = false;
  const [x, y] = point;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersects =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / ((yj - yi) || Number.EPSILON) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInPolygonRings(point: GeoJSONPosition, rings: GeoJSONPosition[][]): boolean {
  if (rings.length === 0) return false;
  if (!pointInRing(point, rings[0])) return false;
  for (let i = 1; i < rings.length; i += 1) {
    if (pointInRing(point, rings[i])) return false;
  }
  return true;
}

function pointInGeometry(point: GeoJSONPosition, geometry: GeoJSON.Geometry): boolean {
  if (geometry.type === 'Polygon') {
    return pointInPolygonRings(point, geometry.coordinates as GeoJSONPosition[][]);
  }
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates.some((poly) =>
      pointInPolygonRings(point, poly as GeoJSONPosition[][])
    );
  }
  return false;
}

/** Filtra pontos: município tem prioridade sobre estado; sem seleção retorna todos. */
export function filterRegionMapPoints<T extends { lngLat: [number, number] }>(
  points: T[],
  municipalityFeature: GeoJSON.Feature | null,
  stateFeature: GeoJSON.Feature | null
): T[] {
  const muniGeom = municipalityFeature?.geometry;
  if (muniGeom) {
    return points.filter((p) => pointInGeometry(p.lngLat, muniGeom as GeoJSON.Geometry));
  }
  const stateGeom = stateFeature?.geometry;
  if (stateGeom) {
    return points.filter((p) => pointInGeometry(p.lngLat, stateGeom as GeoJSON.Geometry));
  }
  return points;
}

function codAgKeyFromValue(value: string | null | undefined): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const n = Number(raw.replace(',', '.'));
  if (Number.isFinite(n)) return String(Math.trunc(n));
  return raw;
}

export function regionPointsToFeatureCollection(
  points: RegionMapPoint[]
): GeoJSON.FeatureCollection {
  const today = storeMapDate();
  return {
    type: 'FeatureCollection',
    features: points.map((p) => ({
      type: 'Feature' as const,
      properties: {
        id: p.id,
        nome: p.nome,
        kind: p.kind,
        cod_ag: p.codAg != null && String(p.codAg).trim() !== '' ? String(p.codAg).trim() : '',
        nome_ag: p.nomeAg ?? '',
        desc_supervisao: p.descSupervisao ?? '',
        gerente_comercial: p.gerenteComercial ?? '',
        orgao_pagador: p.orgaoPagador == null ? '' : p.orgaoPagador ? '1' : '0',
        pessoa_nome: p.personName ?? '',
        nome_guerra: p.warName ?? '',
        email_func: p.email ?? '',
        cod_ag_key: codAgKeyFromValue(p.codAg),
        endereco_formatado: p.enderecoFormatado ?? '',
        subtitulo:
          p.kind === 'agencia'
            ? 'Agência'
            : p.kind === 'supervisor'
              ? p.commercialLevel
                ? COMMERCIAL_TEAM_LEVEL_LABEL[p.commercialLevel]
                : COMMERCIAL_TEAM_LEVEL_LABEL.supervisor
              : 'Loja',
        commercial_level: p.commercialLevel ?? '',
        seat_uf: p.kind === 'supervisor' ? p.uf ?? '' : '',
        chave_gerencia_area:
          Number.isFinite(Number(p.chaveGerenciaArea)) ? Math.trunc(Number(p.chaveGerenciaArea)) : null,
        chave_entidade: Number.isFinite(Number(p.chaveEntidade)) ? Math.trunc(Number(p.chaveEntidade)) : null,
        seat_color: p.seatColor ?? '',
        route_role: p.routeRole ?? '',
        chave_loja: p.chaveLoja ?? '',
        dt_encerramento_bacen: p.dataEncerramentoBacen ?? '',
        store_closed: isStoreClosed(p.dataEncerramentoBacen, today) ? '1' : '0',
        store_blocked: p.dataBloqueio ? '1' : '0',
        status_tablet: p.statusTablet ?? '',
        dt_bloqueio: p.dataBloqueio ?? '',
        motivo_bloqueio: p.motivoBloqueio ?? '',
        tipo_posto: p.tipoPosto ?? '',
        desc_segto: p.segmento ?? '',
        dt_ult_trx: p.dataUltimaTransacao ?? '',
        dt_inaug_loja: p.dataInauguracaoLoja ?? '',
        cielo_m0: p.cieloM0 == null ? '' : p.cieloM0 ? '1' : '0',
        vlr_fat_cielo_m0: p.cieloFaturamentoM0 ?? '',
        proposta_valor: p.propostaValor == null ? '' : p.propostaValor ? '1' : '0',
        checklist: p.checklist ?? '',
      },
      geometry: {
        type: 'Point' as const,
        coordinates: p.lngLat,
      },
    })),
  };
}

/** Agências modelo — SP, RJ, BA, MG */
export const MOCK_REGION_AGENCIAS: RegionMapPoint[] = [
  { id: 'ra-sp-1', nome: 'Agência Paulista', kind: 'agencia', uf: 'SP', lngLat: [-46.6333, -23.5505] },
  { id: 'ra-sp-2', nome: 'Agência Pinheiros', kind: 'agencia', uf: 'SP', lngLat: [-46.6919, -23.5615] },
  { id: 'ra-sp-3', nome: 'Agência Campinas Centro', kind: 'agencia', uf: 'SP', lngLat: [-47.0618, -22.9056] },
  { id: 'ra-rj-1', nome: 'Agência Copacabana', kind: 'agencia', uf: 'RJ', lngLat: [-43.1822, -22.9711] },
  { id: 'ra-rj-2', nome: 'Agência Niterói', kind: 'agencia', uf: 'RJ', lngLat: [-43.1033, -22.8833] },
  { id: 'ra-ba-1', nome: 'Agência Pelourinho', kind: 'agencia', uf: 'BA', lngLat: [-38.508, -12.9718] },
  { id: 'ra-ba-2', nome: 'Agência Lauro de Freitas', kind: 'agencia', uf: 'BA', lngLat: [-38.321, -12.8978] },
  { id: 'ra-mg-1', nome: 'Agência Savassi', kind: 'agencia', uf: 'MG', lngLat: [-43.937, -19.934] },
  { id: 'ra-mg-2', nome: 'Agência Uberlândia', kind: 'agencia', uf: 'MG', lngLat: [-48.2772, -18.9186] },
];

export const MOCK_REGION_SUPERVISORES: RegionMapPoint[] = [
  {
    id: 'rct-sp-gc-1',
    nome: 'Equipe Comercial — Centro SP',
    kind: 'supervisor',
    commercialLevel: 'supervisor',
    uf: 'SP',
    lngLat: [-46.641, -23.548],
  },
  {
    id: 'rct-sp-gc3-1',
    nome: 'Equipe Comercial — Zona Sul SP',
    kind: 'supervisor',
    commercialLevel: 'coordenador',
    uf: 'SP',
    lngLat: [-46.672, -23.62],
  },
  {
    id: 'rct-sp-gg-1',
    nome: 'Equipe Comercial — Campinas',
    kind: 'supervisor',
    commercialLevel: 'gerente_area',
    uf: 'SP',
    lngLat: [-47.058, -22.89],
  },
  {
    id: 'rct-rj-gc-1',
    nome: 'Equipe Comercial — Zona Norte RJ',
    kind: 'supervisor',
    commercialLevel: 'supervisor',
    uf: 'RJ',
    lngLat: [-43.25, -22.87],
  },
  {
    id: 'rct-rj-gc3-1',
    nome: 'Equipe Comercial — Baixada',
    kind: 'supervisor',
    commercialLevel: 'coordenador',
    uf: 'RJ',
    lngLat: [-43.1, -22.82],
  },
  {
    id: 'rct-ba-gg-1',
    nome: 'Equipe Comercial — Salvador',
    kind: 'supervisor',
    commercialLevel: 'gerente_area',
    uf: 'BA',
    lngLat: [-38.49, -12.99],
  },
  {
    id: 'rct-ba-gc-1',
    nome: 'Equipe Comercial — Camaçari',
    kind: 'supervisor',
    commercialLevel: 'supervisor',
    uf: 'BA',
    lngLat: [-38.324, -12.698],
  },
  {
    id: 'rct-mg-gc3-1',
    nome: 'Equipe Comercial — BH Centro',
    kind: 'supervisor',
    commercialLevel: 'coordenador',
    uf: 'MG',
    lngLat: [-43.938, -19.92],
  },
];

export const MOCK_REGION_LOJAS: RegionMapPoint[] = [
  { id: 'rl-sp-1', nome: 'Loja Higienópolis', kind: 'loja', uf: 'SP', lngLat: [-46.655, -23.541] },
  { id: 'rl-sp-2', nome: 'Loja Moema', kind: 'loja', uf: 'SP', lngLat: [-46.662, -23.603] },
  { id: 'rl-sp-3', nome: 'Loja Campinas Shopping', kind: 'loja', uf: 'SP', lngLat: [-47.048, -22.905] },
  { id: 'rl-rj-1', nome: 'Loja Barra', kind: 'loja', uf: 'RJ', lngLat: [-43.365, -23.006] },
  { id: 'rl-rj-2', nome: 'Loja Tijuca', kind: 'loja', uf: 'RJ', lngLat: [-43.233, -22.924] },
  { id: 'rl-ba-1', nome: 'Loja Paralela', kind: 'loja', uf: 'BA', lngLat: [-38.456, -12.983] },
  { id: 'rl-ba-2', nome: 'Loja Feira de Santana', kind: 'loja', uf: 'BA', lngLat: [-38.966, -12.266] },
  { id: 'rl-mg-1', nome: 'Loja Pampulha', kind: 'loja', uf: 'MG', lngLat: [-43.993, -19.856] },
  { id: 'rl-mg-2', nome: 'Loja Juiz de Fora', kind: 'loja', uf: 'MG', lngLat: [-43.35, -21.76] },
];
