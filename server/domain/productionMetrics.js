const quantity = 'quantity';
const currency = 'currency';

export function storeCreditQuantitySql(indicatorAlias) {
  return `
    ISNULL(${indicatorAlias}.QTD_CONSIG_AVERBADO, 0)
      + ISNULL(${indicatorAlias}.QTD_CONSIG_AVERBADO_PLATAF, 0)
      + ISNULL(${indicatorAlias}.QTD_CRED_CONSIG_PUB_AVERB, 0)
      + ISNULL(${indicatorAlias}.QTD_CRED_CONSIG_PRIV_AVERB, 0)
      + ISNULL(${indicatorAlias}.QTD_LIME_DTLHES, 0)
      + ISNULL(${indicatorAlias}.QTD_LIME_DTLHES_PLATAFORMA, 0)
      + ISNULL(${indicatorAlias}.QTD_CREDITO_PARCEL_DTLHES, 0)
  `;
}

export function storeBusinessQuantitySql(indicatorAlias, consortiumAlias) {
  return `
    CASE
      WHEN TRY_CONVERT(int, ${indicatorAlias}.PERIODO) <= 202606 THEN
        ISNULL(${indicatorAlias}.QTD_CONTAS_TABLET_POS, 0)
          + ISNULL(${indicatorAlias}.QTD_CONTA_SALARIO, 0)
          + ISNULL(${indicatorAlias}.QTD_CONSIG_AVERBADO, 0)
          + ISNULL(${indicatorAlias}.QTD_CONSIG_AVERBADO_PLATAF, 0)
          + ISNULL(${indicatorAlias}.QTD_LIME_DTLHES, 0)
          + ISNULL(${indicatorAlias}.QTD_LIME_DTLHES_PLATAFORMA, 0)
          + ISNULL(${indicatorAlias}.QTD_CREDITO_PARCEL_DTLHES, 0)
          + ISNULL(${indicatorAlias}.QTD_CARTAO_CONTRATADO, 0)
          + ISNULL(${indicatorAlias}.QTD_CARTAO_CONTRATADO_PLATAFORMA, 0)
          + ISNULL(${indicatorAlias}.QTD_CARTAO_AVULSO_PLATAFORMA, 0)
          + ISNULL(${indicatorAlias}.QTD_FGTS, 0)
          + ISNULL(${indicatorAlias}.QTD_MICRO_VIVAVIDA, 0)
          + ISNULL(${indicatorAlias}.QTD_MICROSSEGUROS, 0)
          + ISNULL(${indicatorAlias}.QTD_SEG_RESIDENCIAL, 0)
          + ISNULL(${indicatorAlias}.QTD_PLANO_ODONTO, 0)
          + ISNULL(${indicatorAlias}.QTD_DEPENDENTES_ODONTO, 0)
          + ISNULL(${indicatorAlias}.QTD_SUPER_PROTEGIDO, 0)
          + ISNULL(${indicatorAlias}.QTD_SUPERPROTEGIDO_PLATAFORMA, 0)
          + ISNULL(${indicatorAlias}.QTD_SEG_CARTAO_DEB_CTA, 0)
          + ISNULL(${indicatorAlias}.QTD_SEG_CARTAO_DEB_DESBL, 0)
          + (ISNULL(${indicatorAlias}.VLR_EXP_SORTE, 0) / 50.0)
      ELSE
        ISNULL(${indicatorAlias}.QTD_CONTAS_TABLET_POS, 0)
          + ISNULL(${indicatorAlias}.QTD_CONTA_SALARIO, 0)
          + ISNULL(${indicatorAlias}.QTD_CONSIG_AVERBADO, 0)
          + ISNULL(${indicatorAlias}.QTD_CONSIG_AVERBADO_PLATAF, 0)
          + ISNULL(${indicatorAlias}.QTD_LIME_DTLHES, 0)
          + ISNULL(${indicatorAlias}.QTD_LIME_DTLHES_PLATAFORMA, 0)
          + ISNULL(${indicatorAlias}.QTD_CREDITO_PARCEL_DTLHES, 0)
          + ISNULL(${indicatorAlias}.QTD_CARTAO_CONTRATADO, 0)
          + ISNULL(${indicatorAlias}.QTD_CARTAO_CONTRATADO_PLATAFORMA, 0)
          + ISNULL(${indicatorAlias}.QTD_CARTAO_AVULSO_PLATAFORMA, 0)
          + ISNULL(${indicatorAlias}.QTD_FGTS, 0)
          + FLOOR(ISNULL(${indicatorAlias}.QTD_MICRO_VIVAVIDA, 0) / 3.0)
          + FLOOR(ISNULL(${indicatorAlias}.QTD_MICROSSEGUROS, 0) / 3.0)
          + ISNULL(${indicatorAlias}.QTD_SEG_RESIDENCIAL, 0)
          + ISNULL(${indicatorAlias}.QTD_PLANO_ODONTO, 0)
          + ISNULL(${indicatorAlias}.QTD_DEPENDENTES_ODONTO, 0)
          + ISNULL(${indicatorAlias}.QTD_SUPER_PROTEGIDO, 0)
          + ISNULL(${indicatorAlias}.QTD_SUPERPROTEGIDO_PLATAFORMA, 0)
          + ISNULL(${indicatorAlias}.QTD_SEG_CARTAO_DEB_CTA, 0)
          + ISNULL(${indicatorAlias}.QTD_SEG_CARTAO_DEB_DESBL, 0)
          + CASE WHEN ISNULL(${consortiumAlias}.REALIZADO, 0) > 0 THEN 1 ELSE 0 END
          + FLOOR(ISNULL(${indicatorAlias}.VLR_EXP_SORTE, 0) / 50.0)
    END
  `;
}

