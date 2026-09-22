export const historicalReasons = [
  ['ESTABELECIMENTO_FECHADO', 'Estabelecimento fechado'],
  ['RESPONSAVEL_AUSENTE', 'Responsável ausente'],
  ['ENDERECO_NAO_LOCALIZADO', 'Endereço não localizado'],
  ['PROBLEMA_DESLOCAMENTO', 'Problema de deslocamento'],
  ['REAGENDADA_COM_CLIENTE', 'Reagendada com o cliente'],
  ['OUTRO', 'Outro'],
] as const;

export const historicalResults = [
  ['SEM_RESULTADO', 'Sem resultado'], ['APRESENTADO', 'Produto apresentado'],
  ['INTERESSE', 'Demonstrou interesse'], ['PROPOSTA', 'Proposta iniciada'],
  ['CONTRATADO', 'Contratado'], ['TRANSACIONOU', 'Transacionou'],
  ['SEM_INTERESSE', 'Sem interesse'], ['SEM_OPORTUNIDADE', 'Sem oportunidade'], ['OUTRO', 'Outro'],
] as const;

export const historicalProducts = [
  ['CREDITO', 'Crédito'], ['CIELO', 'Cielo'], ['FAZER_NEGOCIO', 'Fazer negócio'],
  ['ATIVO_PADE', 'Ativo PADE'], ['PROPOSTA_VALOR', 'Proposta de valor'], ['RELACIONAMENTO', 'Relacionamento'],
] as const;

export interface HistoricalStop {
  storeKey: string;
  storeName: string;
  status: '' | 'REALIZADA' | 'NAO_REALIZADA';
  order?: number;
  notes: string | null;
  reason: string | null;
  justification: string | null;
  startedAt: string | null;
  endedAt: string | null;
  commercialResult: string | null;
  products: string[];
}

export interface HistoricalDraft {
  type: 'VISITA' | 'ROTEIRO';
  date: string;
  name: string;
  stops: HistoricalStop[];
}

export interface HistoricalRecord extends HistoricalDraft {
  id: string;
  owner: { code: string; name: string };
  createdAt: string;
  updatedAt: string;
  version: number;
  stopCount?: number;
  audit?: Array<{ version: number; at: string; authorCode: string; previous: HistoricalRecord | null; record: HistoricalRecord }>;
}

export interface HistoricalDuplicate {
  kind: 'historical' | 'operational' | 'draft';
  id: string | null;
  name: string;
  storeKey: string;
}

export function historicalToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function previousHistoricalDay(now = new Date()): string {
  const date = new Date(`${historicalToday(now)}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function historicalDraftIssues(draft: HistoricalDraft, now = new Date()): string[] {
  const issues: string[] = [];
  const parsed = new Date(`${draft.date}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date) || !Number.isFinite(parsed.getTime())
    || parsed.toISOString().slice(0, 10) !== draft.date || draft.date >= historicalToday(now)) {
    issues.push('Escolha uma data válida anterior a hoje (horário de Brasília).');
  }
  if (draft.type === 'ROTEIRO' && !draft.name.trim()) issues.push('Informe o nome do roteiro.');
  if (!draft.stops.length || draft.stops.length > 50 || (draft.type === 'VISITA' && draft.stops.length !== 1)) {
    issues.push('Selecione uma loja para visita avulsa ou de 1 a 50 paradas para roteiro.');
  }
  draft.stops.forEach((stop, index) => {
    const prefix = `Parada ${index + 1}: `;
    if (!stop.status) issues.push(`${prefix}informe se a visita foi realizada.`);
    if (stop.status === 'REALIZADA' && !stop.notes?.trim()) issues.push(`${prefix}descreva brevemente a visita.`);
    if (stop.status === 'NAO_REALIZADA' && !stop.reason) issues.push(`${prefix}informe o motivo.`);
    if (stop.status === 'NAO_REALIZADA' && stop.reason === 'OUTRO' && !stop.justification?.trim()) issues.push(`${prefix}explique o motivo.`);
    if (stop.status === 'REALIZADA' && stop.startedAt && stop.endedAt && stop.endedAt < stop.startedAt) issues.push(`${prefix}o término não pode ser anterior ao início.`);
  });
  return issues;
}

export function recordToDraft(record: HistoricalRecord): HistoricalDraft {
  return { type: record.type, date: record.date, name: record.name, stops: record.stops.map((stop) => ({ ...stop, products: [...stop.products] })) };
}
