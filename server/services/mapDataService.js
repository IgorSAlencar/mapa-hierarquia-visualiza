import {
  fetchAgencyCoordinates,
  fetchPartnerCoordinates,
  fetchAgencyDetail,
  fetchCommercialSeatDetail,
  fetchStoreBusinessDailyHistory,
  fetchStoreAccountsDaily,
  fetchCommercialSeatCoordinates,
  fetchProductionHeatmapPeriods,
  fetchProductionHeatmapRows,
  fetchProductionHeatmapStores,
  fetchProductionHeatmapStoresExport,
  fetchStoreCertifications,
  fetchStoreCoordinates,
  fetchStoreProductionHistory,
  hasStoreAccess,
} from '../repositories/mapDataRepository.js';
import { normalizeStoreCertificationRows } from './storeCertificationNormalizer.js';
import { normalizeStoreProductionRows } from './storeProductionNormalizer.js';
import { partnerAreas } from '../domain/territory.js';
import { loadMesh } from './territoryService.js';
import {
  getProductionHeatmapMetric,
  normalizeProductionHeatmapPeriods,
  productionHeatmapPeriodWindow,
  PRODUCTION_HEATMAP_METRICS,
} from '../domain/productionMetrics.js';

export async function getPartnerMapPoints({ hierarchy, user }) {
  const [links, offices, staff, consultants, municipalities, agencies, stores] = await fetchPartnerCoordinates({ hierarchy, user });
  const byCode = new Map(offices.map(row => [row.codMult, row]));
  const points = [];
  for (const [kind, rows] of [['multiplicador', offices], ['funcionario', staff], ['consultor', consultants]]) {
    for (const row of rows) {
      const lngLat = validCoordinate(row);
      if (!lngLat) continue;
      const office = byCode.get(row.codMult);
      const address = kind === 'multiplicador' ? row.endereco : [
        [row.endereco, row.numero, row.complemento].filter(Boolean).join(', '),
        row.bairro, [row.municipio, row.uf].filter(Boolean).join('/'),
      ].filter(Boolean).join(' - ');
      points.push({
        kind, lngLat, nome: row.nome, codMult: row.codMult,
        endereco: [address, row.cep].filter(Boolean).join(' · '),
        municipio: row.municipio, uf: row.uf,
        nomeMult: office?.nome ?? row.nomeMult,
        responsavel: office?.responsavel ?? row.multiplicador,
        codEmpresa: row.codEmpresa, empresa: row.empresa,
      });
    }
  }
  let areas = {};
  if (municipalities.length) {
    try {
      areas = partnerAreas(municipalities, await loadMesh());
    } catch (error) {
      console.warn('Malha dos parceiros indisponível. Mantendo os marcadores.', error);
    }
  }
  // Uma agência pode atender mais de um multiplicador. Deduplicar somente dentro de cada carteira.
  const agenciesByCode = Object.groupBy(agencies, row => row.codMult);
  const storesByCode = Object.groupBy(stores, row => row.codMult);
  const unique = items => [...new Map(items.map(point => [point.id, point])).values()];
  const networks = {};
  for (const code of new Set(links.map(link => link.codMult))) {
    networks[code] = {
      agencies: unique(agencyMapPoints(agenciesByCode[code] ?? [])),
      stores: unique(storeMapPoints(storesByCode[code] ?? [], { popupReady: true })),
    };
  }
  return { points, links, areas, networks };
}

function validCoordinate(row) {
  if (row == null || typeof row !== 'object') return null;
  const rawLon = row.lon ?? row.lng ?? row.longitude;
  const rawLat = row.lat ?? row.latitude;
  // Number(null) === 0 — rejeitar ausentes antes da conversão.
  if (rawLon == null || rawLat == null || rawLon === '' || rawLat === '') return null;
  const lon = Number(rawLon);
  const lat = Number(rawLat);
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  if (lon < -180 || lon > 180) return null;
  if (lat < -90 || lat > 90) return null;
  // (0,0) quase sempre é coordenada ausente/placeholder neste domínio.
  if (lon === 0 && lat === 0) return null;
  return [lon, lat];
}