const sqlBuilders = {
  qtdTrxContabil: (a) => `ISNULL(${a}.QTD_TRX_CONTABIL_DTLHES, 0)`,
  qtdTrxNegocio: (a, e) => storeBusinessQuantitySql(a, e),
  qtdContas: (a) => `ISNULL(${a}.QTD_CONTAS_TABLET_POS, 0) + ISNULL(${a}.QTD_CONTA_SALARIO, 0)`,
  qtdCartao: (a) => `ISNULL(${a}.QTD_CARTAO_CONTRATADO, 0) + ISNULL(${a}.QTD_CARTAO_CONTRATADO_PLATAFORMA, 0) + ISNULL(${a}.QTD_CARTAO_AVULSO_PLATAFORMA, 0)`,
  qtdCred: (a) => storeCreditQuantitySql(a),
  vlrCred: (a) => `ISNULL(${a}.VLR_CONSIG_CONTRATO_AVERBADO, 0) + ISNULL(${a}.VLR_CONSIG_CONTRATO_AVERBADO_PLATAF, 0) + ISNULL(${a}.VLR_EMPRESTIMO_CRED_CONSIG_PUB_AVERB, 0) + ISNULL(${a}.VLR_EMPRESTIMO_CRED_CONSIG_PRIV_AVERB, 0) + ISNULL(${a}.VLR_LIME_DTLHES_EMPRESTIMO, 0) + ISNULL(${a}.VLR_LIME_DTLHES_EMPRESTIMO_PLATAFORMA, 0) + ISNULL(${a}.VLR_CREDITO_PARCEL_DTLHES_EMPRESTIMO, 0)`,
  qtdConsig: (a) => `ISNULL(${a}.QTD_CONSIG_AVERBADO, 0) + ISNULL(${a}.QTD_CONSIG_AVERBADO_PLATAF, 0) + ISNULL(${a}.QTD_CRED_CONSIG_PUB_AVERB, 0) + ISNULL(${a}.QTD_CRED_CONSIG_PRIV_AVERB, 0)`,
  vlrConsig: (a) => `ISNULL(${a}.VLR_CONSIG_CONTRATO_AVERBADO, 0) + ISNULL(${a}.VLR_CONSIG_CONTRATO_AVERBADO_PLATAF, 0) + ISNULL(${a}.VLR_EMPRESTIMO_CRED_CONSIG_PUB_AVERB, 0) + ISNULL(${a}.VLR_EMPRESTIMO_CRED_CONSIG_PRIV_AVERB, 0)`,
  qtdLime: (a) => `ISNULL(${a}.QTD_LIME_DTLHES, 0) + ISNULL(${a}.QTD_LIME_DTLHES_PLATAFORMA, 0)`,
  vlrLime: (a) => `ISNULL(${a}.VLR_LIME_DTLHES_EMPRESTIMO, 0) + ISNULL(${a}.VLR_LIME_DTLHES_EMPRESTIMO_PLATAFORMA, 0)`,
  qtdCreditoParcelado: (a) => `ISNULL(${a}.QTD_CREDITO_PARCEL_DTLHES, 0)`,
  vlrCreditoParcelado: (a) => `ISNULL(${a}.VLR_CREDITO_PARCEL_DTLHES_EMPRESTIMO, 0)`,
  qtdFgts: (a) => `ISNULL(${a}.QTD_FGTS, 0)`,
  segTotal: (a) => `ISNULL(${a}.QTD_MICROSSEGUROS, 0) + ISNULL(${a}.QTD_MICRO_VIVAVIDA, 0) + ISNULL(${a}.QTD_SUPER_PROTEGIDO, 0) + ISNULL(${a}.QTD_SUPERPROTEGIDO_PLATAFORMA, 0) + ISNULL(${a}.QTD_CONTA_SALARIO_SUPERPROTEGIDO_CONTRATADO, 0) + ISNULL(${a}.QTD_SEG_RESIDENCIAL, 0) + ISNULL(${a}.QTD_TITULO_EXP_SORTE, 0) + ISNULL(${a}.QTD_PLANO_ODONTO, 0) + ISNULL(${a}.QTD_DEPENDENTES_ODONTO, 0) + ISNULL(${a}.QTD_SEG_CARTAO_DEB_CTA, 0) + ISNULL(${a}.QTD_SEG_CARTAO_DEB_DESBL, 0) + ISNULL(${a}.QTD_CONTA_SALARIO_SEG_CART_DEB_CONTRATADO, 0)`,
  qtdVida: (a) => `ISNULL(${a}.QTD_MICRO_VIVAVIDA, 0)`,
  qtdMicro: (a) => `ISNULL(${a}.QTD_MICROSSEGUROS, 0)`,
  qtdResidencial: (a) => `ISNULL(${a}.QTD_SEG_RESIDENCIAL, 0)`,
  qtdDental: (a) => `ISNULL(${a}.QTD_PLANO_ODONTO, 0) + ISNULL(${a}.QTD_DEPENDENTES_ODONTO, 0)`,
  qtdSuper: (a) => `ISNULL(${a}.QTD_SUPER_PROTEGIDO, 0) + ISNULL(${a}.QTD_SUPERPROTEGIDO_PLATAFORMA, 0) + ISNULL(${a}.QTD_CONTA_SALARIO_SUPERPROTEGIDO_CONTRATADO, 0)`,
  qtdSegDebito: (a) => `ISNULL(${a}.QTD_SEG_CARTAO_DEB_CTA, 0) + ISNULL(${a}.QTD_SEG_CARTAO_DEB_DESBL, 0) + ISNULL(${a}.QTD_CONTA_SALARIO_SEG_CART_DEB_CONTRATADO, 0)`,
};

