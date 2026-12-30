import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Search, ShieldCheck, UserMinus, UserPlus, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  addTeamAdmin, fetchTeamAdmins, initials, lookupTeamAdmin, removeTeamAdmin, type TeamAdmin,
} from "@/lib/teamManagementApi";

function AdminIdentity({ person }: { person: TeamAdmin }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="tm-avatar tm-avatar--small" aria-hidden>{initials(person.nome)}</span>
      <div className="min-w-0 flex-1 text-left text-sm [overflow-wrap:anywhere]">
        <strong className="font-semibold text-slate-800">{person.nome}</strong>
        <p className="mt-0.5 text-xs text-slate-500">{person.email || "E-mail não informado"}</p>
        <p className="mt-1 text-xs text-slate-600 sm:hidden">Funcional {person.funcional}</p>
      </div>
      <span className="hidden text-sm font-medium tabular-nums text-slate-600 sm:block">{person.funcional}</span>
    </div>
  );
}

export default function TeamAdminDialog({ actor, onClose, onJourney }: {
  actor: string;
  onClose: () => void;
  onJourney?: () => void;
}) {
  const client = useQueryClient();
  const listKey = ["team-admins", actor];
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<TeamAdmin | null>(null);
  const [code, setCode] = useState("");
  const [search, setSearch] = useState("");
  const admins = useQuery({
    queryKey: listKey, queryFn: ({signal}) => fetchTeamAdmins(signal), retry: false, gcTime: 0,
  });
  const lookup = useMutation({ mutationFn: lookupTeamAdmin, retry: false });
  const remove = useMutation({
    mutationFn: (person: TeamAdmin) => removeTeamAdmin(person.funcional),
    retry: false,
    onSuccess: (_, person) => {
      client.setQueryData<{ items: TeamAdmin[] }>(listKey, data =>
        data && { items: data.items.filter(item => item.funcional !== person.funcional) });
      toast.success(`Acesso administrativo de ${person.nome} removido.`);
      showList();
    },
    onSettled: () => client.invalidateQueries({queryKey: listKey}),
  });
  const save = useMutation({
    mutationFn: addTeamAdmin,
    retry: false,
    onSuccess: person => {
      toast.success(`${person.nome} recebeu acesso de administrador.`);
      setSearch("");
      showList();
    },
    onSettled: () => client.invalidateQueries({queryKey: listKey}),
  });
  function showList() {
    setAdding(false);
    setRemoving(null);
    remove.reset();
    setCode("");
    lookup.reset();
    save.reset();
  }
  const people = admins.data?.items ?? [];
  const term = search.trim().toLowerCase();
  const visible = people.filter(p => `${p.nome} ${p.funcional} ${p.email || ""}`.toLowerCase().includes(term));
  const busy = lookup.isPending || save.isPending;
  const candidate = lookup.data;
  const manual = lookup.isSuccess && candidate === null;
  return (
    <Dialog open onOpenChange={open => { if (!open && !save.isPending && !remove.isPending) onClose(); }}>
      <DialogContent className={`tm-detail tm-admin-panel${adding || removing ? "" : " tm-admin-panel--list"}`}>
        <DialogHeader className="tm-admin-header">
          <DialogTitle>
            {removing ? <UserMinus size={23} aria-hidden /> : <ShieldCheck size={23} aria-hidden />}
            {removing ? "Remover acesso de administrador?" : adding ? "Adicionar administrador" : "Administradores"}
          </DialogTitle>
          <DialogDescription>
            {removing ? "Confira a pessoa antes de remover o acesso." : adding
              ? "Consulte a funcional e confira os dados antes de conceder acesso." : "Gerencie o acesso administrativo ao Mapa Comercial."}
          </DialogDescription>
        </DialogHeader>
        {removing ? (
          <div className="tm-admin-form">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <AdminIdentity person={removing} />
            </div>
            <p className="text-sm leading-relaxed text-slate-600">
              As sessões administrativas desta pessoa serão encerradas. O cadastro e os vínculos da equipe serão preservados.
              No próximo login, o acesso dependerá de um vínculo ativo.
            </p>
            {remove.error && <p className="tm-error" role="alert">{remove.error.message}</p>}
            <div className="tm-dialog-actions">
              <button autoFocus type="button" className="tm-btn" onClick={showList} disabled={remove.isPending}>Cancelar</button>
              <button type="button" className="tm-btn tm-btn--primary" disabled={remove.isPending}
                onClick={() => remove.mutate(removing)}>
                {remove.isPending ? <Loader2 className="animate-spin" size={16} /> : <UserMinus size={16} />}
                Remover acesso
              </button>
            </div>
          </div>
        ) : adding ? (
          <form className="tm-admin-form" onSubmit={event => {
            event.preventDefault();
            if (!busy && !lookup.isSuccess) lookup.mutate(code.trim());
          }}>
            <div>
              <label className="mb-2 block text-sm font-semibold" htmlFor="admin-code">Código funcional</label>
              <div className="flex items-center gap-2">
                <input id="admin-code" autoFocus inputMode="numeric" autoComplete="off" placeholder="Digite a funcional"
                  required pattern="[0-9]{1,7}" title="Informe até 7 dígitos" disabled={busy}
                  value={code} onChange={event => {
                    setCode(event.target.value);
                    lookup.reset();
                    save.reset();
                  }} />
                {!lookup.isSuccess && <button type="submit" className="tm-btn tm-btn--primary" disabled={busy || !code.trim()}>
                  {lookup.isPending ? <Loader2 className="animate-spin" size={16} /> : <Search size={16} />}Consultar
                </button>}
              </div>
            </div>
            {lookup.isSuccess && <div className="tm-admin-expand">
              <div>
                {manual ? <fieldset disabled={busy} className="min-w-0">
                  <p role="status" className="rounded-lg bg-amber-50 px-3 py-2.5 text-[13px] leading-relaxed text-amber-900">
                    Funcional não encontrada no MESU. Preencha os dados para criar somente o acesso de administrador.
                  </p>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <label className="min-w-0 text-sm font-semibold">
                      <span className="mb-2 block">Nome completo</span>
                      <input name="nome" autoFocus required pattern=".*\S.*" maxLength={100} autoComplete="off"
                        placeholder="Nome do administrador" onChange={() => save.reset()} />
                    </label>
                    <label className="min-w-0 text-sm font-semibold">
                      <span className="mb-2 block">E-mail <span className="text-xs font-normal text-slate-500">(opcional)</span></span>
                      <input name="email" type="email" maxLength={100} autoComplete="off"
                        placeholder="nome@empresa.com" onChange={() => save.reset()} />
                    </label>
                  </div>
                </fieldset> : <AdminIdentity person={candidate} />}
                <p className="mt-4 border-t border-slate-200 pt-3 text-[13px] leading-relaxed text-slate-600">
                  No próximo login, esta pessoa terá acesso a toda a hierarquia e poderá cadastrar outros administradores.
                </p>
              </div>
            </div>}
            {(lookup.error || save.error) && <p className="tm-error" role="alert">{(lookup.error || save.error).message}</p>}
            <div className="tm-dialog-actions">
              <button className="tm-btn" type="button" onClick={showList} disabled={save.isPending}>Cancelar</button>
              {lookup.isSuccess && <button type="button" className="tm-btn tm-btn--primary" disabled={busy}
                onClick={event => {
                  const form = event.currentTarget.form;
                  if (!form?.reportValidity()) return;
                  const data = new FormData(form);
                  save.mutate({
                    funcional: code.trim(),
                    ...(manual && { manual: {
                      nome: String(data.get("nome")).trim(),
                      email: String(data.get("email")).trim() || null,
                    } }),
                  });
                }}>
                {save.isPending ? <Loader2 className="animate-spin" size={16} /> : <UserPlus size={16} />}Confirmar cadastro
              </button>}
            </div>
          </form>
        ) : <>
          <div className="tm-admin-tools">
            <label className="relative min-w-0 flex-1">
              <Search size={16} className="absolute left-3 top-3 text-slate-400" aria-hidden />
              <input type="search" aria-label="Buscar administrador" placeholder="Nome, funcional ou e-mail"
                value={search} onChange={event => setSearch(event.target.value)} />
            </label>
            <button type="button" className="tm-btn tm-btn--primary" onClick={() => setAdding(true)}>
              <UserPlus size={16} /> Adicionar administrador
            </button>
          </div>
          {admins.isPending ? <p role="status" className="p-6 text-sm">Carregando administradores…</p>
            : admins.isError ? <div className="tm-error mx-5 my-3" role="alert">
              {admins.error.message}
              <button className="tm-reload" onClick={() => void admins.refetch()}>Tentar novamente</button>
            </div> : <>
              <div className="tm-admin-scroll">
              <div className="tm-admin-labels">
                <span>{term ? `${visible.length} de ` : ""}{people.length} {people.length === 1 ? "administrador" : "administradores"}</span>
                <span className="tm-admin-email-label">E-mail</span>
                <span className="tm-admin-code-label">Funcional</span>
                <span className="tm-admin-access-label">Acesso</span>
              </div>
              <ul className="tm-admin-list" aria-label="Administradores cadastrados">
                {visible.map(person => <li key={person.funcional} className="tm-admin-row">
                  <span className="tm-avatar tm-avatar--small" aria-hidden>{initials(person.nome)}</span>
                  <strong className="text-sm font-semibold">{person.nome}</strong>
                  <span className="tm-admin-email">{person.email || "E-mail não informado"}</span>
                  <span className="tm-admin-code"><span>Funcional </span>{person.funcional}</span>
                  {Number(person.funcional) === Number(actor)
                    ? <span className="justify-self-end rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-[#b20d33]">Você</span>
                    : <button type="button" className="tm-admin-remove" aria-label={`Remover acesso de ${person.nome}`}
                        title={`Remover acesso de ${person.nome}`} onClick={() => setRemoving(person)}>
                        <UserMinus size={16} aria-hidden /><span>Remover</span>
                      </button>}
                </li>)}
                {!visible.length && <li className="text-center text-sm text-slate-500">Nenhum administrador encontrado.</li>}
              </ul>
              </div>
            </>}
          <div className="tm-dialog-actions">
            {onJourney && <button type="button" className="mr-auto inline-flex items-center gap-2 text-left text-[13px] font-semibold text-[#b20d33] hover:underline"
              onClick={onJourney}><UserRound className="shrink-0" size={16} />Minha jornada e agência sede</button>}
            <button type="button" className="tm-btn" onClick={onClose}>Fechar</button>
          </div>
        </>}
      </DialogContent>
    </Dialog>
  );
}
