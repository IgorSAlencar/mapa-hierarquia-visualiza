import { useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, MapPin, Maximize2, Minus, Network, Palette, X, ZoomIn, ZoomOut } from 'lucide-react';
import { MapStoreCounts } from '@/components/MapStoreCounts';
import SupervisionOutlineButton from '@/components/SupervisionOutlineButton';
import MapLayerMenu from '@/components/MapLayerMenu';
import { PARTNERS, partnerKinds, type usePartnerMap } from '@/hooks/usePartnerMap';

type Partners = ReturnType<typeof usePartnerMap>;

export function PartnerLayersControl({ model }: { model: Partners }) {
  const { open, setOpen, levels, setLevels, enabled, available, loaded, colorByMultiplier, setColorByMultiplier } = model;
  const hint = model.error ? 'Falha ao carregar parceiros.' : model.loading ? 'Carregando parceiros…'
    : loaded && !available.length ? 'Nenhum parceiro nesta área ou hierarquia.'
    : !available.some(p => p.kind === 'consultor') && loaded ? 'Sem consultores vinculados nesta seleção.'
    : 'Selecione os níveis que deseja exibir.';
  return (
    <MapLayerMenu label="Rede de parceiros" hint={hint} open={open} onOpenChange={setOpen}
      headerAction={
        <button type="button" role="switch" aria-label="Colorir por multiplicador" aria-checked={colorByMultiplier}
          title={colorByMultiplier ? 'Voltar às cores por nível' : 'Colorir por multiplicador'}
          onClick={() => setColorByMultiplier(current => !current)}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 aria-checked:border-violet-200 aria-checked:bg-violet-100 aria-checked:text-violet-700">
          <Palette className="h-3.5 w-3.5" aria-hidden />
        </button>
      }
      trigger={<button type="button" aria-label="Mostrar rede de parceiros" aria-expanded={open} aria-pressed={enabled}
        aria-haspopup="true" title="Rede de parceiros"
        onClick={event => {
          setOpen(true);
          if (event.nativeEvent instanceof PointerEvent && event.nativeEvent.pointerType === 'touch') return;
          setLevels(enabled ? [] : partnerKinds.filter(kind => !loaded || available.some(p => p.kind === kind)));
        }}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition-colors hover:bg-slate-50 aria-pressed:border-slate-600 aria-pressed:bg-slate-700 aria-pressed:text-white">
        {model.loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Network className="h-4 w-4" />}
      </button>}>
      {partnerKinds.map(kind => {
        const { label, color, badge } = PARTNERS[kind];
        const checked = levels.includes(kind);
        const count = available.filter(p => p.kind === kind).length;
        return <button type="button" key={kind} role="checkbox" aria-label={label} aria-checked={checked}
          disabled={loaded && !count && !checked}
          onClick={() => setLevels(checked ? levels.filter(k => k !== kind) : [...levels, kind])}
          className="flex w-full items-center gap-2 rounded-lg px-1.5 py-2 text-left text-xs text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 aria-checked:bg-slate-100">
          <span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white"
            style={{ background: colorByMultiplier && kind !== 'consultor'
              ? 'linear-gradient(125deg, #7043c5, #b62f6b 48%, #007e78)' : color }}>{badge}</span>
          <span className="flex-1 leading-snug">{label}</span>
          {loaded && <span className="text-[11px] tabular-nums text-slate-500">{count}</span>}
          <span aria-hidden className={`grid h-4 w-4 shrink-0 place-items-center rounded border text-[10px] ${checked ? 'border-slate-700 bg-slate-700 text-white' : 'border-slate-300 bg-white text-transparent'}`}>✓</span>
        </button>;
      })}
      {model.error && <button type="button" onClick={model.retry} className="px-1 text-xs text-blue-700 underline">Tentar novamente</button>}
    </MapLayerMenu>
  );
}

const iconButton = 'grid h-7 w-7 shrink-0 place-items-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50';