const cacheColumns = {
  qtdTrxContabil: ['QTD_TRX_CONTABIL', 'PRODUZIU_4M_QTD_TRX_CONTABIL'],
  qtdTrxNegocio: ['QTD_TRX_NEGOCIO', 'PRODUZIU_4M_QTD_TRX_NEGOCIO'],
  qtdContas: ['QTD_CONTAS', 'PRODUZIU_4M_QTD_CONTAS'],
  qtdCartao: ['QTD_CARTAO', 'PRODUZIU_4M_QTD_CARTAO'],
  qtdCred: ['QTD_CRED', 'PRODUZIU_4M_QTD_CRED'],
  vlrCred: ['VLR_CRED', 'PRODUZIU_4M_VLR_CRED'],
  qtdConsig: ['QTD_CONSIG', 'PRODUZIU_4M_QTD_CONSIG'],
  vlrConsig: ['VLR_CONSIG', 'PRODUZIU_4M_VLR_CONSIG'],
  qtdLime: ['QTD_LIME', 'PRODUZIU_4M_QTD_LIME'],
  vlrLime: ['VLR_LIME', 'PRODUZIU_4M_VLR_LIME'],
  qtdCreditoParcelado: [
    'QTD_CREDITO_PARCELADO',
    'PRODUZIU_4M_QTD_CREDITO_PARCELADO',
  ],
  vlrCreditoParcelado: [
    'VLR_CREDITO_PARCELADO',
    'PRODUZIU_4M_VLR_CREDITO_PARCELADO',
  ],
  qtdFgts: ['QTD_FGTS', 'PRODUZIU_4M_QTD_FGTS'],
  segTotal: ['SEG_TOTAL', 'PRODUZIU_4M_SEG_TOTAL'],
  qtdVida: ['QTD_VIDA', 'PRODUZIU_4M_QTD_VIDA'],
  qtdMicro: ['QTD_MICRO', 'PRODUZIU_4M_QTD_MICRO'],
  qtdResidencial: ['QTD_RESIDENCIAL', 'PRODUZIU_4M_QTD_RESIDENCIAL'],
  qtdDental: ['QTD_DENTAL', 'PRODUZIU_4M_QTD_DENTAL'],
  qtdSuper: ['QTD_SUPER', 'PRODUZIU_4M_QTD_SUPER'],
  qtdSegDebito: ['QTD_SEG_DEBITO', 'PRODUZIU_4M_QTD_SEG_DEBITO'],
};

