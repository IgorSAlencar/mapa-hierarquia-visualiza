import { useMemo, useState, type CSSProperties } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Search, CalendarDays } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { fetchPeerVacations, formatTeamDate, initials, LEVEL_LABEL, STATUS_LABEL, type TeamMember, type TeamEvent } from "@/lib/teamManagementApi";
import { absenceSegments, filterTeamMembers, type AbsenceSegment, type TeamScope } from "@/lib/teamManagementModel";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import "./TeamCalendar.css";
import { SelectField } from "@/components/ui/select-field";

const months = "Janeiro Fevereiro Março Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro".split(" ");
const weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const kinds = ["ferias", "afastado", "licenca"] as const;
const pad = (n: number) => String(n).padStart(2, "0");
const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
const dayCount = (start: string, end: string) => 1 + (Date.parse(end) - Date.parse(start)) / 86400000;
const duration = (n: number) => n === 1 ? "1 dia" : n + " dias";

type CalendarPeriod = Omit<AbsenceSegment, "employeeId">;
function monthBlocks(entries: CalendarPeriod[], year: number, month: number) {
  const first = year + "-" + pad(month + 1) + "-01";
  const last = first.slice(0, 8) + daysIn(year, month);
  return entries.filter(e => e.start <= last && e.end >= first).map(e => {
    const start = e.start < first ? first : e.start;
    const end = e.end > last ? last : e.end;
    return { ...e, day: Number(start.slice(-2)), days: dayCount(start, end) };
  });
}

