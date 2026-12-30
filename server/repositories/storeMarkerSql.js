import { currentPadePeriod } from '../domain/padePerformance.js';
import { productionHeatmapPeriodWindow } from '../domain/productionMetrics.js';

// A janela dos marcadores independe da competência de cartões e relatórios.
export function portfolioActivitySql(alias, now = new Date()) {
  const currentPeriod = Number(currentPadePeriod(now).replace('-', ''));
  const periods = productionHeatmapPeriodWindow(currentPeriod, 4);
  return `CAST(CASE WHEN EXISTS (
    SELECT 1 FROM DATAWAREHOUSE..TB_INDICADORES_BE AS activity
    WHERE activity.CHAVE_LOJA = ${alias}.CHAVE_LOJA
      AND activity.PERIODO IN (${periods.join(', ')})
      AND activity.QTD_ATIVOS > 0
  ) THEN 1 ELSE 0 END AS bit) AS hasPortfolioActivity`;
}

export function markerStoreTypeSql(alias) {
  const type = `LTRIM(RTRIM(${alias}.TIPO_POSTO))`;
  return `CASE
    WHEN ${type} IN (N'Tradicional', N'Ilha') THEN N'Varejo'
    WHEN ${type} = N'Gerenciada' THEN N'Grandes Redes'
    WHEN ${type} = N'Mesa de Negócios' THEN N'Casas Bahia'
    ELSE ${type}
  END`;
}