export const PRODUCTION_HEATMAP_METRICS = [
  { id: 'qtdTrxContabil', label: 'Transações contábeis', shortLabel: 'Transações', group: 'Relacionamento', unit: quantity },
  { id: 'qtdTrxNegocio', label: 'Transações de negócio', shortLabel: 'Negócios', group: 'Relacionamento', unit: quantity },
  { id: 'qtdContas', label: 'Contas', shortLabel: 'Contas', group: 'Relacionamento', unit: quantity },
  { id: 'qtdCartao', label: 'Cartões', shortLabel: 'Cartões', group: 'Relacionamento', unit: quantity },
  { id: 'vlrCred', label: 'Crédito', shortLabel: 'Crédito', group: 'Crédito', unit: currency, productKey: 'credito', defaultForProduct: true },
  { id: 'qtdCred', label: 'Crédito', shortLabel: 'Crédito', group: 'Crédito', unit: quantity, productKey: 'credito' },
  { id: 'vlrConsig', label: 'Consignado', shortLabel: 'Consignado', group: 'Crédito', unit: currency, productKey: 'consignado', defaultForProduct: true },
  { id: 'qtdConsig', label: 'Consignado', shortLabel: 'Consignado', group: 'Crédito', unit: quantity, productKey: 'consignado' },
  { id: 'vlrLime', label: 'LIME', shortLabel: 'LIME', group: 'Crédito', unit: currency, productKey: 'lime', defaultForProduct: true },
  { id: 'qtdLime', label: 'LIME', shortLabel: 'LIME', group: 'Crédito', unit: quantity, productKey: 'lime' },
  { id: 'vlrCreditoParcelado', label: 'Crédito parcelado', shortLabel: 'Crédito parcelado', group: 'Crédito', unit: currency, productKey: 'credito-parcelado', defaultForProduct: true },
  { id: 'qtdCreditoParcelado', label: 'Crédito parcelado', shortLabel: 'Crédito parcelado', group: 'Crédito', unit: quantity, productKey: 'credito-parcelado' },
  { id: 'qtdFgts', label: 'FGTS', shortLabel: 'FGTS', group: 'Crédito', unit: quantity },
  { id: 'segTotal', label: 'Seguros (QTD)', shortLabel: 'Seguros', group: 'Seguros', unit: quantity },
  { id: 'qtdVida', label: 'Vida Viva', shortLabel: 'Vida Viva', group: 'Seguros', unit: quantity },
  { id: 'qtdMicro', label: 'Microsseguros', shortLabel: 'Microsseguros', group: 'Seguros', unit: quantity },
  { id: 'qtdResidencial', label: 'Residencial', shortLabel: 'Residencial', group: 'Seguros', unit: quantity },
  { id: 'qtdDental', label: 'Dental', shortLabel: 'Dental', group: 'Seguros', unit: quantity },
  { id: 'qtdSuper', label: 'Super Protegido', shortLabel: 'Super Protegido', group: 'Seguros', unit: quantity },
  { id: 'qtdSegDebito', label: 'Seguro débito', shortLabel: 'Seguro débito', group: 'Seguros', unit: quantity },
];