function PeriodPicker({year, month, annual, onSelect}: {
  year: number; month: number; annual: boolean; onSelect: (period: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [years, setYears] = useState(annual);
  const [cursor, setCursor] = useState(year);
  const first = Math.max(1900, Math.min(9987, cursor - 5));
  const label = annual ? String(year) : months[month] + " " + year;
  const choose = (value: number) => {
    if (years && !annual) {
      setCursor(value);
      setYears(false);
      return;
    }
    onSelect(annual ? value * 12 + month : cursor * 12 + value);
    setOpen(false);
  };
  return <Popover open={open} onOpenChange={next => {
    if (next) { setCursor(year); setYears(annual); }
    setOpen(next);
  }}>
    <PopoverTrigger asChild>
      <button className="tc-period" aria-live="polite" title={annual ? "Escolher ano" : "Escolher mês e ano"}>
        {label}<ChevronDown size={15} aria-hidden="true"/>
      </button>
    </PopoverTrigger>
    <PopoverContent className="tc-tooltip tc-picker" aria-label="Escolher período" sideOffset={8} collisionPadding={12}>
      <div className="tc-picker-head">
        <button aria-label={years ? "Anos anteriores" : "Ano anterior"} disabled={years ? first === 1900 : cursor === 1900}
          onClick={() => setCursor(years ? first - 7 : cursor - 1)}><ChevronLeft size={16}/></button>
        {years ? <strong aria-live="polite">{first} – {first + 11}</strong> :
          <button onClick={() => setYears(true)} aria-label={"Escolher ano, " + cursor}>{cursor}<ChevronDown size={14}/></button>}
        <button aria-label={years ? "Próximos anos" : "Próximo ano"} disabled={years ? first === 9987 : cursor === 9998}
          onClick={() => setCursor(years ? first + 17 : cursor + 1)}><ChevronRight size={16}/></button>
      </div>
      <div className="tc-picker-grid">
        {months.map((name, i) => {
          const value = years ? first + i : i;
          return <button key={i} aria-label={years ? String(value) : name}
            aria-pressed={years ? value === cursor : cursor === year && i === month}
            onClick={() => choose(value)}>{years ? value : name.slice(0, 3)}</button>;
        })}
      </div>
    </PopoverContent>
  </Popover>;
}

interface Props {
  scope: TeamScope;
  onScope?: (scope: TeamScope) => void;
  members: TeamMember[];
  events: TeamEvent[];
  today: string;
  onSelect: (id: string) => void;
  stale: boolean;
}

export default function TeamCalendar({ members, scope, onScope, events, today, onSelect, stale }: Props) {
  const current = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;
  const [period, setPeriod] = useState(current);
  const [annual, setAnnual] = useState(false);
  const [search, setSearch] = useState("");
  const [level, setLevel] = useState("all");
  const [kind, setKind] = useState("all");
  const regions = useMemo(() => {
    const areas = new Map<number, string>();
    const teams = new Map<string, { area: number; coordination: number; label: string; group?: string }>();
    for (const m of members) {
      if (!m.areaKey) continue;
      areas.set(m.areaKey, m.areaLabel);
      if (!m.coordinationKey || (scope.area && scope.area !== m.areaKey)) continue;
      teams.set(`${m.areaKey}-${m.coordinationKey}`, {
        area: m.areaKey, coordination: m.coordinationKey, label: m.coordinationLabel,
        group: scope.area ? undefined : m.areaLabel,
      });
    }
    const order = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true });
    return {
      areas: [...areas].map(([value, label]) => ({ value, label })).sort((a,b) => order(a.label,b.label)),
      teams,
      options: [...teams].map(([value, {label, group}]) => ({ value, label, group }))
        .sort((a,b) => order(a.group ?? "", b.group ?? "") || order(a.label,b.label)),
    };
  }, [members, scope.area]);
  const year = Math.floor(period / 12);
  const month = period % 12;
  const { user } = useAuth();
  const individual = !user.isAdmin && user.role === "supervisor";
  const peers = useQuery({
    queryKey: ["peer-vacations", user.funcional, year, members.map(m => m.id)],
    queryFn: ({signal}) => fetchPeerVacations(year, signal),
    enabled: individual && members.length > 0,
    refetchInterval: individual ? 60_000 : false,
    retry: 1,
  });
  const step = annual ? 12 : 1;
  const columns = annual ? 12 : daysIn(year, month);
  const indices = Array.from({ length: columns }, (_, index) => index);
  const byPerson = useMemo(() => {
    const map = new Map<number, AbsenceSegment[]>();
    for (const e of absenceSegments(events, year)) {
      if (kind !== "all" && kind !== "absent" && kind !== e.status) continue;
      if (!map.has(e.employeeId)) map.set(e.employeeId, []);
      map.get(e.employeeId)!.push(e);
    }
    return map;
  }, [events, year, kind]);
  const rows = useMemo(() => {
    const filtered = filterTeamMembers(members, { scope, view: "calendar", level, search, status: "all" });
    const people = [...new Map(filtered.map(m => [m.employeeId, m])).values()];
    const entries: { person: {name:string; label:string; id:string | null; employeeId?:number}; events:CalendarPeriod[] }[] =
      people.map(person => ({person, events: byPerson.get(person.employeeId) ?? []}));
    if (individual) {
      const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      for (const peer of peers.data ?? []) {
        if (!normalize(peer.name + " " + peer.label).includes(normalize(search.trim()))) continue;
        entries.push({
          person: {name:peer.name, label:peer.label, id:null},
          events: peer.periods.map(({start,end}) => ({
            eventId:start, status:"ferias", actualStart:start, actualEnd:end, indefinite:!end,
            start: start < year+"-01-01" ? year+"-01-01" : start,
            end: !end || end > year+"-12-31" ? year+"-12-31" : end,
          })),
        });
      }
    }
    return entries.map(({person, events}) => {
      const blocks = annual ? [] : monthBlocks(events, year, month);
      const days = annual ? events.reduce((n, e) => n + dayCount(e.start, e.end), 0)
        : blocks.reduce((n, b) => n + b.days, 0);
      return { person, events, blocks, days, own: person.employeeId === Number(user.funcional) };
    }).filter(row => kind === "all" || row.days > 0)
      .sort((a, b) => Number(!a.person.id) - Number(!b.person.id) || a.person.name.localeCompare(b.person.name, "pt-BR", { numeric: true }));
  }, [members, scope, level, search, byPerson, year, month, annual, kind, individual, peers.data, user.funcional]);
  const goMonth = (index: number) => { setPeriod(year * 12 + index); setAnnual(false); };
  const active = annual ? (Math.floor(current / 12) === year ? current % 12 : -1)
    : period === current ? Number(today.slice(-2)) - 1 : -1;
  const style = { "--cols": columns, "--cell": annual ? "58px" : "26px" } as CSSProperties;
  return <section className="tc" aria-label="Calendário da equipe">
    <header className="tc-heading">
      <div><span className="tm-eyebrow">PLANEJAMENTO DA EQUIPE</span>
        <h1>Calendário de ausências</h1></div>
      <div className="tc-switch">
        <button aria-pressed={!annual} onClick={() => setAnnual(false)}>Dias</button>
        <button aria-pressed={annual} onClick={() => setAnnual(true)}>Meses</button>
      </div>
    </header>
    {stale && <p role="alert">Atualização pendente. Exibindo os últimos dados disponíveis.</p>}
    <div className="tc-panel">
      <div className="tc-tools">
        <div className="tc-date">
          <button aria-label={annual ? "Ano anterior" : "Mês anterior"} disabled={period - step < 1900 * 12} onClick={() => setPeriod(period - step)}><ChevronLeft size={17}/></button>
          <PeriodPicker year={year} month={month} annual={annual} onSelect={setPeriod}/>
          <button aria-label={annual ? "Próximo ano" : "Próximo mês"} disabled={period + step >= 9999 * 12} onClick={() => setPeriod(period + step)}><ChevronRight size={17}/></button>
          <button onClick={() => setPeriod(current)}>Hoje</button>
        </div>
        <label><Search size={15}/><input type="search" placeholder="Buscar na equipe" aria-label="Buscar no calendário" value={search} onChange={e => setSearch(e.target.value)}/></label>
        {onScope && <div className="tc-filters">
          <SelectField className="tc-filter" accent="brand" aria-label="Região de gestão"
            value={scope.area ?? "all"} onValueChange={v => onScope(v === "all" ? {} : { area: Number(v) })}
            options={[{value:"all", label:"Todas as gestões"}, ...regions.areas]} />
          <SelectField className="tc-filter" accent="brand" aria-label="Região Comercial 3"
            value={scope.coordination ? `${scope.area}-${scope.coordination}` : "all"}
            onValueChange={value => {
              const team = regions.teams.get(value);
              onScope(team ? { area: team.area, coordination: team.coordination } : { area: scope.area });
            }}
            options={[{value:"all", label:"Todas as gerências"}, ...regions.options]} />
        <SelectField className="tc-filter" accent="brand" aria-label="Nível do gerente" value={level} onValueChange={setLevel}
          options={[{value:"all", label:"Todos os níveis"}, ...[5,4,3].map(value => ({value, label:LEVEL_LABEL[value]}))]} />
        <SelectField className="tc-filter" accent="brand" aria-label="Ausências no período" value={kind} onValueChange={setKind}
          options={[{value:"all", label:"Toda a equipe"}, {value:"absent", label:"Com ausência"},
            ...kinds.map(value => ({value, label:STATUS_LABEL[value]}))]} />
        </div>}
      </div>
      {individual && <div className="tc-peer-info" role="status">
        {peers.isError ? "Não foi possível atualizar as férias dos colegas." :
          peers.isFetching && !peers.data ? "Carregando férias da equipe…" :
          "Você pode consultar as férias dos colegas da sua coordenação e editar apenas a sua jornada."}
      </div>}
      <div className="tc-key">
        {kinds.map(k => <span key={k}><i className={k}/>{STATUS_LABEL[k]}</span>)}
        <span className="tc-info">{annual ? "Dias corridos por mês · Clique no mês para abrir" : "Dias corridos no mês · Fins de semana sombreados"}</span>
      </div>
      <div className="tc-scroll" key={annual ? year : "month" + period} tabIndex={0} aria-label="Períodos por gerente">
        <div className="tc-sheet" style={style}>
          <div className="tc-line tc-head">
            <div className="tc-id"><strong>Equipe ({rows.length})</strong><span>Dias</span></div>
            <div className="tc-track">{indices.map(i => {
              const weekday = new Date(Date.UTC(year, month, i + 1)).getUTCDay();
              return annual ? <button key={i} className={i === active ? "now" : ""} onClick={() => goMonth(i)} aria-label={"Abrir " + months[i]}>{months[i].slice(0, 3)}</button>
                : <div key={i} className={i === active ? "now" : ""}><small>{weekdays[weekday]}</small><b>{pad(i+1)}</b></div>;
            })}</div>
          </div>
          <div className="tc-bands" aria-hidden="true">{indices.map(i => <div key={i} className={i === active ? "now" :
            !annual && [0,6].includes(new Date(Date.UTC(year,month,i+1)).getUTCDay()) ? "weekend" : ""}/>)}</div>
          {rows.map(({ person, events, blocks, days, own }, index) => <div className={own ? "tc-line tc-own" : "tc-line"} key={person.id ?? "peer-" + index}>
            <button className="tc-id" disabled={!person.id} onClick={() => person.id && onSelect(person.id)} title={person.name + " · " + person.label}>
              <span className="tc-avatar">{initials(person.name)}</span>
              <span className="tc-name"><strong>{person.name}</strong><small>{own ? "Você · " : ""}{person.label}</small></span>
              <span className="tc-total">{days || "—"}</span>
            </button>
            <div className="tc-track">
              {annual ? indices.map(i => {
                const blocks = monthBlocks(events, year, i);
                const total = blocks.reduce((sum, b) => sum + b.days, 0);
                const description = blocks.map(b => STATUS_LABEL[b.status] + " · " + duration(b.days)).join(", ");
                return <button key={i} className="tc-month" title={description || (person.id ? "Sem ausência" : "Sem férias")} onClick={() => goMonth(i)}
                  aria-label={person.name + ", " + months[i] + ", " + duration(total)}>
                  {total > 0 && <><strong>{total}</strong><span>{blocks.map(b => <i className={b.status} style={{ flex: b.days }} key={b.eventId}/>)}</span></>}
                </button>;
              }) : blocks.map(b => {
                const range = formatTeamDate(b.actualStart) + (b.actualEnd ? " a " + formatTeamDate(b.actualEnd) : " · Sem data de término");
                return <Tooltip key={b.eventId} delayDuration={120}>
                  <TooltipTrigger asChild>
                    <button className={"tc-block " + b.status} style={{gridColumn: b.day + " / span " + b.days}}
                      aria-disabled={!person.id} onClick={() => person.id && onSelect(person.id)} aria-label={[person.name, STATUS_LABEL[b.status], range, duration(b.days) + " no mês"].join(", ")}>
                      {b.days >= 8 ? STATUS_LABEL[b.status] + " · " : ""}{b.days < 3 ? b.days : duration(b.days)}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent className="tc-tooltip"><strong>{person.name} · {STATUS_LABEL[b.status]}</strong>
                    <div>{range}</div><div>{duration(b.days)} no mês{b.actualEnd && " · " + duration(dayCount(b.actualStart,b.actualEnd)) + " no total"}</div>
                  </TooltipContent>
                </Tooltip>;
              })}
            </div>
          </div>)}
        </div>
        {!rows.length && <div className="tm-empty"><CalendarDays size={24}/>Nenhum gerente encontrado com esses filtros.</div>}
      </div>
    </div>
  </section>;
}
