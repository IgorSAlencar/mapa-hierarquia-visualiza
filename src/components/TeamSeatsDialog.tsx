import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, ChevronDown, MapPin, Search, Undo2, Clock3 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandInput, CommandItem, CommandList, CommandEmpty } from "@/components/ui/command";
import { SelectField } from "@/components/ui/select-field";
import { fetchTeamSeats, saveTeamSeats, initials, LEVEL_LABEL, type TeamMember, type TeamAgency } from "@/lib/teamManagementApi";
import "./TeamSeatsDialog.css";

const clean = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
function AgencyName({code,name}: {code:string|null; name:string|null}) {
  return <span className="tm-batch-agency">{[code, name].filter(Boolean).join(" - ") || "Não cadastrada"}</span>;
}

function AgencyPicker({ agencies, name, selected, onChoose }: {
  agencies:TeamAgency[]; name:string; selected?:TeamAgency; onChoose:(agency:TeamAgency)=>void;
}) {
  const [open,setOpen] = useState(false);
  const [term,setTerm] = useState("");
  const results = useMemo(() => {
    if (!open) return [];
    const text = clean(term);
    const exact = agencies.find(a => a.code === text || Number(a.code) === Number(text));
    const others = agencies.filter(a => a !== exact && clean(a.code + " " + a.name).includes(text));
    return exact ? [exact,...others] : others;
  },[agencies,term,open]);
  return <Popover open={open} onOpenChange={next => { setOpen(next); setTerm(""); }}>
    <PopoverTrigger asChild>
      <button className="tm-batch-trigger" aria-label={"Nova sede de " + name}>
        {selected ? <AgencyName {...selected}/> : "Selecionar agência"}<ChevronDown size={15}/>
      </button>
    </PopoverTrigger>
    <PopoverContent className="tm-batch-picker" align="end" collisionPadding={12}>
      <Command shouldFilter={false}>
        <CommandInput aria-label="Código ou nome da agência" placeholder="Código ou nome da agência" value={term} onValueChange={setTerm}/>
        <CommandList className="max-h-56">
          <CommandEmpty>Nenhuma agência encontrada.</CommandEmpty>
          {results.slice(0,50).map(a => <CommandItem key={a.code} value={a.code}
            onSelect={() => {onChoose(a); setOpen(false); setTerm("");}}><AgencyName {...a}/></CommandItem>)}
        </CommandList>
        {results.length > 50 && <small>50 de {results.length} agências · Digite para refinar</small>}
      </Command>
    </PopoverContent>
  </Popover>;
}

