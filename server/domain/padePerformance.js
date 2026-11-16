import { ApiError } from './apiError.js';

export const PADE_YEAR = 2026;
const POSITION_INDICATORS = new Set([64, 75, 141, 380]);
const FINANCIAL_INDICATORS = new Set([170, 171, 172, 272, 273, 279, 280, 285, 290, 356]);

export const PADE_PROGRAMS = [
  { id: 'credito', label: 'Crédito Concedido', title: 'Crédito concedido', indicator: 272, color: '#f04464', children: [280, 290, 279, 356, 285, 273] },
  { id: 'pade', label: 'Ativos P.E.', title: 'Ativos P.E.', indicator: 75, color: '#19ad81', children: [] },
  { id: 'realizando', label: 'Realizando Crédito', title: 'Realizando Crédito', indicator: 141, color: '#df6e80', children: [] },
  { id: 'adquirencia', label: 'Adquirência', title: 'Adquirência · Total', indicator: 170, color: '#f0a609', children: [171, 172] },
  { id: 'iap', label: 'IAP', title: 'IAP (Cielo + SUB)', indicator: 380, color: '#508ca9', children: [] },
  { id: 'contratacao', label: 'Contratação', title: 'Contratação', indicator: 124, color: '#617bba', children: [] },
  { id: 'seguros', label: 'Seguros', title: 'Seguros · Total', indicator: 400, color: '#14b88a', children: [268, 354, 355, 358, 365, 370, 375] },
  { id: 'contas', label: 'Contas', title: 'Abertura de Contas', indicator: 270, color: '#7b8cb6', children: [] },
  { id: 'cartao', label: 'Cartão', title: 'Cartão de Crédito', indicator: 337, color: '#d48b38', children: [] },
];

const PRODUCT_LABELS = new Map([
  [280, 'Consignado'], [290, 'Crédito na Jornada'], [279, 'LIME / FGTS'],
  [356, 'Parcelado'], [285, 'Consórcio'], [273, 'Antecipação TDS'],
  [171, 'TPV Cielo'], [172, 'Subadquirência TDS'], [268, 'Microsseguro'],
  [354, 'Vida Viva'], [355, 'Seguro Cartão de Débito'], [358, 'Superprotegido'],
  [365, 'Sorte Expressa'], [370, 'Seguro Residencial'], [375, 'Seguro Dental'],
]);

export const PADE_INDICATORS = PADE_PROGRAMS.flatMap((program) => [
  { indicator: program.indicator, label: program.title },
  ...program.children.map((indicator) => ({ indicator, label: `${program.title} · ${PRODUCT_LABELS.get(indicator) ?? indicator}` })),
]);

const SCOPE_CONFIG = {
  gerente_area: { type: 5, table: 'TB_COORD_GA', key: 'CHAVE_GERENCIA_AREA', description: 'DESC_GERENCIA_AREA', label: 'Gerência de Área' },
  coordenador: { type: 4, table: 'TB_COORD_COORDENADOR', key: 'CHAVE_COORDENACAO', description: 'DESC_COORDENACAO', label: 'Coordenação' },
  supervisor: { type: 3, table: 'TB_COORD_SUP', key: 'CHAVE_SUPERVISAO', description: 'DESC_SUPERVISAO', label: 'Supervisão' },
};

export function padeScopeForUser(user) {
  const config = Object.hasOwn(SCOPE_CONFIG, user?.role) ? SCOPE_CONFIG[user.role] : null;
  const funcional = Number(user?.funcional);
  if (!config || user?.isAdmin || !Number.isSafeInteger(funcional) || funcional <= 0) {
    throw new ApiError('O desempenho é restrito a GA, Coordenação e Supervisão.', { status: 403, code: 'PADE_FORBIDDEN' });
  }
  return { ...config, funcional };
}

export function currentPadePeriod(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).formatToParts(now);
  return `${parts.find((part) => part.type === 'year').value}-${parts.find((part) => part.type === 'month').value}`;
}

export function parsePadePeriod(value, currentPeriod = currentPadePeriod()) {
  if (value === undefined) return null;
  if (typeof value !== 'string' || !/^2026-(0[1-9]|1[0-2])$/.test(value) || value > currentPeriod) {
    throw new ApiError('Selecione um mês válido de 2026, até o mês atual.', { code: 'PADE_INVALID_PERIOD' });
  }
  return value;
}

export const periodToSnapshot = (period) => Number(period.replace('-', '')) * 100 + 1;
export const snapshotToPeriod = (snapshot) => `${String(snapshot).slice(0, 4)}-${String(snapshot).slice(4, 6)}`;

const clean = (value) => Math.abs(value) < 0.00000001 ? 0 : Math.round(value * 10000) / 10000;
const numberOrNull = (value) => value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value);
const unavailable = (status) => ({ target: null, delivered: null, percentage: null, gap: null, status });

