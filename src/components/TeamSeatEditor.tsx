import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, PencilLine } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { fetchTeamSeat, saveTeamSeat, type TeamAgency, type TeamMember } from "@/lib/teamManagementApi";

const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export default function TeamSeatEditor({ member }: { member: TeamMember }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const allowed = user.isAdmin || member.canManage || Number(user.funcional) === member.employeeId;
  const [editing, setEditing] = useState(false);
  const [search, setSearch] = useState("");
  const [choice, setChoice] = useState<TeamAgency | null>(null);
  const key = ["team-seat", user.funcional, user.isAdmin, member.id];
  const query = useQuery({
    queryKey: [...key, editing], enabled: allowed,
    queryFn: ({signal}) => fetchTeamSeat(member.id, editing, signal),
    retry: false, refetchOnWindowFocus: false, gcTime: 0,
  });
  const save = useMutation({
    mutationFn: ({ code, previous }: { code: string; previous: string | null }) => saveTeamSeat(member.id, code, previous),
    onSuccess: seat => {
      client.setQueryData([...key, false], { seat, agencies: [] });
      for (const name of ["territory-commercial-seats", "territory-marker-details", "pade-territories", "territory-simulation"]) {
        void client.invalidateQueries({queryKey: [name]});
      }
      setEditing(false);
      toast.success("Sede atualizada.");
    },
  });
  if (!allowed) return null;
  const seat = query.data?.seat;
  const term = normalize(search);
  const matches = (query.data?.agencies ?? []).filter(a =>
    normalize(a.name).includes(term) || a.code.includes(term) || Number(a.code) === Number(term));
  const exact = matches.find(a => Number(a.code) === Number(term));
  const options = exact ? [exact, ...matches.filter(a => a !== exact)] : matches;
  return <section className="tm-seat" aria-label="Sede do gerente">
    <div className="tm-seat-heading">
      <MapPin size={17} aria-hidden="true"/>
      <div><small>Agência sede</small><strong>{query.isPending ? "Carregando…" :
        query.isError ? "Sede indisponível" : seat?.code ? [seat.code, seat.name].filter(Boolean).join(" · ") : "Não cadastrada"}</strong></div>
      {!editing && seat && <button type="button" className="tm-btn" onClick={() => {
        setSearch(""); setChoice(null); save.reset(); setEditing(true);
      }}><PencilLine size={14}/>Alterar sede</button>}
    </div>
    {query.isError && <div role="alert">{query.error.message} <button type="button" className="tm-btn" onClick={() => void query.refetch()}>Tentar novamente</button></div>}
    {editing && <>
      {seat && <>
        <input type="search" autoFocus disabled={save.isPending} aria-label="Buscar agência sede"
          placeholder="Código ou nome da agência" value={search}
          onChange={event => {setSearch(event.target.value); setChoice(null); save.reset();}}/>
        <div className="tm-seat-options" key={search}>
          {options.slice(0, 40).map(a => <button type="button" key={a.code}
            disabled={save.isPending} aria-pressed={choice?.code === a.code}
            onClick={() => { setChoice(a); save.reset(); }}>
            <strong>{a.code}</strong> {a.name}
          </button>)}
          {!options.length && <p>Nenhuma agência encontrada.</p>}
          {options.length > 40 && <p>Mostrando 40 de {options.length}. Refine a busca.</p>}
        </div>
        {choice && <p>Nova sede de {member.name} · <strong>{choice.code} · {choice.name}</strong></p>}
      </>}
      {save.isError && <p className="tm-error" role="alert">{save.error.message}</p>}
      <div className="tm-seat-actions">
        <button type="button" className="tm-btn" disabled={save.isPending} onClick={() => setEditing(false)}>Cancelar</button>
        <button type="button" className="tm-btn tm-btn--primary" disabled={!choice || !seat || save.isPending}
          onClick={() => choice && seat && save.mutate({ code: choice.code, previous: seat.code })}>
          {save.isPending ? "Salvando…" : "Salvar sede"}
        </button>
      </div>
    </>}
  </section>;
}
