import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Download,
  Check,
  ChevronRight,
  CircleHelp,
  Clock3,
  History,
  LayoutDashboard,
  Loader2,
  MapPin,
  PencilLine,
  RefreshCw,
  Search,
  ShieldCheck,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  cancelSituation,
  fetchTeam,
  fetchTeamMember,
  fetchTeamReturnDate,
  fetchTeamExport,
  formatTeamDate,
  initials,
  LEVEL_LABEL,
  saveSituation,
  STATUS_LABEL,
  type SituationInput,
  type TeamMember,
  type TeamStatus,
  type TeamDetail,
  type TeamPage,
} from "@/lib/teamManagementApi";
import {
  filterTeamMembers,
  type TeamView,
  type TeamScope,
} from "@/lib/teamManagementModel";
import "./TeamManagement.css";
import HistoricalPeriodDatePicker from "@/components/navigator/HistoricalPeriodDatePicker";
import { Checkbox } from "@/components/ui/checkbox";

const STATUS_ICONS = {
  ativo: Activity,
  ferias: CalendarDays,
  afastado: ShieldCheck,
  licenca: Clock3,
};
type View = TeamView;
type Scope = TeamScope;
function StatusBadge({ status }: { status: TeamStatus }) {
  const Icon = STATUS_ICONS[status];
  return (
    <span className={`tm-status tm-status--${status}`}>
      <Icon size={13} aria-hidden />
      {STATUS_LABEL[status]}
    </span>
  );
}
function MemberDetail({
  memberId,
  onClose,
  onSaved,
}: {
  memberId: string;
  onClose: () => void;
  onSaved: (detail: TeamDetail) => void;
}) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["team-member", memberId],
    queryFn: ({ signal }) => fetchTeamMember(memberId, signal),
    staleTime: 0,
  });
  const detail = query.data;
  const member = detail?.member;
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [indefinite, setIndefinite] = useState(false);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [form, setForm] = useState<SituationInput>({
    status: "ativo",
    start: "",
    end: "",
    returnDate: "",
    notes: "",
  });
  const returnPreview = useQuery({
    queryKey: ["team-return-date", form.end],
    queryFn: ({ signal }) => fetchTeamReturnDate(form.end, signal),
    enabled:
      editing && form.status !== "ativo" && !indefinite && Boolean(form.end),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const setField = <K extends keyof SituationInput>(
    key: K,
    value: SituationInput[K],
  ) => setForm((current) => ({ ...current, [key]: value }));
  const beginEdit = () => {
    setForm({
      status: member.situation.status,
      start: member.situation.start || detail.date,
      end: member.situation.end || "",
      returnDate: "",
      notes: "",
    });
    setIndefinite(
      member.situation.status !== "ativo" &&
        Boolean(member.situation.start) &&
        !member.situation.end,
    );
    setFormError("");
    setEditing(true);
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.start || (form.status !== "ativo" && !indefinite && !form.end)) {
      setFormError("Informe o início e o fim ou marque Período indeterminado.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const next = await saveSituation(member, {
        ...form,
        returnDate: "",
        indefinite: form.status !== "ativo" && indefinite,
      });
      client.setQueryData(["team-member", memberId], next);
      onSaved(next);
      setEditing(false);
      toast.success(
        form.start > detail.date
          ? "Situação programada com sucesso."
          : "Situação atualizada com sucesso.",
      );
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Não foi possível salvar.",
      );
    } finally {
      setSaving(false);
    }
  };
  const days =
    form.start && form.end && form.end >= form.start
      ? Math.round((Date.parse(form.end) - Date.parse(form.start)) / 86400000) +
        1
      : null;
  const cancel = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const next = await cancelSituation(member, cancelling, reason);
      client.setQueryData(["team-member", memberId], next);
      onSaved(next);
      setCancelling(null);
      toast.success("Registro cancelado.");
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Não foi possível cancelar.",
      );
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogContent
        className="tm-detail"
        onEscapeKeyDown={(e) => {
          if (saving) e.preventDefault();
        }}
        onPointerDownOutside={(e) => {
          if (saving) e.preventDefault();
        }}
      >
        <DialogHeader>
          <span className="tm-eyebrow">ACOMPANHAMENTO INDIVIDUAL</span>
          <DialogTitle>
            {cancelling
              ? "Cancelar registro de situação"
              : editing
                ? "Atualizar situação"
                : "Jornada do funcionário"}
          </DialogTitle>
          <DialogDescription>
            Consulte a situação e acompanhe os períodos do funcionário.
          </DialogDescription>
        </DialogHeader>
        {query.isPending ? (
          <div className="tm-empty">
            <Loader2 className="animate-spin" />
            Carregando histórico…
          </div>
        ) : query.isError && !query.data ? (
          <div className="tm-empty" role="alert">
            <p>{query.error.message}</p>
            <button className="tm-btn" onClick={() => void query.refetch()}>
              Tentar novamente
            </button>
          </div>
        ) : (
          <>
            <div className="tm-person-card">
              <span className="tm-avatar">{initials(member.name)}</span>
              <div>
                <strong>{member.name}</strong>
                <span>
                  {LEVEL_LABEL[member.level]} · Funcional {member.employeeId}
                </span>
                <span>{member.label}</span>
              </div>
              <StatusBadge status={member.situation.status} />
            </div>
            {member.endedAt && (
              <div className="tm-info">
                <History size={16} />
                Vínculo encerrado em {formatTeamDate(member.endedAt)}.
              </div>
            )}
            {cancelling ? (
              <form className="tm-form" onSubmit={cancel}>
                <div className="tm-info">
                  <History size={16} />
                  <span>
                    O registro será desconsiderado no acompanhamento. Informe o
                    motivo do cancelamento.
                  </span>
                </div>
                <label>
                  Motivo do cancelamento <span>*</span>
                  <textarea
                    required
                    maxLength={1000}
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Explique por que este registro deve ser desconsiderado."
                  />
                </label>
                {formError && (
                  <div className="tm-error" role="alert">
                    {formError}
                    <button
                      type="button"
                      className="tm-reload"
                      onClick={() => void query.refetch()}
                    >
                      Recarregar histórico
                    </button>
                  </div>
                )}
                <div className="tm-dialog-actions">
                  <button
                    type="button"
                    className="tm-btn"
                    disabled={saving}
                    onClick={() => setCancelling(null)}
                  >
                    Voltar
                  </button>
                  <button
                    className="tm-btn tm-btn--primary"
                    disabled={saving || !reason.trim()}
                  >
                    {saving ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <X size={16} />
                    )}
                    Confirmar cancelamento
                  </button>
                </div>
              </form>
            ) : editing ? (
              <form onSubmit={save} className="tm-form">
                <label>
                  Situação <span>*</span>
                  <select
                    value={form.status}
                    onChange={(e) => {
                      if (e.target.value === "ativo") setIndefinite(false);
                      setForm((current) => ({
                        ...current,
                        status: e.target.value as TeamStatus,
                        end: "",
                        returnDate: "",
                      }));
                    }}
                  >
                    {Object.entries(STATUS_LABEL).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                {form.status !== "ativo" && (
                  <div className="tm-indefinite">
                    <Checkbox
                      id={`tm-indefinite-${memberId}`}
                      checked={indefinite}
                      disabled={saving}
                      aria-describedby={`tm-indefinite-help-${memberId}`}
                      className="border-[#CC092F]/40 data-[state=checked]:bg-[#CC092F] data-[state=checked]:text-white focus-visible:ring-[#CC092F]/30"
                      onCheckedChange={(checked) => {
                        setIndefinite(checked === true);
                        setFormError("");
                        setForm((current) => ({
                          ...current,
                          end: "",
                          returnDate: "",
                        }));
                      }}
                    />
                    <div>
                      <label htmlFor={`tm-indefinite-${memberId}`}>
                        Período indeterminado
                      </label>
                      <p id={`tm-indefinite-help-${memberId}`}>
                        Fim ainda não definido.
                      </p>
                    </div>
                  </div>
                )}
                <div
                  className={`tm-form-dates${indefinite || form.status === "ativo" ? " tm-form-dates--single" : ""}`}
                >
                  <HistoricalPeriodDatePicker
                    label={
                      form.status === "ativo" ? "Ativo a partir de" : "Início"
                    }
                    value={form.start}
                    onChange={(start) =>
                      setForm((current) => ({
                        ...current,
                        start,
                        ...(current.end && current.end < start
                          ? { end: "", returnDate: "" }
                          : {}),
                      }))
                    }
                    minDate="1900-01-01"
                    required
                    accent="red"
                    disabled={saving}
                  />
                  {form.status !== "ativo" && !indefinite && (
                    <HistoricalPeriodDatePicker
                      label="Fim"
                      value={form.end}
                      onChange={(end) => setField("end", end)}
                      minDate={form.start || "1900-01-01"}
                      required
                      clearable
                      accent="red"
                      align="end"
                      disabled={saving}
                    />
                  )}
                </div>
                {days && form.status !== "ativo" ? (
                  <div className="tm-info">
                    <CalendarDays size={16} />
                    <span>
                      {days} dia{days > 1 ? "s" : ""} no período
                      {!indefinite && form.end && (
                        <>
                          <br />
                          {returnPreview.isPending ? (
                            "Calculando retorno…"
                          ) : returnPreview.isError ? (
                            <span role="alert">
                              {returnPreview.error.message}
                            </span>
                          ) : (
                            `Retorno calculado: ${formatTeamDate(returnPreview.data?.returnDate)} · próximo dia útil`
                          )}
                        </>
                      )}
                    </span>
                  </div>
                ) : null}
                <label>
                  Observação <small>(opcional)</small>
                  <textarea
                    rows={3}
                    maxLength={1000}
                    placeholder="Inclua somente informações necessárias ao acompanhamento."
                    value={form.notes}
                    onChange={(e) => setField("notes", e.target.value)}
                  />
                </label>
                <p className="tm-form-help">
                  Selecione uma data futura para programar a situação.
                </p>
                {formError && (
                  <div className="tm-error" role="alert">
                    {formError}
                    <button
                      type="button"
                      className="tm-reload"
                      onClick={() => void query.refetch()}
                    >
                      Recarregar histórico
                    </button>
                  </div>
                )}
                <div className="tm-dialog-actions">
                  <button
                    className="tm-btn"
                    type="button"
                    disabled={saving}
                    onClick={() => setEditing(false)}
                  >
                    Cancelar
                  </button>
                  <button
                    className="tm-btn tm-btn--primary"
                    disabled={
                      saving ||
                      (form.status !== "ativo" &&
                        !indefinite &&
                        (!form.end ||
                          returnPreview.isPending ||
                          returnPreview.isError))
                    }
                    type="submit"
                  >
                    {saving ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <Check size={16} />
                    )}
                    Salvar situação
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="tm-detail-summary">
                  <div>
                    <span>Situação atual</span>
                    <strong>{STATUS_LABEL[member.situation.status]}</strong>
                  </div>
                  <div>
                    <span>Período</span>
                    <strong>
                      {member.situation.start
                        ? `${formatTeamDate(member.situation.start)}${member.situation.end ? ` → ${formatTeamDate(member.situation.end)}` : member.situation.status === "ativo" ? " · em atividade" : " · período indeterminado"}`
                        : "Sem ausência vigente"}
                    </strong>
                  </div>
                  <div>
                    <span>Retorno previsto</span>
                    <strong>
                      {member.situation.status !== "ativo" &&
                      !member.situation.returnDate
                        ? "A definir"
                        : formatTeamDate(member.situation.returnDate)}
                    </strong>
                  </div>
                </div>
                <div className="tm-section-heading">
                  <h3>Histórico de acompanhamento</h3>
                  <span>
                    {detail.events.length} registro
                    {detail.events.length !== 1 ? "s" : ""}
                  </span>
                </div>
                {detail.events.length === 0 ? (
                  <div className="tm-empty tm-empty--small">
                    <History size={24} />
                    <strong>A jornada começa aqui</strong>
                    <p>
                      Ainda não há atualizações de situação para este
                      funcionário.
                    </p>
                  </div>
                ) : (
                  <ol className="tm-timeline">
                    {detail.events.map((entry) => {
                      const phase = entry.cancelledAt
                        ? "Cancelado"
                        : entry.start > detail.date
                          ? "Programado"
                          : entry.end && entry.end < detail.date
                            ? "Período encerrado"
                            : "Registrado";
                      const Icon = STATUS_ICONS[entry.status];
                      return (
                        <li key={entry.id}>
                          <span
                            className={`tm-timeline-icon tm-status--${entry.status}`}
                          >
                            <Icon size={16} />
                          </span>
                          <div>
                            <div className="tm-timeline-title">
                              <strong>{STATUS_LABEL[entry.status]}</strong>
                              <span>{phase}</span>
                            </div>
                            <p>
                              {formatTeamDate(entry.start)}
                              {entry.end
                                ? ` a ${formatTeamDate(entry.end)}`
                                : entry.status === "ativo"
                                  ? " · em atividade"
                                  : " · período indeterminado"}
                              {entry.returnDate
                                ? ` · retorno ${formatTeamDate(entry.returnDate)}`
                                : ""}
                            </p>
                            {entry.notes && (
                              <blockquote>{entry.notes}</blockquote>
                            )}
                            <small>
                              {entry.authorName} · registrado em{" "}
                              {formatTeamDate(entry.recordedAt)} às{" "}
                              {new Date(entry.recordedAt).toLocaleTimeString(
                                "pt-BR",
                                { hour: "2-digit", minute: "2-digit" },
                              )}
                            </small>
                            {entry.cancelledAt ? (
                              <p className="tm-cancellation">
                                Cancelado por {entry.cancelledBy} em{" "}
                                {formatTeamDate(entry.cancelledAt)} ·{" "}
                                {entry.cancellationReason}
                              </p>
                            ) : (
                              member.canManage && (
                                <button
                                  className="tm-cancel-event"
                                  onClick={() => {
                                    setCancelling(entry.id);
                                    setReason("");
                                    setFormError("");
                                  }}
                                >
                                  Cancelar registro
                                </button>
                              )
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
                <div className="tm-dialog-actions">
                  <button className="tm-btn" onClick={onClose}>
                    Fechar
                  </button>
                  {member.canManage && (
                    <button
                      className="tm-btn tm-btn--primary"
                      onClick={beginEdit}
                    >
                      <PencilLine size={16} />
                      Atualizar situação
                    </button>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function TeamManagement() {
  const { user } = useAuth();
  const client = useQueryClient();
  const [view, setView] = useState<View>("overview");
  const [scope, setScope] = useState<Scope>({});
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [level, setLevel] = useState("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportYear, setExportYear] = useState(
    String(new Date().getFullYear()),
  );
  const [exportError, setExportError] = useState("");
  const former = view === "former";
  const query = useQuery({
    queryKey: ["team-management", user.funcional, former],
    queryFn: ({ signal }) => fetchTeam(former, signal),
    refetchOnWindowFocus: true,
    staleTime: 15000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
  const members = useMemo(
    () =>
      (query.data?.items ?? []).filter((m) =>
        former ? Boolean(m.endedAt) : !m.endedAt,
      ),
    [query.data, former],
  );
  const scoped = useMemo(
    () =>
      members.filter(
        (m) =>
          (!scope.area || m.areaKey === scope.area) &&
          (!scope.coordination || m.coordinationKey === scope.coordination) &&
          (!scope.region || m.regionKey === scope.region),
      ),
    [members, scope],
  );
  const people = useMemo(
    () => [...new Map(scoped.map((m) => [m.employeeId, m])).values()],
    [scoped],
  );
  const counts = useMemo(
    () => ({
      ativo: people.filter((m) => m.situation.status === "ativo").length,
      ferias: people.filter((m) => m.situation.status === "ferias").length,
      afastado: people.filter((m) => m.situation.status === "afastado").length,
      licenca: people.filter((m) => m.situation.status === "licenca").length,
    }),
    [people],
  );
  const filtered = useMemo(
    () => filterTeamMembers(scoped, { scope, status, level, view, search }),
    [scoped, scope, status, level, view, search],
  );
  const regions = useMemo(() => {
    const field = !scope.area
      ? "areaKey"
      : !scope.coordination
        ? "coordinationKey"
        : "regionKey";
    const labelField = !scope.area
      ? "areaLabel"
      : !scope.coordination
        ? "coordinationLabel"
        : "label";
    const groups = new Map<
      number,
      { key: number; label: string; people: Map<number, TeamMember> }
    >();
    if (scope.region) return [];
    for (const member of scoped) {
      const key = member[field];
      if (!key) continue;
      if (!groups.has(key))
        groups.set(key, { key, label: member[labelField], people: new Map() });
      groups.get(key).people.set(member.employeeId, member);
    }
    return [...groups.values()]
      .map((g) => ({
        ...g,
        total: g.people.size,
        absent: [...g.people.values()].filter(
          (m) => m.situation.status !== "ativo",
        ).length,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  }, [scoped, scope]);
  const areaLabel = members.find((m) => m.areaKey === scope.area)?.areaLabel;
  const coordinationLabel = members.find(
    (m) => m.coordinationKey === scope.coordination,
  )?.coordinationLabel;
  const regionLabel = members.find((m) => m.regionKey === scope.region)?.label;
  const totalPages = Math.max(1, Math.ceil(filtered.length / 12));
  const currentPage = Math.min(page, totalPages);
  const rows = filtered.slice((currentPage - 1) * 12, currentPage * 12);
  useEffect(() => {
    setPage(1);
  }, [search, status, level, scope, view]);
  const changeView = (next: View) => {
    setView(next);
    setStatus("all");
    setSearch("");
    setLevel("all");
  };
  const resetFilters = () => {
    setSearch("");
    setStatus("all");
    setLevel("all");
  };
  const onMemberSaved = (detail: TeamDetail) => {
    // Apply the committed response immediately; reconcile quietly in the background.
    client.setQueriesData<TeamPage>(
      { queryKey: ["team-management", user.funcional] },
      (old) =>
        old
          ? {
              ...old,
              items: old.items.map((member) =>
                member.id === detail.member.id
                  ? detail.member
                  : member.employeeId === detail.member.employeeId &&
                      !member.endedAt
                    ? {
                        ...member,
                        situation: detail.member.situation,
                        scheduled: detail.member.scheduled,
                        version: detail.member.version,
                      }
                    : member,
              ),
            }
          : old,
    );
    void client.invalidateQueries({
      queryKey: ["team-management", user.funcional],
    });
  };
  const exportExcel = async (event: React.FormEvent) => {
    event.preventDefault();
    setExportError("");
    const year = Number(exportYear);
    if (!Number.isInteger(year) || year < 1900 || year > 9998) {
      setExportError("Informe um ano entre 1900 e 9998.");
      return;
    }
    setExporting(true);
    try {
      const [data, exporter] = await Promise.all([
        fetchTeamExport(former),
        import("@/lib/teamManagementExcelExport"),
      ]);
      const selectedMembers = filterTeamMembers(data.items, {
        view,
        scope,
        status,
        level,
        search,
      });
      const employees = new Set(
        selectedMembers.map((member) => member.employeeId),
      );
      const assignments = new Set(selectedMembers.map((member) => member.id));
      await exporter.exportTeamToExcel({
        data,
        members: selectedMembers,
        events: data.events.filter(
          (e) =>
            employees.has(e.employeeId) &&
            (!former || assignments.has(e.assignmentId)),
        ),
        year,
        includeHierarchy: user.isAdmin,
        context: [
          regionLabel ||
            coordinationLabel ||
            areaLabel ||
            "Toda a minha hierarquia",
          status === "all" ? "" : STATUS_LABEL[status as TeamStatus],
          search ? `Busca: ${search}` : "",
          former ? "Vínculos anteriores" : "Vínculos atuais",
        ]
          .filter(Boolean)
          .join(" · "),
      });
      setExportOpen(false);
      toast.success("Arquivo Excel exportado.");
    } catch (error) {
      setExportError(
        error instanceof Error
          ? error.message
          : "Não foi possível exportar o arquivo.",
      );
    } finally {
      setExporting(false);
    }
  };
  return (
    <div className="tm-app">
      <aside className="tm-sidebar" aria-label="Navegação de gestão de equipe">
        <Link
          to="/equipe"
          className="tm-brand"
          onClick={() => {
            changeView("overview");
            setScope({});
          }}
        >
          <span className="tm-brand-icon">
            <Users size={23} />
          </span>
          <span>
            Gestão de Equipe<small>MAPA COMERCIAL</small>
          </span>
        </Link>
        <span className="tm-nav-label">ACOMPANHAMENTO</span>
        <nav>
          {(
            [
              { id: "overview", label: "Visão geral", icon: LayoutDashboard },
              { id: "team", label: "Minha equipe", icon: Users },
              {
                id: "absences",
                label: "Férias e ausências",
                icon: CalendarDays,
              },
              { id: "former", label: "Vínculos anteriores", icon: History },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              className={view === item.id ? "is-active" : ""}
              aria-current={view === item.id ? "page" : undefined}
              onClick={() => changeView(item.id)}
            >
              <item.icon size={18} />
              {item.label}
              {view === item.id && <span className="tm-nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="tm-sidebar-bottom">
          <Link to="/" className="tm-back">
            <ArrowLeft size={17} />
            Voltar ao mapa
          </Link>
          <div className="tm-account">
            <span className="tm-avatar tm-avatar--small">
              {initials(user.nome)}
            </span>
            <div>
              <strong>{user.nome}</strong>
              <small>
                {user.isAdmin
                  ? "Administrador"
                  : user.role === "gerente_area"
                    ? LEVEL_LABEL[5]
                    : user.role === "coordenador"
                      ? LEVEL_LABEL[4]
                      : LEVEL_LABEL[3]}
              </small>
            </div>
          </div>
        </div>
      </aside>
      <div className="tm-workspace">
        <header className="tm-topbar">
          <div>
            <Users size={16} />
            <span>Gestão de equipe</span>
            <ChevronRight size={13} />
            <strong>
              {view === "overview"
                ? "Visão geral"
                : view === "team"
                  ? "Minha equipe"
                  : view === "absences"
                    ? "Férias e ausências"
                    : "Vínculos anteriores"}
            </strong>
          </div>
          <span className="tm-access">
            <ShieldCheck size={14} />
            Acesso por hierarquia
          </span>
          <Link to="/" className="tm-mobile-back" aria-label="Voltar ao mapa">
            <ArrowLeft size={19} />
          </Link>
        </header>
        <main className="tm-main">
          <div className="tm-hero">
            <div>
              <span className="tm-eyebrow">PESSOAS & TERRITÓRIOS</span>
              <h1>
                {former
                  ? "Vínculos anteriores da equipe."
                  : view === "absences"
                    ? "Planeje a presença da sua equipe."
                    : "Sua equipe, de perto."}
              </h1>
              <p>
                {former
                  ? "Consulte funcionários que já passaram pelas regiões da sua hierarquia."
                  : "Acompanhe situações, organize ausências e cuide de cada jornada."}
              </p>
            </div>
            <div className="tm-reference">
              <span>DATA DE REFERÊNCIA</span>
              <strong>
                <CalendarDays size={15} />
                {query.data ? formatTeamDate(query.data.date) : "—"}
              </strong>
              <small>Horário de Brasília</small>
            </div>
          </div>
          <div className="tm-breadcrumb" aria-label="Filtro de hierarquia">
            <button onClick={() => setScope({})}>
              <Users size={14} />
              Toda a minha hierarquia
            </button>
            {scope.area && (
              <>
                <ChevronRight size={13} />
                <button onClick={() => setScope({ area: scope.area })}>
                  {areaLabel || `${LEVEL_LABEL[5]} ${scope.area}`}
                </button>
              </>
            )}
            {scope.coordination && (
              <>
                <ChevronRight size={13} />
                <button
                  onClick={() =>
                    setScope({
                      area: scope.area,
                      coordination: scope.coordination,
                    })
                  }
                >
                  {coordinationLabel ||
                    `${LEVEL_LABEL[4]} ${scope.coordination}`}
                </button>
              </>
            )}
            {scope.region && (
              <>
                <ChevronRight size={13} />
                <span>
                  {regionLabel || `${LEVEL_LABEL[3]} ${scope.region}`}
                </span>
              </>
            )}
          </div>
          {query.isPending ? (
            <div className="tm-loading" role="status">
              <Loader2 className="animate-spin" size={25} />
              <strong>Reunindo a sua equipe…</strong>
              <span>
                Consultando a hierarquia comercial e os registros de situação.
              </span>
            </div>
          ) : query.isError && !query.data ? (
            <div className="tm-empty tm-load-error" role="alert">
              <CircleHelp size={32} />
              <h2>Não foi possível carregar a equipe</h2>
              <p>{query.error.message}</p>
              <button
                className="tm-btn tm-btn--primary"
                onClick={() => void query.refetch()}
              >
                <RefreshCw size={16} />
                Tentar novamente
              </button>
            </div>
          ) : (
            <>
              <section
                className="tm-metrics"
                aria-label={
                  former
                    ? "Situações registradas dos antigos vínculos"
                    : "Situações da equipe hoje"
                }
              >
                <button
                  className={`tm-metric tm-metric--total ${status === "all" ? "is-selected" : ""}`}
                  onClick={() => setStatus("all")}
                  aria-pressed={status === "all"}
                >
                  <span className="tm-metric-label">
                    {former ? "Pessoas no histórico" : "Pessoas na equipe"}
                    <Users size={18} />
                  </span>
                  <strong>
                    {people.length}
                    <small>
                      {former
                        ? "com vínculo encerrado"
                        : "na hierarquia selecionada"}
                    </small>
                  </strong>
                  <span className="tm-metric-foot">
                    {scoped.length}{" "}
                    {scoped.length === 1
                      ? former
                        ? "vínculo anterior"
                        : "vínculo atual"
                      : former
                        ? "vínculos anteriores"
                        : "vínculos atuais"}
                    <ArrowUpRight size={14} />
                  </span>
                </button>
                {(Object.keys(STATUS_LABEL) as TeamStatus[]).map((key) => {
                  const Icon = STATUS_ICONS[key];
                  return (
                    <button
                      key={key}
                      className={`tm-metric tm-metric--${key} ${status === key ? "is-selected" : ""}`}
                      aria-pressed={status === key}
                      onClick={() => setStatus(status === key ? "all" : key)}
                    >
                      <span className="tm-metric-label">
                        {key === "ativo"
                          ? "Ativos"
                          : key === "afastado"
                            ? "Afastados"
                            : key === "licenca"
                              ? "Em licença"
                              : "Em férias"}
                        <Icon size={18} />
                      </span>
                      <strong>
                        {counts[key]}
                        <small>
                          {people.length
                            ? Math.round((counts[key] / people.length) * 100)
                            : 0}
                          % da equipe
                        </small>
                      </strong>
                      <span className="tm-metric-track">
                        <span
                          style={{
                            width: `${people.length ? (counts[key] / people.length) * 100 : 0}%`,
                          }}
                        />
                      </span>
                    </button>
                  );
                })}
              </section>
              {former && (
                <div className="tm-info">
                  <History size={16} />
                  <span>
                    As situações refletem os registros disponíveis. Vínculos
                    encerrados não representam funcionários ativos na região.
                  </span>
                </div>
              )}
              {view === "overview" && regions.length > 0 && (
                <section
                  className="tm-territories"
                  aria-label="Explorar hierarquia"
                >
                  <div className="tm-section-heading">
                    <div>
                      <h2>
                        Um olhar por{" "}
                        {scope.coordination
                          ? LEVEL_LABEL[3]
                          : scope.area
                            ? LEVEL_LABEL[4]
                            : LEVEL_LABEL[5]}
                      </h2>
                      <p>Clique para aprofundar o acompanhamento.</p>
                    </div>
                    <span>
                      {regions.length}{" "}
                      {scope.coordination
                        ? LEVEL_LABEL[3]
                        : scope.area
                          ? LEVEL_LABEL[4]
                          : LEVEL_LABEL[5]}
                    </span>
                  </div>
                  <div className="tm-region-grid">
                    {regions.map((region) => (
                      <button
                        key={region.key}
                        className="tm-region"
                        onClick={() => {
                          setScope((current) =>
                            !current.area
                              ? { area: region.key }
                              : !current.coordination
                                ? { ...current, coordination: region.key }
                                : { ...current, region: region.key },
                          );
                          resetFilters();
                        }}
                      >
                        <span className="tm-region-title">
                          <MapPin size={16} />
                          <strong>{region.label}</strong>
                          <ArrowUpRight size={16} />
                        </span>
                        <div>
                          <span>
                            <strong>{region.total}</strong> pessoa
                            {region.total !== 1 ? "s" : ""}
                          </span>
                          <span
                            className={
                              region.absent
                                ? "tm-region-absent"
                                : "tm-region-ok"
                            }
                          >
                            {region.absent
                              ? `${region.absent} em ausência`
                              : "Equipe ativa"}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}
              <section
                className="tm-team-section"
                aria-label="Gerentes da equipe"
              >
                <div className="tm-section-heading">
                  <div>
                    <h2>
                      {former
                        ? "Histórico de vínculos"
                        : view === "absences"
                          ? "Ausências e programações"
                          : "Gerentes da equipe"}
                      <span className="tm-count">{filtered.length}</span>
                    </h2>
                    <p>
                      {former
                        ? "Consulte a jornada de quem já esteve na sua hierarquia."
                        : "Situação atual e próximos períodos de cada funcionário."}
                    </p>
                  </div>
                  <button
                    className="tm-btn tm-export"
                    disabled={exporting || filtered.length === 0}
                    onClick={() => {
                      setExportError("");
                      setExportYear(
                        query.data?.date.slice(0, 4) ||
                          String(new Date().getFullYear()),
                      );
                      setExportOpen(true);
                    }}
                  >
                    <Download size={15} />
                    Exportar Excel
                  </button>
                </div>
                <div className="tm-filters">
                  <label className="tm-search">
                    <Search size={17} />
                    <input
                      type="search"
                      aria-label="Buscar funcionário, funcional ou região"
                      placeholder="Buscar nome, funcional ou região…"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </label>
                  <select
                    aria-label="Filtrar por situação"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    <option value="all">Todas as situações</option>
                    {Object.entries(STATUS_LABEL).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Filtrar por cargo"
                    value={level}
                    onChange={(e) => setLevel(e.target.value)}
                  >
                    <option value="all">Todos os cargos</option>
                    {Object.entries(LEVEL_LABEL).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                  {(search || status !== "all" || level !== "all") && (
                    <button className="tm-clear" onClick={resetFilters}>
                      <X size={14} />
                      Limpar
                    </button>
                  )}
                </div>
                <div className="tm-table-scroll">
                  <table className="tm-table">
                    <thead>
                      <tr>
                        <th>Funcionário</th>
                        <th>Região</th>
                        {user.isAdmin && <th>Hierarquia superior</th>}
                        <th>Situação</th>
                        <th>Período / programação</th>
                        <th>Retorno</th>
                        <th>
                          <span className="sr-only">Acompanhamento</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((member) => (
                        <tr key={member.id}>
                          <td className="tm-cell-person">
                            <button
                              className="tm-person-button"
                              onClick={() => setSelected(member.id)}
                            >
                              <span
                                className={`tm-avatar tm-avatar--level${member.level}`}
                              >
                                {initials(member.name)}
                              </span>
                              <span>
                                <strong>{member.name}</strong>
                                <small>
                                  {LEVEL_LABEL[member.level]} ·{" "}
                                  {member.employeeId}
                                </small>
                              </span>
                            </button>
                          </td>
                          <td className="tm-cell-territory">
                            <strong className="tm-cell-region">
                              {member.label}
                            </strong>
                            <small>
                              {member.level === 3
                                ? member.coordinationLabel
                                : member.areaLabel}
                            </small>
                            {member.endedAt && (
                              <small>
                                Vínculo encerrado ·{" "}
                                {formatTeamDate(member.endedAt)}
                              </small>
                            )}
                          </td>
                          {user.isAdmin && (
                            <td className="tm-cell-superiors">
                              {member.superiors?.length ? (
                                member.superiors.map((superior) => (
                                  <div
                                    key={`${superior.level}:${superior.employeeId}`}
                                  >
                                    <small>{LEVEL_LABEL[superior.level]}</small>
                                    <strong>
                                      {superior.name ||
                                        `Funcional ${superior.employeeId}`}
                                    </strong>
                                    <span>{superior.region}</span>
                                  </div>
                                ))
                              ) : (
                                <span className="tm-muted">—</span>
                              )}
                            </td>
                          )}
                          <td className="tm-cell-status">
                            <StatusBadge status={member.situation.status} />
                          </td>
                          <td className="tm-cell-period">
                            {member.situation.start ? (
                              <>
                                <span>
                                  {formatTeamDate(member.situation.start)}
                                  {member.situation.end
                                    ? ` a ${formatTeamDate(member.situation.end)}`
                                    : member.situation.status !== "ativo"
                                      ? " · período indeterminado"
                                      : ""}
                                </span>
                                {member.situation.notes && (
                                  <small
                                    className="tm-note"
                                    title={member.situation.notes}
                                  >
                                    {member.situation.notes}
                                  </small>
                                )}
                              </>
                            ) : (
                              <span className="tm-muted">
                                Sem ausência vigente
                              </span>
                            )}
                            {member.scheduled.length > 0 && (
                              <button
                                className="tm-scheduled"
                                onClick={() => setSelected(member.id)}
                              >
                                <CalendarDays size={12} />
                                {
                                  STATUS_LABEL[
                                    member.scheduled[
                                      member.scheduled.length - 1
                                    ].status
                                  ]
                                }{" "}
                                em{" "}
                                {formatTeamDate(
                                  member.scheduled[member.scheduled.length - 1]
                                    .start,
                                )}
                                {member.scheduled.length > 1
                                  ? ` +${member.scheduled.length - 1}`
                                  : ""}
                              </button>
                            )}
                          </td>
                          <td className="tm-cell-return">
                            <span>
                              {member.situation.status !== "ativo" &&
                              !member.situation.returnDate
                                ? "A definir"
                                : formatTeamDate(member.situation.returnDate)}
                            </span>
                            {member.situation.returnDate && (
                              <small>previsto</small>
                            )}
                          </td>
                          <td className="tm-cell-actions">
                            <button
                              className="tm-row-action"
                              aria-label={`Acompanhar ${member.name}`}
                              onClick={() => setSelected(member.id)}
                            >
                              <span>Acompanhar</span>
                              <ChevronRight size={16} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {rows.length === 0 && (
                  <div className="tm-empty">
                    <Users size={30} />
                    <strong>
                      {members.length === 0
                        ? former
                          ? "Nenhum vínculo anterior registrado"
                          : "Nenhum funcionário vinculado"
                        : "Nenhum funcionário encontrado"}
                    </strong>
                    <p>
                      {members.length === 0
                        ? former
                          ? "Nenhum vínculo encerrado encontrado nesta hierarquia."
                          : "Não há funcionários disponíveis na sua hierarquia comercial."
                        : "Ajuste os filtros ou escolha outra região para continuar."}
                    </p>
                    {members.length > 0 && (
                      <button
                        className="tm-btn"
                        onClick={() => {
                          resetFilters();
                          setScope({});
                        }}
                      >
                        Limpar seleção
                      </button>
                    )}
                  </div>
                )}
                <div className="tm-table-footer">
                  <span>
                    {filtered.length
                      ? `${(currentPage - 1) * 12 + 1}–${Math.min(currentPage * 12, filtered.length)} de ${filtered.length}`
                      : "0"}{" "}
                    vínculo{filtered.length !== 1 ? "s" : ""}
                    <small>
                      {" "}
                      · {new Set(filtered.map((m) => m.employeeId)).size} pessoa
                      {new Set(filtered.map((m) => m.employeeId)).size !== 1
                        ? "s"
                        : ""}
                    </small>
                  </span>
                  <div>
                    <button
                      aria-label="Página anterior"
                      disabled={currentPage === 1}
                      onClick={() => setPage((current) => current - 1)}
                    >
                      <ArrowLeft size={15} />
                    </button>
                    <span>
                      {currentPage} / {totalPages}
                    </span>
                    <button
                      aria-label="Próxima página"
                      disabled={currentPage >= totalPages}
                      onClick={() => setPage((current) => current + 1)}
                    >
                      <ArrowRight size={15} />
                    </button>
                  </div>
                </div>
              </section>
              <footer className="tm-footnote">
                <ShieldCheck size={14} />
                <span>
                  {former
                    ? "Vínculos encerrados na hierarquia selecionada."
                    : "Exibição limitada à sua hierarquia. Atualizações disponíveis para os subordinados autorizados."}
                </span>
                <span aria-live="polite">
                  {query.isRefetchError
                    ? "Sincronização pendente. Nova tentativa automática."
                    : "Fonte: estrutura comercial existente"}
                </span>
              </footer>
            </>
          )}
        </main>
      </div>
      {selected && (
        <MemberDetail
          key={selected}
          memberId={selected}
          onClose={() => setSelected(null)}
          onSaved={onMemberSaved}
        />
      )}
      <Dialog
        open={exportOpen}
        onOpenChange={(open) => {
          if (!exporting) setExportOpen(open);
        }}
      >
        <DialogContent className="tm-detail tm-export-dialog">
          <DialogHeader>
            <DialogTitle>Exportar gestão da equipe</DialogTitle>
            <DialogDescription>
              A tabela considera todos os resultados dos filtros, incluindo as
              outras páginas.
            </DialogDescription>
          </DialogHeader>
          <form className="tm-form" onSubmit={exportExcel}>
            <label>
              Ano do calendário de férias
              <input
                type="number"
                required
                min="1900"
                max="9998"
                step="1"
                value={exportYear}
                disabled={exporting}
                onChange={(event) => setExportYear(event.target.value)}
              />
            </label>
            <div className="tm-export-contents">
              <strong>O arquivo inclui</strong>
              <p>Calendário de férias com blocos por pessoa e período.</p>
              <p>Equipe filtrada com situações, datas e regiões.</p>
              <p>Registros de situação e programações.</p>
            </div>
            {exportError && (
              <p className="tm-error" role="alert">
                {exportError}
              </p>
            )}
            <div className="tm-dialog-actions">
              <button
                type="button"
                className="tm-btn"
                disabled={exporting}
                onClick={() => setExportOpen(false)}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="tm-btn tm-btn--primary"
                disabled={exporting}
              >
                {exporting ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Download size={16} />
                )}
                {exporting ? "Gerando arquivo…" : "Baixar Excel"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