function normalizeText(v) {
  const s = String(v ?? '').trim();
  return s.length > 0 ? s : null;
}

/** CD_MUNIC chega como float(53); evita "4.102321e+006" / "4102321.0". */
function normalizeMunicipalityCode(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return null;
    const digits = String(Math.round(value));
    if (!/^\d{6,7}$/.test(digits)) return null;
    return digits.padStart(7, '0');
  }
  const raw = String(value).trim();
  if (!raw) return null;
  if (/e/i.test(raw) || /^\d+\.0+$/.test(raw)) {
    const numeric = Number(raw);
    if (!Number.isFinite(numeric) || numeric <= 0) return null;
    const digits = String(Math.round(numeric));
    if (!/^\d{6,7}$/.test(digits)) return null;
    return digits.padStart(7, '0');
  }
  const digits = raw.replace(/\.0+$/, '');
  if (!/^\d{6,7}$/.test(digits)) return null;
  return digits.padStart(7, '0');
}

function normalizeCodAg(v) {
  const s = normalizeText(v);
  if (!s) return null;
  const n = Number(s.replace(',', '.'));
  if (Number.isFinite(n)) return String(Math.trunc(n));
  return s;
}

function normalizeBinaryFlag(v) {
  if (v == null || String(v).trim() === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return n === 1;
}

function normalizeNumber(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeDate(v) {
  if (v == null || String(v).trim() === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
  const date = new Date(v);
  return Number.isNaN(date.getTime()) ? String(v).trim() : date.toISOString();
}

function formatAgencyAddress(row) {
  const endereco = normalizeText(row.ENDERECO);
  const bairro = normalizeText(row.BAIRRO);
  const municipio = normalizeText(row.MUNICIPIO);
  const uf = normalizeText(row.UF);
  const cep = normalizeText(row.CEP);

  const line1 = [endereco, bairro].filter(Boolean).join(' - ');
  const cityUf = [municipio, uf].filter(Boolean).join('/');
  const line2 = [cityUf, cep ? `CEP ${cep}` : null].filter(Boolean).join(' - ');

  return [line1, line2].filter(Boolean).join(', ');
}

export async function getAgencyMapPoints({ bbox = null, limit = null, hierarchy = null, user = null } = {}) {
  const rows = await fetchAgencyCoordinates({ bbox, limit, hierarchy, user });
  return agencyMapPoints(rows);
}

function agencyMapPoints(rows) {
  return rows
    .map((row, index) => {
      const lngLat = validCoordinate(row);
      if (!lngLat) return null;
      const codAg = normalizeCodAg(row.COD_AG);
      const nome = normalizeText(row.NOME) ?? 'Agência Bradesco';
      return {
        id: `sql-agencia-${codAg ?? index}`,
        nome,
        kind: 'agencia',
        lngLat,
        codAg,
        enderecoFormatado: formatAgencyAddress(row),
      };
    })
    .filter(Boolean);
}

export async function getAgencyDetail(codAg, user) {
  const row = await fetchAgencyDetail({ codAg, user });
  if (!row) return null;

  const hierarchy = [
    {
      level: 'Gerente Comercial',
      key: Number(row.CHAVE_SUPERVISAO),
      description: normalizeText(row.DESC_SUPERVISAO),
      personName: normalizeText(row.SUPERVISOR_NOME_FUNC),
      warName: normalizeText(row.SUPERVISOR_GUERRA_FUNC),
    },
    {
      level: 'Gerente Comercial III',
      key: Number(row.CHAVE_COORDENACAO),
      description: normalizeText(row.DESC_COORDENACAO),
      personName: normalizeText(row.COORDENADOR_NOME_FUNC),
      warName: normalizeText(row.COORDENADOR_GUERRA_FUNC),
    },
    {
      level: 'Gerente de Gestão',
      key: Number(row.CHAVE_GERENCIA_AREA),
      description: normalizeText(row.DESC_GERENCIA_AREA),
      personName: normalizeText(row.GERENTE_AREA_NOME_FUNC),
      warName: normalizeText(row.GERENTE_AREA_GUERRA_FUNC),
    },
  ]
    .filter((item) => item.description || item.personName || item.warName)
    .map((item) => ({
      ...item,
      key: Number.isFinite(item.key) && item.key > 0 ? Math.trunc(item.key) : null,
    }));

  return {
    codAg: normalizeCodAg(row.COD_AG),
    agencyName: normalizeText(row.NOME_AG),
    hierarchy,
  };
}

export async function getStoreMapPoints({
  bbox = null,
  limit = null,
  codAg = null,
  hierarchy = null,
  sortByCenter = false,
  search = null,
  mapOnly = false,
  popupReady = false,
  segment = null,
  excludeClosed = false,
  user = null,
} = {}) {
  const targetCodAg = normalizeCodAg(codAg);
  const rows = await fetchStoreCoordinates({
    bbox: targetCodAg ? null : bbox,
    limit,
    codAg: targetCodAg,
    hierarchy,
    sortByCenter,
    search,
    mapOnly,
    popupReady,
    segment,
    excludeClosed,
    user,
  });

  const openRows = excludeClosed
    ? rows.filter((row) => row.DT_ENCERRAMENTO_BACEN == null)
    : rows;
  const scopedRows = targetCodAg
    ? openRows.filter((row) => normalizeCodAg(row.COD_AG) === targetCodAg)
    : openRows;

  return storeMapPoints(scopedRows, { mapOnly, popupReady });
}

function storeMapPoints(scopedRows, { mapOnly = false, popupReady = false }) {
  return scopedRows
    .map((row, index) => {
      const lngLat = validCoordinate(row);
      if (!lngLat) return null;
      const rowCodAg = normalizeCodAg(row.COD_AG);
      const chaveLoja = normalizeText(row.CHAVE_LOJA);
      const basePoint = {
        id: `sql-loja-${chaveLoja ?? `${rowCodAg ?? 'x'}-${index}`}`,
        nome: normalizeText(row.NOME_LOJA) ?? 'Loja',
        kind: 'loja',
        lngLat,
        codAg: rowCodAg,
        nomeAg: normalizeText(row.NOME_AG),
        chaveLoja,
        municipio: normalizeText(row.MUNICIPIO),
        uf: normalizeText(row.UF)?.toUpperCase() ?? null,
        dataEncerramentoBacen: normalizeDate(row.DT_ENCERRAMENTO_BACEN),
        dataBloqueio: normalizeDate(row.DT_BLOQUEIO),
        tipoPosto: normalizeText(row.TIPO_POSTO),
        segmento: normalizeText(row.DESC_SEGTO),
      };
      if (mapOnly) return basePoint;
      const popupPoint = {
        ...basePoint,
        descSupervisao: normalizeText(row.DESC_SUPERVISAO),
        gerenteComercial: normalizeText(row.NOME_GERENTE_COMERCIAL),
        orgaoPagador: normalizeBinaryFlag(row.ORGAO_PAGADOR),
        statusTablet: normalizeText(row.STATUS_TABLET),
        motivoBloqueio: normalizeText(row.MOTIVO_BLOQUEIO),
        dataUltimaTransacao: normalizeDate(row.DT_ULT_TRX),
        dataInauguracaoLoja: normalizeDate(row.DT_INAUG_LOJA),
        cieloM0: normalizeBinaryFlag(row.CIELO_M0),
        cieloFaturamentoM0: normalizeNumber(row.VLR_FAT_CIELO_M0),
        propostaValor: normalizeBinaryFlag(row.PROPOSTA_VALOR),
        checklist: normalizeText(row.STATUS_CHECKLIST)?.toUpperCase() ?? null,
      };
      if (popupReady) return popupPoint;
      return {
        ...popupPoint,
        cieloHistorico: normalizeBinaryFlag(row.CIELO_HISTORICO),
        cieloHistoricoMeses: normalizeNumber(row.CIELO_HISTORICO_MESES),
        creditoM0: normalizeBinaryFlag(row.CREDITO_M0),
        creditoHistorico: normalizeBinaryFlag(row.CREDITO_HISTORICO),
        creditoHistoricoMeses: normalizeNumber(row.CREDITO_HISTORICO_MESES),
        negocioM0: normalizeBinaryFlag(row.NEGOCIO_M0),
        negocioHistorico: normalizeBinaryFlag(row.NEGOCIO_HISTORICO),
        negocioHistoricoMeses: normalizeNumber(row.NEGOCIO_HISTORICO_MESES),
        ativoPadeM0: normalizeBinaryFlag(row.ATIVO_PADE_M0),
      };
    })
    .filter(Boolean);
}

export async function getStoreAccountsDaily(chaveLoja, period, user) {
  if (!await hasStoreAccess(chaveLoja, user)) return null;
  return fetchStoreAccountsDaily(chaveLoja, period);
}

export async function getStoreProductionHistory(chaveLoja, user) {
  const allowed = await hasStoreAccess(chaveLoja, user);
  if (!allowed) return null;
  const [rows, dailyRows, certificationRows] = await Promise.all([
    fetchStoreProductionHistory(chaveLoja),
    fetchStoreBusinessDailyHistory(chaveLoja),
    fetchStoreCertifications(chaveLoja),
  ]);

  const history = normalizeStoreProductionRows(rows);
  const certification = normalizeStoreCertificationRows(certificationRows);

  const businessDaily = dailyRows
    .map((row) => ({
      periodo: Number(row.periodo),
      diaUtil: Number(row.diaUtil),
      qtdNeg: Number(row.qtdNeg),
    }))
    .filter(
      (row) =>
        Number.isFinite(row.periodo) &&
        Number.isInteger(row.diaUtil) &&
        row.diaUtil > 0 &&
        Number.isFinite(row.qtdNeg)
    );

  return { history, businessDaily, certification };
}

export class ProductionHeatmapError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'ProductionHeatmapError';
    this.status = status;
  }
}

export async function getProductionHeatmapOptions(now = new Date()) {
  const periods = normalizeProductionHeatmapPeriods(await fetchProductionHeatmapPeriods(), now);
  const requestedCurrent = now.getFullYear() * 100 + now.getMonth() + 1;
  return {
    metrics: PRODUCTION_HEATMAP_METRICS.map((metric) => ({ ...metric })),
    periods,
    currentPeriod: periods.includes(requestedCurrent) ? requestedCurrent : periods.at(-1) ?? null,
  };
}

export async function getProductionHeatmap({ metricId, period, user, now = new Date() }) {
  const metric = getProductionHeatmapMetric(metricId);
  if (!metric) throw new ProductionHeatmapError('Indicador inválido para o mapa de produção.');

  const numericPeriod = Number(period);
  const periods = normalizeProductionHeatmapPeriods(await fetchProductionHeatmapPeriods(), now);
  if (!periods.includes(numericPeriod)) {
    throw new ProductionHeatmapError('Período inválido ou indisponível para o mapa de produção.');
  }

  const result = await fetchProductionHeatmapRows({
    metricId: metric.id,
    period: numericPeriod,
    user,
  });

  const rows = result.rows
    .map((row) => {
      const municipalityCode = normalizeMunicipalityCode(row.municipalityCode);
      if (!municipalityCode) return null;
      const producingStores = Math.max(0, Number(row.producingStores) || 0);
      const storeCount = Math.max(producingStores, Number(row.storeCount) || 0);
      return {
        municipalityCode,
        municipalityName: normalizeText(row.municipalityName) ?? '',
        uf: String(row.uf ?? '').trim().toUpperCase(),
        value: Number(row.value) || 0,
        producingStores,
        storeCount,
      };
    })
    .filter(Boolean);
  const rawSummary = result.summary ?? {};
  const universeByUf = (result.universeByUf ?? [])
    .map((row) => ({
      uf: String(row.uf ?? '').trim().toUpperCase(),
      storeCount: Math.max(0, Number(row.storeCount) || 0),
      municipalityCount: Math.max(0, Number(row.municipalityCount) || 0),
    }))
    .filter((row) => row.uf);

  return {
    metric: { ...metric },
    period: numericPeriod,
    rows,
    universeByUf,
    summary: {
      value: Number(rawSummary.value) || 0,
      producingStores: Math.max(0, Number(rawSummary.producingStores) || 0),
      municipalitiesWithData: Math.max(0, Number(rawSummary.municipalitiesWithData) || 0),
      storeCount: Math.max(
        0,
        Number(rawSummary.storeCount) || 0,
        rows.reduce((sum, row) => sum + (Number(row.storeCount) || 0), 0)
      ),
      municipalityCount: Math.max(
        0,
        Number(rawSummary.municipalityCount) || 0
      ),
      excludedStoresWithoutMunicipality: Math.max(
        0,
        Number(rawSummary.excludedStoresWithoutMunicipality) || 0
      ),
    },
  };
}

export async function getProductionHeatmapStores({
  metricId,
  period,
  municipalityCode = null,
  uf = null,
  scope = null,
  user,
  now = new Date(),
}) {
  const metric = getProductionHeatmapMetric(metricId);
  if (!metric) throw new ProductionHeatmapError('Indicador inválido para o mapa de produção.');

  const numericPeriod = Number(period);
  const periods = normalizeProductionHeatmapPeriods(await fetchProductionHeatmapPeriods(), now);
  if (!periods.includes(numericPeriod)) {
    throw new ProductionHeatmapError('Período inválido ou indisponível para o mapa de produção.');
  }

  const code = normalizeMunicipalityCode(municipalityCode);
  const ufCode = String(uf ?? '').trim().toUpperCase();
  const brazilScope = scope === 'brazil' && !municipalityCode && !ufCode;
  if (!code && !/^[A-Z]{2}$/.test(ufCode) && !brazilScope) {
    throw new ProductionHeatmapError('Informe um município ou UF válidos.');
  }

  const rows = await fetchProductionHeatmapStores({
    metricId: metric.id,
    period: numericPeriod,
    municipalityCode: code || null,
    uf: code ? null : ufCode,
    scope: brazilScope ? 'brazil' : null,
    user,
  });

  const stores = rows
    .map((row) => {
      const lngLat = validCoordinate(row);
      const qtdContas = Number(row.qtdContas) || 0;
      const value = Number(row.value) || 0;
      const hasProduction = value !== 0;
      const hasProductionLast4Months = Boolean(row.hasProductionLast4Months) || hasProduction;
      return {
        chaveLoja: String(row.chaveLoja ?? '').trim(),
        nome: normalizeText(row.nome) ?? 'Loja',
        codAg: normalizeText(row.codAg),
        nomeAg: normalizeText(row.nomeAg),
        municipalityCode: normalizeMunicipalityCode(row.municipalityCode) ?? '',
        municipalityName: normalizeText(row.municipalityName) ?? '',
        uf: String(row.uf ?? '').trim().toUpperCase(),
        value,
        qtdContas,
        hasContas: qtdContas > 0,
        /** Produziu o indicador selecionado em M0. */
        hasProduction,
        /** Produziu o indicador em pelo menos um mês de M0 a M-3. */
        hasProductionLast4Months,
        lng: lngLat ? lngLat[0] : null,
        lat: lngLat ? lngLat[1] : null,
        dataEncerramentoBacen: normalizeDate(row.dataEncerramentoBacen),
        dataBloqueio: normalizeDate(row.dataBloqueio),
        tipoPosto: normalizeText(row.tipoPosto),
        segmento: normalizeText(row.segmento),
      };
    })
    .filter((row) => row.chaveLoja)
    .sort((a, b) => b.value - a.value || a.nome.localeCompare(b.nome, 'pt-BR'));

  const totalValue = stores.reduce((sum, row) => sum + row.value, 0);
  const producingStores = stores.filter((row) => row.hasProduction).length;

  return {
    metric: { ...metric },
    period: numericPeriod,
    municipalityCode: code || null,
    municipalityName: code ? stores[0]?.municipalityName ?? '' : '',
    uf: code ? stores[0]?.uf ?? '' : ufCode,
    scope: code ? 'municipality' : brazilScope ? 'brazil' : 'uf',
    summary: {
      value: totalValue,
      producingStores,
      storeCount: stores.length,
      storesWithContas: stores.filter((row) => row.hasContas).length,
      storesWithoutContas: stores.filter((row) => !row.hasContas).length,
      storesWithProduction: producingStores,
      storesWithoutProduction: stores.length - producingStores,
    },
    stores,
  };
}

function nullableNumber(value) {
  if (value == null || value === '') return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

/** Dados completos e não paginados usados exclusivamente pela exportação Excel. */
export async function getProductionHeatmapStoresExport({
  metricId,
  period,
  municipalityCode = null,
  uf = null,
  user,
  now = new Date(),
}) {
  const metric = getProductionHeatmapMetric(metricId);
  if (!metric) throw new ProductionHeatmapError('Indicador inválido para a exportação.');

  const numericPeriod = Number(period);
  const availablePeriods = normalizeProductionHeatmapPeriods(
    await fetchProductionHeatmapPeriods(),
    now
  );
  if (!availablePeriods.includes(numericPeriod)) {
    throw new ProductionHeatmapError('Período inválido ou indisponível para a exportação.');
  }

  const code = normalizeMunicipalityCode(municipalityCode);
  const ufCode = String(uf ?? '').trim().toUpperCase();
  if (!code && !/^[A-Z]{2}$/.test(ufCode)) {
    throw new ProductionHeatmapError('Informe um município ou UF válidos.');
  }

  const periods = productionHeatmapPeriodWindow(numericPeriod, 4);
  const rows = await fetchProductionHeatmapStoresExport({
    metricId: metric.id,
    period: numericPeriod,
    municipalityCode: code || null,
    uf: code ? null : ufCode,
    user,
  });

  const stores = rows
    .map((row) => {
      const values = [row.valueM0, row.valueM1, row.valueM2, row.valueM3]
        .map((value) => Number(value) || 0);
      const status = values[0] !== 0
        ? 'produziu'
        : values.slice(1).some((value) => value !== 0)
          ? 'producao_anterior'
          : 'sem_producao_4_meses';
      return {
        chaveLoja: String(row.chaveLoja ?? '').trim(),
        nome: normalizeText(row.nome) ?? 'Loja',
        codAg: normalizeText(row.codAg),
        nomeAg: normalizeText(row.nomeAg),
        municipalityCode: normalizeMunicipalityCode(row.municipalityCode) ?? '',
        municipalityName: normalizeText(row.municipalityName) ?? '',
        uf: String(row.uf ?? '').trim().toUpperCase(),
        longitude: nullableNumber(row.longitude),
        latitude: nullableNumber(row.latitude),
        tipoPosto: normalizeText(row.tipoPosto),
        segmento: normalizeText(row.segmento),
        orgaoPagador: Boolean(row.orgaoPagador),
        statusTablet: normalizeText(row.statusTablet),
        dataBloqueio: normalizeText(row.dataBloqueio),
        motivoBloqueio: normalizeText(row.motivoBloqueio),
        dataUltimaTransacao: row.dataUltimaTransacao ?? null,
        chaveGerenciaArea: nullableNumber(row.chaveGerenciaArea),
        descGerenciaArea: normalizeText(row.descGerenciaArea),
        gerenteArea: normalizeText(row.gerenteArea),
        gerenteAreaGuerra: normalizeText(row.gerenteAreaGuerra),
        chaveCoordenacao: nullableNumber(row.chaveCoordenacao),
        descCoordenacao: normalizeText(row.descCoordenacao),
        coordenador: normalizeText(row.coordenador),
        coordenadorGuerra: normalizeText(row.coordenadorGuerra),
        chaveSupervisao: nullableNumber(row.chaveSupervisao),
        descSupervisao: normalizeText(row.descSupervisao),
        supervisor: normalizeText(row.supervisor),
        supervisorGuerra: normalizeText(row.supervisorGuerra),
        valueM0: values[0],
        valueM1: values[1],
        valueM2: values[2],
        valueM3: values[3],
        status,
      };
    })
    .filter((row) => row.chaveLoja)
    .sort((left, right) =>
      right.valueM0 - left.valueM0 || left.nome.localeCompare(right.nome, 'pt-BR')
    )
    .map((row, index) => ({ ...row, rank: index + 1 }));

  return {
    metric: { ...metric },
    period: numericPeriod,
    periods,
    municipalityCode: code || null,
    municipalityName: code ? stores[0]?.municipalityName ?? '' : '',
    uf: code ? stores[0]?.uf ?? '' : ufCode,
    scope: code ? 'municipality' : 'uf',
    generatedAt: now.toISOString(),
    stores,
  };
}

export async function getCommercialSeatMapPoints({ hierarchy = null, user = null } = {}) {
  const rows = await fetchCommercialSeatCoordinates({ hierarchy, user });

  return rows
    .map((row, index) => {
      const lngLat = validCoordinate(row);
      if (!lngLat) return null;
      const codAg = normalizeCodAg(row.COD_AG);
      const nome = normalizeText(row.entidadeNome) ?? 'Estrutura comercial';
      const commercialLevel = normalizeText(row.commercialLevel) ?? 'supervisor';
      const entidadeChave = Number(row.entidadeChave);
      const chaveGerenciaArea = Number(row.CHAVE_GERENCIA_AREA);
      const chaveCoordenacao = Number(row.CHAVE_COORDENACAO);
      const safeKey = Number.isFinite(entidadeChave) ? String(Math.trunc(entidadeChave)) : String(index);
      return {
        id: `sql-sede-${commercialLevel}-${safeKey}`,
        nome,
        kind: 'supervisor',
        commercialLevel,
        lngLat,
        codAg,
        uf: normalizeText(row.seatUf)?.toUpperCase() ?? null,
        personName: normalizeText(row.pessoaNome),
        warName: normalizeText(row.nomeGuerra),
        email: normalizeText(row.email),
        chaveGerenciaArea: Number.isFinite(chaveGerenciaArea) ? Math.trunc(chaveGerenciaArea) : null,
        chaveCoordenacao: Number.isFinite(chaveCoordenacao) ? Math.trunc(chaveCoordenacao) : null,
        chaveEntidade: Number.isFinite(entidadeChave) ? Math.trunc(entidadeChave) : null,
      };
    })
    .filter(Boolean);
}

export async function getCommercialSeatDetail(commercialLevel, chaveEntidade, user) {
  const row = await fetchCommercialSeatDetail({ commercialLevel, chaveEntidade, user });
  if (!row) return null;

  const numberOrNull = (value) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
  };

  return {
    commercialLevel: normalizeText(row.commercialLevel),
    chaveEntidade: numberOrNull(row.chaveEntidade),
    entidadeNome: normalizeText(row.entidadeNome),
    seatUf: normalizeText(row.seatUf)?.toUpperCase() ?? null,
    personName: normalizeText(row.pessoaNome),
    warName: normalizeText(row.nomeGuerra),
    email: normalizeText(row.email),
    superiorLevel: normalizeText(row.superiorNivel),
    superiorKey: numberOrNull(row.superiorChave),
    superiorDescription: normalizeText(row.superiorDescricao),
    superiorPersonName: normalizeText(row.superiorPessoaNome),
    superiorWarName: normalizeText(row.superiorNomeGuerra),
    upperSuperiorLevel: normalizeText(row.superiorAcimaNivel),
    upperSuperiorKey: numberOrNull(row.superiorAcimaChave),
    upperSuperiorDescription: normalizeText(row.superiorAcimaDescricao),
    upperSuperiorPersonName: normalizeText(row.superiorAcimaPessoaNome),
    upperSuperiorWarName: normalizeText(row.superiorAcimaNomeGuerra),
    agencyCount: Math.max(0, numberOrNull(row.qtdAgencias) ?? 0),
    storeCount: Math.max(0, numberOrNull(row.qtdLojas) ?? 0),
    ...(commercialLevel === 'supervisor' && {
      activeStoreCount: row.qtdLojasAtivas == null ? null : numberOrNull(row.qtdLojasAtivas),
      activeStorePeriod: row.activeStorePeriod,
    }),
  };
}