function metric(target, delivered) {
  target = clean(target);
  delivered = clean(delivered);
  return {
    target, delivered, gap: clean(delivered - target),
    percentage: target > 0 ? clean(delivered / target * 100) : null,
    status: target > 0 ? 'ok' : 'no_target',
  };
}

// Consolida duplicatas da mesma entidade antes de qualquer diferenca ou percentual.
function indexRows(rows) {
  const index = new Map();
  const firstSnapshots = new Map();
  for (const row of rows) {
    // O início pertence à entidade + indicador, inclusive se a primeira linha tiver dados inválidos.
    const entityIndicator = `${row.CHAVE}:${row.IND}`;
    const snapshot = Number(row.DT_DATA);
    firstSnapshots.set(entityIndicator, Math.min(firstSnapshots.get(entityIndicator) ?? snapshot, snapshot));
    const key = `${row.CHAVE}:${row.IND}:${row.DT_DATA}`;
    const target = numberOrNull(row.META);
    const delivered = numberOrNull(row.REALIZADO);
    const basis = String(row.APURACAO ?? '').trim().toUpperCase();
    const previous = index.get(key);
    index.set(key, {
      target: previous ? (previous.target === null || target === null ? null : previous.target + target) : target,
      delivered: previous ? (previous.delivered === null || delivered === null ? null : previous.delivered + delivered) : delivered,
      basis: previous && previous.basis !== basis ? null : basis,
      description: String(row.DESC_IND ?? '').trim(),
    });
  }
  return { index, firstSnapshots };
}

function entityMetrics({ index, firstSnapshots }, entity, indicator, snapshot) {
  const month = Math.floor(snapshot / 100) % 100;
  const get = (date) => index.get(`${entity}:${indicator}:${date}`);
  const current = get(snapshot);
  const valid = (row) => row && row.target !== null && row.delivered !== null && ['A', 'M'].includes(row.basis);
  if (!valid(current)) return { monthly: unavailable('missing_data'), accumulated: unavailable('missing_data') };
  const own = metric(current.target, current.delivered);
  if (POSITION_INDICATORS.has(indicator)) return { monthly: own, accumulated: own };
  const firstMonth = Math.floor(firstSnapshots.get(`${entity}:${indicator}`) / 100) % 100;
  if (current.basis === 'M') {
    const history = Array.from({ length: month - firstMonth + 1 }, (_, i) => get(PADE_YEAR * 10000 + (firstMonth + i) * 100 + 1));
    const complete = history.every((row) => valid(row) && row.basis === 'M');
    return {
      monthly: own,
      accumulated: complete
        ? metric(history.reduce((sum, row) => sum + row.target, 0), history.reduce((sum, row) => sum + row.delivered, 0))
        : unavailable('incomplete_history'),
    };
  }
  const previous = month > firstMonth ? get(snapshot - 100) : null;
  return {
    monthly: month === firstMonth ? own : valid(previous) && previous.basis === 'A'
      ? metric(current.target - previous.target, current.delivered - previous.delivered)
      : unavailable('missing_previous'),
    accumulated: own,
  };
}

function consolidate(metrics) {
  const missing = metrics.find((value) => value.target === null || value.delivered === null);
  if (!metrics.length || missing) return unavailable(missing?.status ?? 'missing_data');
  return metric(metrics.reduce((sum, value) => sum + value.target, 0), metrics.reduce((sum, value) => sum + value.delivered, 0));
}

// O leitor recebe linhas de um unico TIPO_ENTIDADE; chaves de niveis diferentes
// podem coincidir e nao devem compartilhar o mesmo indice.
export function createPadeProductReader(rows, period) {
  const index = indexRows(rows);
  const snapshot = periodToSnapshot(period);
  return (indicator, entityKeys) => {
    const program = PADE_PROGRAMS.find((program) => program.indicator === indicator || program.children.includes(indicator));
    const keys = [...new Set(entityKeys)];
    const values = keys.map((key) => entityMetrics(index, key, indicator, snapshot));
    return {
      indicator,
      color: program?.color,
      label: PRODUCT_LABELS.get(indicator) ?? PADE_PROGRAMS.find((program) => program.indicator === indicator)?.title ?? String(indicator),
      unit: FINANCIAL_INDICATORS.has(indicator) ? 'currency_millions' : 'quantity_thousands',
      positionIndicator: POSITION_INDICATORS.has(indicator),
      monthly: consolidate(values.map((value) => value.monthly)),
      accumulated: consolidate(values.map((value) => value.accumulated)),
    };
  };
}

export function buildPadePrograms(rows, period, entityKeys) {
  const read = createPadeProductReader(rows, period);
  const product = (indicator) => read(indicator, entityKeys);
  return PADE_PROGRAMS.map(({ children, ...program }) => ({
    ...product(program.indicator), ...program, items: children.map(product),
  }));
}
