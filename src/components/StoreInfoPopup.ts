import type { ChecklistStatus } from '@/lib/mapDataApi';
import { isStoreClosed } from '../lib/storeMapVisibility.ts';

export interface StorePopupInfo {
  kind: 'loja';
  nome: string;
  chaveLoja: string;
  codAg: string;
  nomeAg: string;
  descSupervisao: string;
  gerenteComercial: string;
  orgaoPagador: boolean | null;
  dataEncerramentoBacen: string;
  statusTablet: string;
  dataBloqueio: string;
  motivoBloqueio: string;
  tipoPosto: string;
  segmento: string;
  dataUltimaTransacao: string;
  dataInauguracaoLoja: string;
  cieloM0: boolean | null;
  cieloFaturamentoM0: number | null;
  propostaValor: boolean | null;
  checklist: ChecklistStatus | null;
}

function text(value: unknown): string {
  return String(value ?? '').trim();
}

function readFlag(value: unknown): boolean | null {
  const raw = text(value).toLowerCase();
  if (!raw) return null;
  if (raw === '1' || raw === 'true' || raw === 'sim') return true;
  if (raw === '0' || raw === 'false' || raw === 'nao' || raw === 'não') return false;
  return null;
}

function readNumber(value: unknown): number | null {
  if (value == null || text(value) === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function readChecklistStatus(value: unknown): ChecklistStatus | null {
  const normalized = text(value).toUpperCase();
  if (normalized === 'NÃO APTO' || normalized === 'OK' || normalized === 'VENCIDO') {
    return normalized;
  }
  return null;
}

export function readStorePopupInfoFromProperties(
  properties: GeoJSON.GeoJsonProperties | Record<string, unknown> | null | undefined
): StorePopupInfo {
  const p = (properties ?? {}) as Record<string, unknown>;
  return {
    kind: 'loja',
    nome: text(p.nome) || 'Loja',
    chaveLoja: text(p.chave_loja),
    codAg: text(p.cod_ag),
    nomeAg: text(p.nome_ag),
    descSupervisao: text(p.desc_supervisao),
    gerenteComercial: text(p.gerente_comercial),
    orgaoPagador: readFlag(p.orgao_pagador),
    dataEncerramentoBacen: text(p.dt_encerramento_bacen),
    statusTablet: text(p.status_tablet),
    dataBloqueio: text(p.dt_bloqueio),
    motivoBloqueio: text(p.motivo_bloqueio),
    tipoPosto: text(p.tipo_posto),
    segmento: text(p.desc_segto),
    dataUltimaTransacao: text(p.dt_ult_trx),
    dataInauguracaoLoja: text(p.dt_inaug_loja),
    cieloM0: readFlag(p.cielo_m0),
    cieloFaturamentoM0: readNumber(p.vlr_fat_cielo_m0),
    propostaValor: readFlag(p.proposta_valor),
    checklist: readChecklistStatus(p.checklist),
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function formatStorePopupDate(value: string): string {
  if (!value) return 'Não informado';
  const isoDate = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoDate) return `${isoDate[3]}/${isoDate[2]}/${isoDate[1]}`;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

const icons = {
  store: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10h18M5 10v9h14v-9M4 5h16l1 5a3 3 0 0 1-5 2 3 3 0 0 1-4 0 3 3 0 0 1-4 0 3 3 0 0 1-5-2l1-5Zm6 14v-5h4v5"/></svg>',
  tablet: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M10 18h4"/></svg>',
  checklist: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11l2 2 4-5"/><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 3v2h6V3"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg>',
  briefcase: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V4h8v3M3 12h18"/></svg>',
  segment: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path d="m8 7 3 9m5-9-3 9"/></svg>',
  cielo: '<img class="store-popup-cielo-logo" src="/cielo-icon.svg" alt="" aria-hidden="true" />',
  proposal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v3h6V3M9 13l2 2 4-5"/></svg>',
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>',
} as const;

function statusItem(
  modifier: string,
  icon: string,
  label: string,
  value: string,
  detail = ''
): string {
  return `<div class="store-popup-status store-popup-status--${modifier}">
    <span class="store-popup-status-icon">${icon}</span>
    <span class="store-popup-status-copy">
      <span class="store-popup-status-label">${escapeHtml(label)}</span>
      <span class="store-popup-status-value">${escapeHtml(value)}</span>
      ${detail ? `<span class="store-popup-status-detail">${escapeHtml(detail)}</span>` : ''}
    </span>
  </div>`;
}

function detailItem(icon: string, label: string, value: string, modifier = '', detail = ''): string {
  return `<div class="store-popup-detail${modifier ? ` store-popup-detail--${modifier}` : ''}">
    <span class="store-popup-detail-icon">${icon}</span>
    <span class="store-popup-detail-copy">
      <span class="store-popup-detail-label">${escapeHtml(label)}</span>
      <span class="store-popup-detail-value" title="${escapeHtml(value)}">${escapeHtml(value)}</span>
      ${detail ? `<span class="store-popup-detail-note">${escapeHtml(detail)}</span>` : ''}
    </span>
  </div>`;
}

export function buildStorePopupHtml(info: StorePopupInfo, showManagement = true): string {
  const isClosed = isStoreClosed(info.dataEncerramentoBacen);
  const tablet = info.statusTablet.toUpperCase() || 'NÃO INFORMADO';
  const tabletValue =
    tablet === 'NÃO INFORMADO'
      ? 'Não informado'
      : tablet === 'S/ TABLET'
        ? 'Sem tablet'
        : `${tablet.charAt(0)}${tablet.slice(1).toLowerCase()}`;
  const tabletModifier =
    tablet === 'INSTALADO' ? 'positive' : tablet === 'S/ TABLET' ? 'warning' : 'neutral';
  const isBlocked = Boolean(info.dataBloqueio);
  const checklistValue =
    info.checklist === 'NÃO APTO'
      ? 'Não Apto'
      : info.checklist === 'OK'
        ? 'Regularizado'
        : info.checklist === 'VENCIDO'
          ? 'Vencido'
          : 'Não informado';
  const checklistModifier =
    info.checklist === 'OK'
      ? 'positive'
      : info.checklist === 'VENCIDO'
        ? 'danger'
        : 'neutral';
  const cieloValue = info.cieloM0 == null ? 'Não informado' : info.cieloM0 ? 'Em uso' : 'Não utiliza';
  const cieloFaturamento = info.cieloFaturamentoM0 == null
    ? 'não informado'
    : `${info.cieloFaturamentoM0.toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
  const proposalValue = info.propostaValor == null
    ? 'Não informado'
    : info.propostaValor
      ? 'Tem'
      : 'Não tem';
  const agencyLabel = [info.codAg, info.nomeAg].filter(Boolean).join(' - ');
  return `<article class="store-popup-card" data-tutorial="map-store-hover" aria-label="Informações da loja ${escapeHtml(info.nome)}">
    <header class="store-popup-header">
      <span class="store-popup-store-icon">${icons.store}</span>
        <span class="store-popup-heading" data-tutorial-hud-anchor="identity">
        <span class="store-popup-title-row">
          <strong class="store-popup-title" title="${escapeHtml(info.nome)}">${escapeHtml(info.nome)}</strong>
          ${isClosed ? `<span class="store-popup-closed-badge" title="Encerrada em ${escapeHtml(formatStorePopupDate(info.dataEncerramentoBacen))}">Encerrada</span>` : ''}
          ${info.orgaoPagador ? '<span class="store-popup-payer-badge" title="Órgão pagador">Órgão pagador</span>' : ''}
        </span>
        <span class="store-popup-identity">
          <span class="store-popup-key">${info.chaveLoja ? `Chave ${escapeHtml(info.chaveLoja)}` : 'Chave não informada'}</span>
          ${agencyLabel ? `<i aria-hidden="true">•</i><span class="store-popup-agency" title="${escapeHtml(agencyLabel)}">${escapeHtml(agencyLabel)}</span>` : ''}
        </span>
        <span class="store-popup-context" data-tutorial-hud-anchor="context">
          <span class="store-popup-context-group store-popup-context-group--business">
            <span title="${escapeHtml(info.tipoPosto || 'Não informado')}">${escapeHtml(info.tipoPosto || 'Não informado')}</span>
            <i aria-hidden="true">|</i>
            <span title="${escapeHtml(info.segmento || 'Não informado')}">${escapeHtml(info.segmento || 'Não informado')}</span>
          </span>
          ${showManagement ? `<span class="store-popup-context-group store-popup-context-group--management">
            <span title="${escapeHtml(info.descSupervisao || 'Não informado')}">${escapeHtml(info.descSupervisao || 'Não informado')}</span>
            <i aria-hidden="true">|</i>
            <span title="${escapeHtml(info.gerenteComercial || 'Não informado')}">${escapeHtml(info.gerenteComercial || 'Não informado')}</span>
          </span>` : ''}
        </span>
      </span>
      <span class="store-popup-close" aria-hidden="true">${icons.close}</span>
    </header>
    <div class="store-popup-divider"></div>
    <section class="store-popup-status-grid" data-tutorial-hud-anchor="operation">
      ${statusItem(tabletModifier, icons.tablet, 'Tablet', tabletValue)}
      ${statusItem(checklistModifier, icons.checklist, 'Checklist', checklistValue)}
      ${statusItem(isBlocked ? 'danger' : 'positive', icons.lock, 'Bloqueio', isBlocked ? 'Bloqueada' : 'Não bloqueada', isBlocked ? formatStorePopupDate(info.dataBloqueio) : '')}
    </section>
    <section class="store-popup-details-grid" data-tutorial-hud-anchor="results">
      ${detailItem(icons.cielo, 'Cielo no mês', cieloValue, info.cieloM0 ? 'cielo-positive' : 'cielo-neutral', cieloFaturamento)}
      ${detailItem(icons.proposal, 'Proposta de valor', proposalValue, info.propostaValor ? 'proposal-positive' : 'proposal-neutral')}
      ${detailItem(icons.clock, 'Última transação', formatStorePopupDate(info.dataUltimaTransacao))}
    </section>
    ${
      isBlocked && info.motivoBloqueio
        ? `<div class="store-popup-reason"><strong>Motivo do bloqueio</strong><span>${escapeHtml(info.motivoBloqueio)}</span></div>`
        : ''
    }
  </article>`;
}
