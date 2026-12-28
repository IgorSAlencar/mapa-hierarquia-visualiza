import assert from 'node:assert/strict';
import test from 'node:test';
import { PRODUCTION_HEATMAP_METRICS } from '../../server/domain/productionMetrics.js';
import type { ProductionHeatmapStoresExportData } from './mapDataApi.ts';
import {
  buildProductionHeatmapExcelModel,
  formatProductionExportPeriod,
  productionExportStatusLabel,
  productionHeatmapExcelFilename,
} from './productionHeatmapExcelExport.ts';

function fixture(metric: (typeof PRODUCTION_HEATMAP_METRICS)[number]): ProductionHeatmapStoresExportData {
  return {
    metric,
    period: 202601,
    periods: [202601, 202512, 202511, 202510],
    municipalityCode: '3550308',
    municipalityName: 'São Paulo',
    uf: 'SP',
    scope: 'municipality',
    generatedAt: '2026-01-15T12:00:00.000Z',
    stores: [{
      rank: 1,
      chaveLoja: '00123',
      nome: 'Loja Centro',
      codAg: '0123',
      nomeAg: 'Agência Centro',
      municipalityCode: '3550308',
      municipalityName: 'São Paulo',
      uf: 'SP',
      longitude: -46.63,
      latitude: -23.55,
      tipoPosto: 'Varejo',
      segmento: 'Tradicional',
      orgaoPagador: true,
      statusTablet: 'Ativo',
      dataBloqueio: null,
      motivoBloqueio: null,
      dataUltimaTransacao: '2026-01-10T00:00:00.000Z',
      chaveGerenciaArea: 10,
      descGerenciaArea: 'GA São Paulo',
      gerenteArea: 'Gerente Um',
      gerenteAreaGuerra: 'UM',
      chaveCoordenacao: 20,
      descCoordenacao: 'Coordenação Centro',
      coordenador: 'Coordenador Dois',
      coordenadorGuerra: 'DOIS',
      chaveSupervisao: 30,
      descSupervisao: 'Supervisão Centro',
      supervisor: 'Supervisor Três',
      supervisorGuerra: 'TRÊS',
      valueM0: 12,
      valueM1: 8,
      valueM2: 4,
      valueM3: 2,
      status: 'produziu',
    }],
  };
}

test('cada um dos 20 indicadores ocupa as quatro colunas mensais sem trocar o indicador', () => {
  assert.equal(PRODUCTION_HEATMAP_METRICS.length, 20);
  const filenames = new Set<string>();
  for (const metric of PRODUCTION_HEATMAP_METRICS) {
    const data = fixture(metric);
    const model = buildProductionHeatmapExcelModel(data);
    assert.equal(model.title, `Mapa de produção - ${metric.label}`);
    assert.deepEqual(model.headers.slice(-4), [
      "Produção jan'26",
      "Produção dez'25",
      "Produção nov'25",
      "Produção out'25",
    ]);
    assert.deepEqual(model.rows[0].slice(-4), [12, 8, 4, 2]);
    const unit = metric.unit === 'currency' ? 'valor' : 'quantidade';
    const filename = productionHeatmapExcelFilename(data);
    assert.ok(filename.endsWith(` ${unit} São Paulo SP janeiro de 2026.xlsx`));
    assert.doesNotMatch(filename, /[\p{Dash_Punctuation}_]/u);
    filenames.add(filename);
  }
  assert.equal(filenames.size, PRODUCTION_HEATMAP_METRICS.length);
});

test('hierarquia exporta somente o nome da região em cada nível comercial', () => {
  const model = buildProductionHeatmapExcelModel(fixture(PRODUCTION_HEATMAP_METRICS[0]));
  assert.deepEqual(model.headers.slice(18, -4), [
    'Gerente de Gestão',
    'Gerente Comercial III',
    'Gerente Comercial',
  ]);
  assert.deepEqual(model.rows[0].slice(18, -4), [
    'GA São Paulo',
    'Coordenação Centro',
    'Supervisão Centro',
  ]);
  assert.equal(model.rows[0].length, model.headers.length);
});

test('legendas usam competências escritas e distinguem os três estados', () => {
  const periods = [202608, 202607, 202606, 202605] as const;
  assert.equal(formatProductionExportPeriod(202608), "ago'26");
  assert.equal(productionExportStatusLabel('produziu', periods), "Com produção em ago'26");
  assert.equal(
    productionExportStatusLabel('producao_anterior', periods),
    "Sem produção em ago'26; produziu entre jul'26 e mai'26"
  );
  assert.equal(
    productionExportStatusLabel('sem_producao_4_meses', periods),
    "Sem produção de ago'26 a mai'26"
  );
});