const metricsById = new Map(PRODUCTION_HEATMAP_METRICS.map((metric) => [metric.id, metric]));

export function getProductionHeatmapMetric(metricId) {
  return metricsById.get(String(metricId ?? '').trim()) ?? null;
}

export const PRODUCTION_OPTIONAL_SOURCE_COLUMNS = [
  'QTD_CONTA_SALARIO_SUPERPROTEGIDO_CONTRATADO',
  'QTD_CONTA_SALARIO_SEG_CART_DEB_CONTRATADO',
];

export function productionMetricSql(metricId, indicatorAlias = 'A', consortiumAlias = 'E', availableOptionalColumns = null) {
  const builder = sqlBuilders[metricId];
  if (!builder) return null;
  const expression = builder(indicatorAlias, consortiumAlias);
  if (availableOptionalColumns == null) return expression;
  // ISNULL cannot protect references to columns absent from an older source schema.
  return expression.replace(/ISNULL\([A-Za-z][A-Za-z0-9_]*\.([A-Z0-9_]+), 0\)/g, (term, column) =>
    PRODUCTION_OPTIONAL_SOURCE_COLUMNS.includes(column) && !availableOptionalColumns.has(column) ? '0' : term
  );
}

/** Colunas materializadas escolhidas exclusivamente pela whitelist de indicadores. */
export function productionCacheMetricSql(metricId, cacheAlias = 'cache') {
  const columns = cacheColumns[metricId];
  if (!columns) return null;
  const [valueColumn, historyColumn] = columns;
  return {
    value: `${cacheAlias}.[${valueColumn}]`,
    producedLast4Months: `${cacheAlias}.[${historyColumn}]`,
  };
}

/** Competências mensais de M0 para trás, incluindo virada de ano. */
export function productionHeatmapPeriodWindow(period, size = 4) {
  const numericPeriod = Number(period);
  const year = Math.trunc(numericPeriod / 100);
  const month = numericPeriod % 100;
  const windowSize = Math.max(1, Math.trunc(Number(size) || 0));
  if (!Number.isInteger(numericPeriod) || month < 1 || month > 12) return [];

  return Array.from({ length: windowSize }, (_, index) => {
    const shifted = new Date(Date.UTC(year, month - 1 - index, 1));
    return shifted.getUTCFullYear() * 100 + shifted.getUTCMonth() + 1;
  });
}

export function normalizeProductionHeatmapPeriods(rows = [], now = new Date()) {
  const currentPeriod = now.getFullYear() * 100 + now.getMonth() + 1;
  return Array.from(new Set(
    rows
      .map((row) => Number(row?.periodo))
      .filter((period) => {
        const month = period % 100;
        return Number.isInteger(period) && period <= currentPeriod && month >= 1 && month <= 12;
      })
  ))
    .sort((left, right) => left - right)
    .slice(-12);
}