export function PartnerInfoCard({ model, focused, onToggleFocus }: {
  model: Partners;
  focused: boolean;
  onToggleFocus?: () => void;
}) {
  const [minimized, setMinimized] = useState(false);
  const { selected: point, hits, index, setIndex } = model;
  if (!point) return null;
  const { name, badge } = PARTNERS[point.kind];
  const color = model.pointColor(point);
  const agencies = model.links.filter(l => l.codMult === point.codMult);
  const storeCount = agencies.reduce((sum, agency) => sum + agency.storeCount, 0);
  const activeStoreCount = agencies.some(agency => agency.activeStoreCount == null)
    ? null : agencies.reduce((sum, agency) => sum + agency.activeStoreCount, 0);
  const rows = [
    ...(point.empresa ? [['Empresa', `${point.codEmpresa} - ${point.empresa}`]] : []),
    ...(point.kind !== 'multiplicador' && point.codMult != null
      ? [['Multiplicador', [point.codMult, point.nomeMult].filter(Boolean).join(' - ')]] : []),
    ['Responsável', point.responsavel],
  ].filter(row => row[1]);
  return (
    <section role="region" aria-label={`Detalhes de ${point.nome}`} data-partner-card={point.kind}
      className="mt-2 max-h-[calc(100dvh-14rem)] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-md shadow-slate-900/5">
      <div className="flex items-start gap-3 p-3">
        <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-base font-bold text-white shadow-sm" style={{ background: color }}>{badge}</span>
        <div className="min-w-0 flex-1">
          <p style={{ color }} className="text-[11px] font-semibold uppercase tracking-[0.08em]">{name}</p>
          <h3 className={`mt-0.5 text-base font-semibold leading-snug text-slate-900 ${minimized ? 'truncate' : 'break-words'}`} title={point.nome}>{point.nome}</h3>
          {!minimized && point.endereco && <p className="mt-1.5 flex items-start gap-1.5 text-[13px] leading-snug text-slate-600">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />{point.endereco}
          </p>}
        </div>
        <div className="flex shrink-0 gap-1">
          {model.area && <SupervisionOutlineButton hidden={model.areaHidden} onToggle={model.toggleArea} />}
          <button type="button" className={iconButton} onClick={() => setMinimized(!minimized)}
            aria-label={minimized ? 'Restaurar detalhes do parceiro' : 'Minimizar detalhes do parceiro'}>
            {minimized ? <Maximize2 size={14} /> : <Minus size={14} />}
          </button>
          <button type="button" className={iconButton} onClick={model.close} aria-label="Fechar detalhes do parceiro"><X size={14} /></button>
        </div>
      </div>
      {!minimized && <>
        <div className="border-t border-slate-100 px-3 py-2.5">
          <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
            <Network size={14} color={color} /> Vínculos comerciais
          </p>
          <dl className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-100 bg-slate-50/70">
            {rows.map(([label, value], i) => <div key={label} className="grid grid-cols-[auto_1fr] items-start gap-3 px-2.5 py-2"
              style={i === 0 ? { backgroundColor: color + '0d' } : undefined}>
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
              <dd className="break-words text-right text-[13px] font-medium leading-snug text-slate-700" style={i === 0 ? { color } : undefined}>
                {value}
              </dd>
            </div>)}
          </dl>
        </div>
        {agencies.length > 0 && <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/40">
          <MapStoreCounts storeCount={storeCount} activeStoreCount={activeStoreCount}
            activeStorePeriod={agencies[0].activeStorePeriod} />
          {onToggleFocus && <button type="button" onClick={onToggleFocus}
            title={focused ? 'Voltar à visão geral' : 'Aproximar lojas e agências vinculadas'}
            className="mr-3 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100">
            {focused ? <ZoomOut size={14} /> : <ZoomIn size={14} />}
            {focused ? 'Visão geral' : 'Ver pontos'}
          </button>}
        </div>}
        {hits.length > 1 && <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2 text-xs text-slate-600">
          <button type="button" className={iconButton} aria-label="Parceiro anterior" onClick={() => setIndex((index + hits.length - 1) % hits.length)}><ChevronLeft size={15} /></button>
          {index + 1} de {hits.length} neste ponto
          <button type="button" className={iconButton} aria-label="Próximo parceiro" onClick={() => setIndex((index + 1) % hits.length)}><ChevronRight size={15} /></button>
        </div>}
      </>}
    </section>
  );
}