export default function TeamSeatsDialog({ members, onClose }: {members:TeamMember[];onClose:()=>void}) {
  const {user} = useAuth();
  const client = useQueryClient();
  const [search,setSearch] = useState("");
  const [level,setLevel] = useState("all");
  const [draft,setDraft] = useState<Record<string,TeamAgency>>({});
  const [mode,setMode] = useState<"edit"|"review"|"discard">("edit");
  const query = useQuery({
    queryKey:["team-seats",user.funcional,user.role,user.isAdmin],
    queryFn:({signal}) => fetchTeamSeats(signal),
    gcTime:0, refetchOnWindowFocus:false, refetchOnReconnect:false, retry:1,
  });
  const rows = useMemo(() => {
    const seats = new Map(query.data?.seats.map(s => [s.id.toLowerCase(),s]));
    return members.flatMap(member => {
      const seat = seats.get(member.id.toLowerCase());
      return seat ? [{member, seat}] : [];
    }).sort((a,b) => a.member.name.localeCompare(b.member.name,"pt-BR",{numeric:true}));
  },[query.data,members]);
  const changes = rows.filter(({member}) => draft[member.id]).map(({member,seat}) =>
    ({id:member.id,previous:seat.code,code:draft[member.id].code}));
  const visible = rows.filter(({member:m,seat}) => mode !== "edit" ? !!draft[m.id] :
    (level === "all" || String(m.level) === level) &&
    clean([m.name,m.employeeId,m.label,m.areaLabel,m.coordinationLabel,seat.code,seat.name].join(" ")).includes(clean(search)));
  const save = useMutation({
    mutationFn:saveTeamSeats,
    onSuccess:({updated}) => {
      for (const key of ["team-seat","territory-commercial-seats","territory-marker-details","pade-territories","territory-simulation"])
        void client.invalidateQueries({queryKey:[key]});
      toast.success(updated === 1 ? "Sede atualizada." : updated + " sedes atualizadas.");
      onClose();
    },
  });
  const close = () => {
    if (save.isPending) return;
    if (changes.length) setMode("discard");
    else onClose();
  };
  const choose = (id:string,agency?:TeamAgency) => {
    setDraft(previous => {
      const next = {...previous};
      if (agency) next[id] = agency;
      else delete next[id];
      return next;
    });
    save.reset();
  };
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="tm-batch">
      <DialogHeader className="tm-batch-header">
        <span className="tm-batch-icon"><MapPin size={22}/></span>
        <span className="tm-batch-step">{mode === "discard" ? "ALTERAÇÕES PENDENTES" : mode === "edit" ? "01 / 02  ·  SELEÇÃO" : "02 / 02  ·  CONFIRMAÇÃO"}</span>
        <DialogTitle>{mode === "edit" ? "Gerenciar sedes" : mode === "review" ? "Revisar alterações" : "Descartar alterações?"}</DialogTitle>
        <DialogDescription>{mode === "edit" ? "Selecione as novas agências. As sedes só mudam após sua confirmação." :
          mode === "review" ? "Ao confirmar, o sistema atualizará o código, o nome e as coordenadas de cada sede no mapa." :
          "As alterações abaixo ainda não foram salvas."}</DialogDescription>
      </DialogHeader>
      {query.isPending ? <p role="status">Carregando sedes…</p> : query.isError ? <p role="alert">{query.error.message}
        <button className="tm-btn" onClick={() => void query.refetch()}>Tentar novamente</button></p> : <>
        {mode === "edit" && <div className="tm-batch-filters">
          <label><Search size={16}/><input type="search" value={search} onChange={e=>setSearch(e.target.value)}
            aria-label="Filtrar gerentes e sedes" placeholder="Nome, funcional, região ou sede atual"/></label>
          <SelectField accent="brand" aria-label="Nível da equipe" value={level} onValueChange={setLevel}
            options={[{value:"all",label:"Todos os níveis"},...[5,4,3].filter(l=>rows.some(r=>r.member.level===l)).map(value=>({value,label:LEVEL_LABEL[value]}))]}/>
          <span>{visible.length} de {rows.length} gerentes</span>
        </div>}
        <div className="tm-batch-scroll" key={mode}>
          <table aria-label="Sedes da equipe">
            <thead><tr><th>Gerente</th><th>Sede atual</th><th>Nova sede</th></tr></thead>
            <tbody>{visible.map(({member:m,seat}) => {
              const next = draft[m.id];
              return <tr key={m.id} className={next ? "changed" : ""}>
                <td><div className="tm-batch-person"><span aria-hidden="true">{initials(m.name)}</span>
                  <div><strong>{m.name}</strong><small>{m.label}</small></div>
                </div></td>
                <td data-label="Sede atual"><div className="tm-batch-origin"><AgencyName {...seat}/>{next && <ArrowRight size={16} aria-hidden="true"/>}</div></td>
                <td data-label="Nova sede">{mode !== "edit" ? <AgencyName {...next}/> : <div className="tm-batch-choice">
                  <AgencyPicker agencies={query.data.agencies} name={m.name} selected={next}
                    onChoose={a=>choose(m.id,a.code===seat.code ? undefined : a)}/>
                  {next && <button aria-label={"Desfazer alteração de "+m.name} title="Desfazer" onClick={()=>choose(m.id)}><Undo2 size={16}/></button>}
                </div>}</td>
              </tr>;
            })}</tbody>
          </table>
          {!visible.length && <p>Nenhum gerente encontrado.</p>}
        </div>
        {save.isError && <p role="alert">{save.error.message}</p>}
        <footer>
          <span aria-live="polite" className="tm-batch-state"><Clock3 size={15}/>
            {save.isPending ? "Atualizando sedes…" : changes.length === 0 ? "Nenhuma alteração pendente" :
              changes.length === 1 ? "1 alteração pendente" : changes.length+" alterações pendentes"}
          </span>
          {mode === "edit" ? <>
            <button className="tm-btn" onClick={close}>Fechar</button>
            <button className="tm-btn tm-btn--primary" disabled={!changes.length} onClick={()=>setMode("review")}>Revisar alterações <ArrowRight size={15}/></button>
          </> : <>
            <button className="tm-btn" disabled={save.isPending} onClick={()=>setMode("edit")}>Voltar à edição</button>
            {mode === "discard" ? <button className="tm-btn tm-btn--primary" onClick={onClose}>Descartar</button> :
              <button className="tm-btn tm-btn--primary" disabled={save.isPending} onClick={()=>save.mutate(changes)}>
                <Check size={16}/>{save.isPending ? "Salvando…" : changes.length === 1 ? "Confirmar 1 alteração" : `Confirmar ${changes.length} alterações`}
              </button>}
          </>}
        </footer>
      </>}
    </DialogContent>
  </Dialog>;
}
