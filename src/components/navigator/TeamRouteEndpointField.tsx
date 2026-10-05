import { useEffect, useId, useRef, useState } from 'react';
import { Building2, Check, ChevronDown, MapPin, Search, Store } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { fetchAgencyPoints, fetchRouteStorePoints, type SqlMapPoint } from '@/lib/mapDataApi';
import { fetchAddressSuggestions, fetchMunicipalitySuggestions } from '@/lib/mapboxGeocoding';
import { isStoreOpenForRoute } from '@/lib/routeStoreEligibility';
import type { TeamRouteEndpoint } from '@/lib/teamRoutePlanning';
import { cn } from '@/lib/utils';

type Kind = 'agency' | 'store' | 'municipality' | 'address' | 'radius';
export default function TeamRouteEndpointField({ label, value, radiusKm, chaveSupervisao, destination = false, disabled, onChange }: {
  label: string; value: TeamRouteEndpoint | null; radiusKm?: number | null; chaveSupervisao: number;
  destination?: boolean; disabled?: boolean; onChange: (value: TeamRouteEndpoint | null, radius?: number | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>('agency');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<TeamRouteEndpoint[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [active, setActive] = useState(0);
  const [agencies, setAgencies] = useState<SqlMapPoint[] | null>(null);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    let current = true;
    const controller = new AbortController();
    setItems([]); setError(''); setActive(0);
    if (kind === 'radius') { setBusy(false); return; }
    if (kind === 'agency') {
      if (!agencies) {
        setBusy(true);
        void fetchAgencyPoints({ hierarchy: { chaveSupervisao } }).then(points => {
          if (current) setAgencies(points);
        }).catch(() => { if (current) setError('Não foi possível buscar as agências deste gerente. Feche e tente novamente.'); })
          .finally(() => { if (current) setBusy(false); });
        return () => { current = false; };
      }
      const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      setItems(agencies.filter(a => normalize(`${a.codAg} ${a.nome} ${a.enderecoFormatado ?? ''}`).includes(normalize(query)))
        .slice(0, 40).map(a => ({ id: a.id, label: `${a.codAg ? `${a.codAg} · ` : ''}${a.nome}`, coordinates: a.lngLat, codAg: a.codAg ?? undefined })));
      setBusy(false); return;
    }
    if (query.trim().length < 3) { setBusy(false); return; }
    setBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const results: TeamRouteEndpoint[] = kind === 'store'
          ? (await fetchRouteStorePoints({ search: query, hierarchy: { chaveSupervisao }, limit: 20 })).filter(isStoreOpenForRoute)
            .map(p => ({ id: p.id, label: `${p.chaveLoja} · ${p.nome}`, coordinates: p.lngLat, storeKey: p.chaveLoja, codAg: p.codAg ?? undefined }))
          : (await (kind === 'municipality' ? fetchMunicipalitySuggestions : fetchAddressSuggestions)(query, controller.signal))
            .map(p => ({ id: p.id, label: p.label, coordinates: [p.longitude, p.latitude] }));
        if (current) setItems(results);
      } catch { if (current) setError('Não foi possível buscar locais. Tente novamente.'); }
      finally { if (current) setBusy(false); }
    }, 350);
    return () => { current = false; controller.abort(); window.clearTimeout(timer); };
  }, [agencies, chaveSupervisao, kind, open, query]);
  const choose = (item: TeamRouteEndpoint) => { onChange(item, null); setOpen(false); };
  const kinds: [Kind, string][] = destination
    ? [['agency', 'Agência'], ['municipality', 'Cidade'], ['address', 'Endereço'], ['radius', 'Raio']]
    : [['agency', 'Agência'], ['store', 'Loja'], ['address', 'Endereço']];
  return <Popover open={open} onOpenChange={next => { setOpen(next); if (next) setQuery(''); }}>
    <PopoverTrigger asChild><button type="button" disabled={disabled} aria-label={label}
      className={cn('team-routes__endpoint', (value || radiusKm) && 'team-routes__endpoint--filled')}>
      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">{value?.label ?? (radiusKm ? `Raio de ${radiusKm} km` : destination ? 'Escolher destino' : 'Escolher origem')}</span>
      <ChevronDown size={13} className="ml-auto shrink-0 text-slate-400" aria-hidden />
    </button></PopoverTrigger>
    <PopoverContent align="start" className="z-[70] w-[min(360px,calc(100vw-32px))] p-3" onOpenAutoFocus={event => { event.preventDefault(); input.current?.focus(); }}>
      <p className="mb-2 text-xs font-semibold text-slate-800">{label}</p>
      <div className="mb-3 flex gap-1" role="group" aria-label="Tipo de local">
        {kinds.map(([key, text]) => <button key={key} type="button" aria-pressed={kind === key}
          onClick={() => { setKind(key); setQuery(''); input.current?.focus(); }}
          className={cn('rounded-lg px-2.5 py-1.5 text-xs', kind === key ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-blue-50 hover:text-blue-700')}>{text}</button>)}
      </div>
      {kind === 'radius' ? <><p className="mb-3 text-xs text-slate-500">Oportunidades próximas à origem.</p><div className="grid grid-cols-3 gap-2">{[5, 10, 15, 20, 25, 30].map(km => <button type="button" key={km}
        className="rounded-lg border border-slate-200 p-2 text-sm hover:border-blue-600 hover:bg-blue-50" onClick={() => { onChange(null, km); setOpen(false); }}>{km} km</button>)}</div></>
        : <><div className="relative"><Search className="absolute left-2.5 top-3 h-4 w-4 text-slate-400" aria-hidden /><input ref={input}
          role="combobox" aria-label={`Buscar ${label.toLowerCase()}`} aria-expanded aria-controls={id} aria-autocomplete="list"
          aria-activedescendant={items[active] ? `${id}-${active}` : undefined} value={query} onChange={e => setQuery(e.target.value)}
          placeholder={kind === 'agency' ? 'Código ou nome da agência' : kind === 'store' ? 'Chave ou nome da loja' : kind === 'municipality' ? 'Nome da cidade' : 'Rua, número ou CEP'}
          className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-2 text-sm outline-none focus:border-blue-600"
          onKeyDown={event => {
            if (event.key === 'ArrowDown') { event.preventDefault(); setActive(index => Math.min(items.length - 1, index + 1)); }
            if (event.key === 'ArrowUp') { event.preventDefault(); setActive(index => Math.max(0, index - 1)); }
            if (event.key === 'Enter' && items[active]) { event.preventDefault(); choose(items[active]); }
          }} /></div>
        <div id={id} role="listbox" aria-label="Locais encontrados" className="mt-2 max-h-56 overflow-y-auto">
          {busy || error || !items.length ? <p role="status" className="p-3 text-xs text-slate-500">{busy ? 'Buscando locais…' : error || (kind !== 'agency' && query.length < 3 ? 'Digite pelo menos 3 caracteres.' : 'Nenhum local encontrado.')}</p>
            : items.map((item, index) => <button key={item.id} id={`${id}-${index}`} role="option" aria-selected={value?.id === item.id} type="button"
              onClick={() => choose(item)} onMouseEnter={() => setActive(index)}
              className={cn('flex w-full items-center gap-2 rounded-lg p-2.5 text-left text-xs text-slate-700', active === index && 'bg-blue-50')}>
              {kind === 'agency' ? <Building2 className="h-4 w-4 shrink-0 text-blue-700" /> : kind === 'store' ? <Store className="h-4 w-4 shrink-0 text-blue-700" /> : <MapPin className="h-4 w-4 shrink-0 text-blue-700" />}
              <span className="flex-1">{item.label}</span>{value?.id === item.id && <Check className="h-3 w-3" />}
            </button>)}
        </div></>}
      {(value || radiusKm) && <button type="button" onClick={() => { onChange(null, null); setOpen(false); }} className="mt-2 text-xs font-medium text-blue-700">Limpar seleção</button>}
    </PopoverContent>
  </Popover>;
}
