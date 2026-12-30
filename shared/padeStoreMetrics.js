// Somente indicadores com medida correspondente por loja no mapa de produção.
const storeMetrics = new Map([
  [270, 'qtdContas'],
  [337, 'qtdCartao'],
  [272, 'vlrCred'],
  [280, 'vlrConsig'],
  [356, 'vlrCreditoParcelado'],
  [400, 'segTotal'],
  [268, 'qtdMicro'],
  [354, 'qtdVida'],
  [355, 'qtdSegDebito'],
  [358, 'qtdSuper'],
  [370, 'qtdResidencial'],
  [375, 'qtdDental'],
]);

export function padeStoreMetric(indicator) {
  return storeMetrics.get(Number(indicator)) ?? null;
}
