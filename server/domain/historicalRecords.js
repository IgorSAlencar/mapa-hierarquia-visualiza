import { ApiError } from './apiError.js';
import { COMMERCIAL_RESULTS, NOT_COMPLETED_REASONS, requireIsoDate, optionalText, requiredText } from './visitWorkflow.js';

export const HISTORICAL_MAX_STOPS = 50;
export const HISTORICAL_PRODUCTS = new Set(['CREDITO', 'CIELO', 'FAZER_NEGOCIO', 'ATIVO_PADE', 'PROPOSTA_VALOR', 'RELACIONAMENTO']);

export function businessToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = (type) => parts.find((item) => item.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function assertHistoricalWriter(user, ownerCode = user?.funcional) {
  if (user?.role !== 'supervisor' || !Number.isInteger(Number(user.funcional))
    || Number(user.funcional) <= 0 || Number(ownerCode) !== Number(user.funcional)) {
    throw new ApiError('Somente o gerente comercial pode registrar ou corrigir seu próprio histórico.', {
      status: 403, code: 'HISTORICAL_WRITE_FORBIDDEN',
    });
  }
}

function choice(value, choices, field) {
  if (!choices.has(value)) throw new ApiError(`Informe uma opção válida para ${field}.`, { code: 'HISTORICAL_INVALID_CHOICE' });
  return value;
}

function time(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new ApiError('Informe horários no formato HH:mm.', { code: 'HISTORICAL_INVALID_TIME' });
  }
  return value;
}

export function normalizeHistoricalRecord(body, user, now = new Date()) {
  assertHistoricalWriter(user);
  // The responsible person and audit dates are never accepted from the client.
  for (const field of ['owner', 'ownerCode', 'ownerFuncional', 'createdBy', 'createdAt', 'updatedAt']) {
    if (body?.[field] !== undefined) throw new ApiError('Responsável e datas de lançamento são definidos pela sessão.', { code: 'HISTORICAL_IMMUTABLE_FIELD' });
  }
  const type = choice(body?.type, new Set(['VISITA', 'ROTEIRO']), 'tipo');
  const date = requireIsoDate(body?.date);
  if (date >= businessToday(now)) throw new ApiError('Escolha uma data anterior a hoje, no horário de Brasília.', { code: 'HISTORICAL_PAST_DATE_REQUIRED' });
  if (!Array.isArray(body?.stops) || body.stops.length < 1 || body.stops.length > HISTORICAL_MAX_STOPS
    || (type === 'VISITA' && body.stops.length !== 1)) {
    throw new ApiError(`Informe uma loja para visita avulsa ou até ${HISTORICAL_MAX_STOPS} paradas para roteiro.`, { code: 'HISTORICAL_INVALID_STOPS' });
  }
  const stops = body.stops.map((stop, index) => {
    if (!stop || typeof stop !== 'object' || Array.isArray(stop)) throw new ApiError('Parada inválida.', { code: 'HISTORICAL_INVALID_STOPS' });
    const status = choice(stop.status, new Set(['REALIZADA', 'NAO_REALIZADA']), `situação da parada ${index + 1}`);
    const notes = status === 'REALIZADA' ? requiredText(stop.notes, 2000, 'notes') : optionalText(stop.notes, 2000);
    const reason = status === 'NAO_REALIZADA' ? choice(stop.reason, NOT_COMPLETED_REASONS, 'motivo') : null;
    const justification = reason === 'OUTRO' ? requiredText(stop.justification, 1000, 'justification') : null;
    const startedAt = status === 'REALIZADA' ? time(stop.startedAt) : null;
    const endedAt = status === 'REALIZADA' ? time(stop.endedAt) : null;
    if (startedAt && endedAt && endedAt < startedAt) throw new ApiError('O término não pode ser anterior ao início.', { code: 'HISTORICAL_INVALID_PERIOD' });
    const commercialResult = status === 'REALIZADA' && stop.commercialResult
      ? choice(stop.commercialResult, COMMERCIAL_RESULTS, 'resultado comercial') : null;
    if (stop.products != null && !Array.isArray(stop.products)) throw new ApiError('Produtos inválidos.');
    const products = status === 'REALIZADA'
      ? [...new Set((stop.products ?? []).map((product) => choice(product, HISTORICAL_PRODUCTS, 'produto')))] : [];
    return {
      storeKey: requiredText(stop.storeKey, 100, 'storeKey'), order: index + 1,
      status, notes, reason, justification, startedAt, endedAt, commercialResult, products,
    };
  });
  return {
    type, date, name: type === 'ROTEIRO' ? requiredText(body.name, 250, 'name') : 'Visita avulsa',
    stops, confirmedDuplicates: body.confirmedDuplicates === true,
  };
}

export function historicalFilters(query, now = new Date()) {
  const to = requireIsoDate(query.to ?? businessToday(now), 'to');
  const defaultFrom = new Date(`${to}T12:00:00Z`);
  defaultFrom.setUTCDate(defaultFrom.getUTCDate() - 89);
  const from = requireIsoDate(query.from ?? defaultFrom.toISOString().slice(0, 10), 'from');
  if (from > to) throw new ApiError('O início do período deve ser anterior ou igual ao fim.');
  const status = query.status ? choice(query.status, new Set(['REALIZADA', 'NAO_REALIZADA']), 'situação') : null;
  const ownerCode = query.ownerCode ? Number(query.ownerCode) : null;
  if (ownerCode !== null && (!Number.isInteger(ownerCode) || ownerCode <= 0)) throw new ApiError('Responsável inválido.');
  const offset = Number(query.offset ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 2_147_483_647) throw new ApiError('Página inválida.');
  return { from, to, status, ownerCode, offset, limit: 30 };
}
