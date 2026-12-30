import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { SelectField } from "@/components/ui/select-field";
import TeamCalendar from "@/components/TeamCalendar";
import TeamSeatEditor from "@/components/TeamSeatEditor";
import TeamAdminDialog from "@/components/TeamAdminDialog";
import TeamSeatsDialog from "@/components/TeamSeatsDialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CalendarRange,
  ContactRound,
  Download,
  Check,
  ChevronRight,
  CircleHelp,
  Clock3,
  History,
  LayoutDashboard,
  Loader2,
  Mail,
  MapPin,
  Network,
  Phone,
  PanelLeftClose,
  PanelLeftOpen,
  PencilLine,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  UserRound,
  Users,
  Trash2,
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
  deleteSituation,
  fetchTeam,
  fetchTeamMember,
  fetchTeamReturnDate,
  fetchTeamVacationPeriod,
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
import { TeamContentSkeleton } from "./TeamManagementSkeleton";
import HistoricalPeriodDatePicker from "@/components/navigator/HistoricalPeriodDatePicker";
import { Checkbox } from "@/components/ui/checkbox";
import TeamOrganogram from "@/components/TeamOrganogram";
import type { TeamHierarchyFocus } from "@/lib/teamManagementHierarchy";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const STATUS_ICONS = {
  ativo: Activity,
  ferias: CalendarDays,
  afastado: ShieldCheck,
  licenca: Clock3,
};
type View = TeamView;
const statusOptions = Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label }));
const levelOptions = Object.entries(LEVEL_LABEL).map(([value, label]) => ({ value, label }));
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
function JourneyProfile({ detail, compact = false }: { detail: TeamDetail; compact?: boolean }) {
  const { member, profile } = detail;
  return (
    <section className="tm-journey-profile" aria-label="Dados do funcionário">
      <div className="tm-person-card">
        <span className="tm-avatar" aria-hidden>{initials(member.name)}</span>
        <div>
          <strong>{member.name}</strong>
          <span>{LEVEL_LABEL[member.level]} · Funcional {member.employeeId}</span>
          <span>{member.label}</span>
        </div>
      </div>
      {member.endedAt && (
        <div className="tm-info">
          <History size={16} />
          Vínculo encerrado em {formatTeamDate(member.endedAt)}.
        </div>
      )}
      {!compact && <>
        <dl className="tm-journey-dates">
          <div><dt>Admissão</dt><dd>{formatTeamDate(profile?.admissionDate)}</dd></div>
          <div><dt>Início no departamento</dt><dd>{formatTeamDate(profile?.departmentStartDate)}</dd></div>
        </dl>
        <dl className="tm-journey-contact">
          <div>
            <dt><Mail aria-hidden size={16} />E-mail</dt>
            <dd>{profile?.email || "-"}</dd>
          </div>
          <div>
            <dt><Phone aria-hidden size={16} />Celular</dt>
            <dd>{profile?.mobilePhone || "-"}</dd>
          </div>
          <div>
            <dt><MapPin aria-hidden size={16} />Endereço</dt>
            <dd>{profile?.employeeAddress || "-"}</dd>
          </div>
        </dl>
        {!member.endedAt && <TeamSeatEditor member={member} />}
      </>}
    </section>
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
  const { user } = useAuth();
  const memberKey = ["team-member", user.funcional, user.role, memberId];
  const titleRef = useRef<HTMLHeadingElement>(null);
  const query = useQuery({
    queryKey: memberKey,
    queryFn: ({ signal }) => fetchTeamMember(memberId, signal),
    staleTime: 0,
    gcTime: 0,
  });
  const detail = query.data;
  const member = detail?.member;
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [indefinite, setIndefinite] = useState(false);
  const [periodMode, setPeriodMode] = useState<"date" | "calendarDays">("date");
  const [duration, setDuration] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [form, setForm] = useState<SituationInput>({
    status: "ativo",
    start: "",
    end: "",
    returnDate: "",
    notes: "",
  });
  const byCalendarDays = form.status === "ferias" && !indefinite && periodMode === "calendarDays";
  const durationNumber = Number(duration);
  const durationValid = /^\d+$/.test(duration) && durationNumber >= 1 && durationNumber <= 365;
  const vacationPreview = useQuery({
    queryKey: ["team-vacation-period", "calendar-days", form.start, durationNumber],
    queryFn: ({ signal }) => fetchTeamVacationPeriod(form.start, durationNumber, signal),
    enabled: editing && byCalendarDays && Boolean(form.start) && durationValid,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const periodEnd = byCalendarDays ? vacationPreview.data?.end || "" : form.end;
  const returnPreview = useQuery({
    queryKey: ["team-return-date", form.end],
    queryFn: ({ signal }) => fetchTeamReturnDate(form.end, signal),
    enabled:
      editing && form.status !== "ativo" && !indefinite && !byCalendarDays && Boolean(form.end),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const setField = <K extends keyof SituationInput>(
    key: K,
    value: SituationInput[K],
  ) => setForm((current) => ({ ...current, [key]: value }));
  const beginEdit = () => {
    setPeriodMode("date");
    setDuration("");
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
    if (byCalendarDays && (!durationValid || !vacationPreview.isSuccess)) {
      setFormError("Informe os dias corridos e aguarde o cálculo do período.");
      return;
    }
    if (!form.start || (form.status !== "ativo" && !indefinite && !periodEnd)) {
      setFormError("Informe o início e o fim ou marque Período indeterminado.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const next = await saveSituation(member, {
        ...form,
        end: byCalendarDays ? "" : form.end,
        ...(byCalendarDays ? { calendarDays: durationNumber } : {}),
        returnDate: "",
        indefinite: form.status !== "ativo" && indefinite,
      });
      client.setQueryData(memberKey, next);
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
    form.start && periodEnd && periodEnd >= form.start
      ? Math.round((Date.parse(periodEnd) - Date.parse(form.start)) / 86400000) +
        1
      : null;
  const remove = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const next = await deleteSituation(member, deleting);
      client.setQueryData(memberKey, next);
      onSaved(next);
      setDeleting(null);
      toast.success("Registro excluído.");
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Não foi possível excluir.",
      );
    } finally {
      setSaving(false);
    }
  };
  const indefiniteOption = (
    <div className={`tm-indefinite${form.status === "ferias" ? " tm-indefinite--compact" : ""}`}>
      <Checkbox
        id={`tm-indefinite-${memberId}`}
        checked={indefinite}
        disabled={saving}
        aria-describedby={`tm-indefinite-help-${memberId}`}
        className="border-[#CC092F]/40 data-[state=checked]:bg-[#CC092F] data-[state=checked]:text-white focus-visible:ring-[#CC092F]/30"
        onCheckedChange={(checked) => {
          setIndefinite(checked === true);
          setFormError("");
          setForm((current) => ({ ...current, end: "", returnDate: "" }));
        }}
      />
      <div>
        <label htmlFor={`tm-indefinite-${memberId}`}>Período indeterminado</label>
        <p id={`tm-indefinite-help-${memberId}`} className={form.status === "ferias" ? "sr-only" : undefined}>
          Fim ainda não definido.
        </p>
      </div>
    </div>
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogContent
        className={`tm-detail tm-journey${editing || deleting ? " tm-journey--form" : ""}`}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          titleRef.current?.focus();
        }}
        onEscapeKeyDown={(e) => {
          if (saving) e.preventDefault();
        }}
        onPointerDownOutside={(e) => {
          if (saving) e.preventDefault();
        }}
      >
        <DialogHeader className="tm-journey-header">
          <ContactRound size={21} aria-hidden />
          <DialogTitle ref={titleRef} tabIndex={-1}>
            {deleting
              ? "Excluir registro de situação"
              : editing
                ? "Atualizar situação"
                : "Jornada do funcionário"}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Consulte os dados, a situação atual e o histórico do funcionário.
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
            {(editing || deleting) && <JourneyProfile detail={detail} compact />}
            {deleting ? (
              <form className="tm-form" onSubmit={remove}>
                <div className="tm-info">
                  <Trash2 size={16} />
                  <span>
                    Este registro será excluído do histórico e da base de dados.
                    A situação do funcionário será recalculada com os registros restantes.
                    Esta ação não pode ser desfeita.
                  </span>
                </div>
                {detail.events.filter((entry) => entry.id === deleting).map((entry) => (
                  <div className="tm-delete-summary" key={entry.id}>
                    <strong>{STATUS_LABEL[entry.status]}</strong>
                    <span>
                      {formatTeamDate(entry.start)}
                      {entry.end ? ` a ${formatTeamDate(entry.end)}` : entry.status === "ativo" ? " · em atividade" : " · período indeterminado"}
                    </span>
                    {entry.notes && <p>{entry.notes}</p>}
                  </div>
                ))}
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
                    onClick={() => setDeleting(null)}
                  >
                    Voltar
                  </button>
                  <button
                    className="tm-btn tm-btn--primary"
                    disabled={saving}
                  >
                    {saving ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <Trash2 size={16} />
                    )}
                    Confirmar exclusão
                  </button>
                </div>
              </form>
            ) : editing ? (
              <form onSubmit={save} className="tm-form">
                <label>
                  Situação <span>*</span>
                  <SelectField aria-label="Situação" accent="brand" disabled={saving}
                    value={form.status} options={statusOptions}
                    onValueChange={(value) => {
                      setPeriodMode("date");
                      setDuration("");
                      if (value === "ativo") setIndefinite(false);
                      setForm(current => ({ ...current, status: value as TeamStatus, end: "", returnDate: "" }));
                    }}
                  />
                </label>
                {form.status !== "ativo" && form.status !== "ferias" && indefiniteOption}
                {form.status === "ferias" && (
                  <fieldset className="tm-period-options" disabled={saving}>
                    <legend>Definir período das férias</legend>
                    <div>
                      {([
                        ["date", "Escolher data de fim"],
                        ["calendarDays", "Informar dias corridos"],
                      ] as const).map(([value, label]) => (
                        <label key={value}>
                          <input type="radio" name={`tm-period-mode-${memberId}`}
                            value={value} checked={!indefinite && periodMode === value}
                            onChange={() => {
                              setIndefinite(false);
                              setPeriodMode(value);
                              setFormError("");
                              setField("end", "");
                            }} />
                          {label}
                        </label>
                      ))}
                      {indefiniteOption}
                    </div>
                  </fieldset>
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
                    size="comfortable"
                    monthNavigation
                    disabled={saving}
                  />
                  {byCalendarDays && (
                    <label className="tm-calendar-days">
                      Dias corridos <span>*</span>
                      <input className="tm-duration-input" type="number" min={1} max={365} step={1}
                        inputMode="numeric" required disabled={saving} value={duration}
                        aria-describedby={`tm-duration-help-${memberId}`}
                        onChange={(event) => setDuration(event.target.value)} placeholder="Ex.: 15" />
                    </label>
                  )}
                  {form.status !== "ativo" && !indefinite && !byCalendarDays && (
                    <HistoricalPeriodDatePicker
                      label="Fim"
                      value={form.end}
                      onChange={(end) => setField("end", end)}
                      minDate={form.start || "1900-01-01"}
                      required
                      clearable
                      accent="red"
                      size="comfortable"
                      monthNavigation
                      align="end"
                      disabled={saving}
                    />
                  )}
                </div>
                {byCalendarDays && (
                  <>
                    <p className="tm-form-help" id={`tm-duration-help-${memberId}`}>
                      O início conta como primeiro dia. Fins de semana e feriados entram na contagem.
                    </p>
                    <div className="tm-info" role="status" aria-live="polite">
                      <CalendarDays size={16} />
                      <span>
                        {!durationValid || !form.start ? "Informe o início e de 1 a 365 dias corridos."
                          : vacationPreview.isPending ? "Calculando período…"
                          : vacationPreview.isError ? <span role="alert">{vacationPreview.error.message}</span>
                          : <>
                              {durationNumber} {durationNumber === 1 ? "dia corrido" : "dias corridos"} · Fim calculado: {formatTeamDate(periodEnd)}
                              <br />
                              Retorno calculado: {formatTeamDate(vacationPreview.data?.returnDate)} · próximo dia útil
                            </>}
                      </span>
                    </div>
                  </>
                )}
                {days && form.status !== "ativo" && !byCalendarDays ? (
                  <div className="tm-info">
                    <CalendarDays size={16} />
                    <span>
                      {days} dia{days > 1 ? "s" : ""} corrido{days > 1 ? "s" : ""} no período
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
                      (byCalendarDays && (!durationValid || !vacationPreview.isSuccess)) ||
                      (form.status !== "ativo" &&
                        !indefinite &&
                        !byCalendarDays &&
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
                <div className="tm-journey-body">
                  <JourneyProfile detail={detail} />
                  <section className="tm-journey-records" aria-label="Acompanhamento">
                    <div className="tm-detail-summary">
                      <div className="tm-journey-status">
                        <h3>Situação atual</h3>
                        <StatusBadge status={member.situation.status} />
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
                                  <span className={phase === "Programado" ? "is-planned" : undefined}>{phase}</span>
                                  {member.canManage && (
                                    <button type="button" className="tm-delete-event" aria-label="Excluir registro" title="Excluir registro"
                                      onClick={() => {
                                        setDeleting(entry.id);
                                        setFormError("");
                                      }}>
                                      <Trash2 size={15} aria-hidden />
                                    </button>
                                  )}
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
                                {entry.cancelledAt && (
                                  <p className="tm-cancellation">
                                    Cancelado por {entry.cancelledBy} em{" "}
                                    {formatTeamDate(entry.cancelledAt)} ·{" "}
                                    {entry.cancellationReason}
                                  </p>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </section>
                </div>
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
  const isCommercialManager = !user.isAdmin && user.role === "supervisor";
  const canConfigure = user.isAdmin && user.role === "admin";
  const accountLabel = canConfigure ? "Configurações de administradores" : "Minha jornada e agência sede";
  const [adminOpen, setAdminOpen] = useState(false);
  const client = useQueryClient();
  const [view, setView] = useState<View>("overview");
  const [compact, setCompact] = useState(true);
  const sidebarAction = compact ? "Expandir painel lateral" : "Recolher painel lateral";
  const [organogramReturnView, setOrganogramReturnView] = useState<Exclude<View, "organogram">>("overview");
  const [organogramPath, setOrganogramPath] = useState<TeamHierarchyFocus[]>([]);
  const [previewPath, setPreviewPath] = useState<TeamHierarchyFocus[] | null>(null);
  const [scope, setScope] = useState<Scope>({});
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [level, setLevel] = useState("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [ownLinks, setOwnLinks] = useState<TeamMember[]>([]);
  const [seatMembers, setSeatMembers] = useState<TeamMember[] | null>(null);
  const [openingAccount, setOpeningAccount] = useState(false);
  const [page, setPage] = useState(1);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportYear, setExportYear] = useState(
    String(new Date().getFullYear()),
  );
  const [exportError, setExportError] = useState("");
  const former = view === "former";
  const query = useQuery({
    queryKey: ["team-management", user.funcional, view === "calendar" ? "calendar" : former],
    queryFn: async ({ signal }) => view === "calendar" ? fetchTeamExport(false, signal)
      : { ...await fetchTeam(former, signal), events: [] },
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
  const isOwnActiveLink = (member: TeamMember) => !member.endedAt && member.employeeId === Number(user.funcional);
  // A consulta de vínculos anteriores também inclui os ativos, antes dos filtros da tabela.
  const adminLinks = canConfigure ? query.data?.items.filter(isOwnActiveLink) ?? [] : [];
  const openLinks = (links: TeamMember[]) => {
    if (links.length === 1) setSelected(links[0].id);
    else if (links.length > 1) setOwnLinks(links);
  };
  const openAccount = async () => {
    setOpeningAccount(true);
    try {
      // Resolve the signed-in employee independently of table filters and historical records.
      const active = former || !query.data ? (await fetchTeam(false)).items : members;
      const own = active.filter(isOwnActiveLink);
      if (own.length) openLinks(own);
      else toast.info("Sua conta não possui vínculo gerencial ativo para alterar a sede.");
    } catch {
      toast.error("Não foi possível consultar sua sede. Tente novamente.");
    } finally {
      setOpeningAccount(false);
    }
  };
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
  const regionLevels = useMemo(() => {
    const groupRegions = (
      source: TeamMember[],
      field: "areaKey" | "coordinationKey",
      labelField: "areaLabel" | "coordinationLabel",
    ) => {
      const groups = new Map<
        number,
        { key: number; label: string; people: Map<number, TeamMember> }
      >();
      for (const member of source) {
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
    };
    return [
      {
        field: "area" as const,
        label: "Regiões de gestão",
        options: groupRegions(members, "areaKey", "areaLabel"),
      },
      ...(scope.area
        ? [{
            field: "coordination" as const,
            label: "Regiões comerciais",
            options: groupRegions(
              members.filter((member) => member.areaKey === scope.area),
              "coordinationKey",
              "coordinationLabel",
            ),
          }]
        : []),
    ].filter((level) => level.options.length > 0);
  }, [members, scope.area]);
  const areaLabel = members.find((m) => m.areaKey === scope.area)?.areaLabel;
  const coordinationLabel = members.find(
    (m) => m.coordinationKey === scope.coordination && (!scope.area || m.areaKey === scope.area),
  )?.coordinationLabel;
  const regionLabel = members.find((m) => m.regionKey === scope.region)?.label;
  const totalPages = Math.max(1, Math.ceil(filtered.length / 12));
  const currentPage = Math.min(page, totalPages);
  const rows = filtered.slice((currentPage - 1) * 12, currentPage * 12);
  useEffect(() => {
    setPage(1);
  }, [search, status, level, scope, view]);
  const changeView = (next: View) => {
    if (next === "organogram") {
      if (view !== "organogram") setOrganogramReturnView(view);
      setOrganogramPath([]);
      setPreviewPath([]);
      setView(next);
      return;
    }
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
  if (view === "organogram") {
    const path = previewPath ?? organogramPath;
    const setPath = previewPath ? setPreviewPath : setOrganogramPath;
    return (
      <main className="tm-app tm-org-screen" aria-label="Organograma da equipe">
        <button
          type="button"
          className="tm-org-back"
          onClick={() => {
            if (path.length) setPath(path.slice(0, -1));
            else if (previewPath && organogramPath.length) setPreviewPath(null);
            else setView(organogramReturnView);
          }}
        >
          <ArrowLeft size={18} aria-hidden="true" />
          <span>Voltar</span>
        </button>
        {query.isPending ? (
          <div className="tm-org-message" role="status">
            <Loader2 className="animate-spin" size={25} />
            Carregando organograma…
          </div>
        ) : query.isError && !query.data ? (
          <div className="tm-org-message" role="alert">
            <p>{query.error.message}</p>
            <button className="tm-btn" onClick={() => void query.refetch()}>Tentar novamente</button>
          </div>
        ) : (
          <TeamOrganogram members={members} matches={scoped} onSelect={setSelected}
            preview={previewPath !== null} onTogglePreview={() => setPreviewPath(previewPath ? null : [])}
            focus={path[path.length - 1] ?? null}
            onFocus={(next) => {
              const last = path[path.length - 1];
              if (last?.area !== next.area || last?.coordination !== next.coordination) setPath([...path, next]);
            }} />
        )}
        {selected && (
          <MemberDetail
            key={selected}
            memberId={selected}
            onClose={() => setSelected(null)}
            onSaved={onMemberSaved}
          />
        )}
      </main>
    );
  }
  return (
    <div className="tm-app">
      <aside className={`tm-sidebar${compact ? " is-compact" : ""}`} aria-label="Navegação de gestão de equipe">
        <button className="tm-sidebar-toggle" aria-label={sidebarAction} title={sidebarAction}
          aria-expanded={!compact} aria-controls="tm-navigation" onClick={() => setCompact(value => !value)}>
          {compact ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
        <Link
          to="/equipe"
          className="tm-brand"
          aria-label="Gestão de Equipe"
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
        <nav id="tm-navigation">
          {([
              { id: "overview", label: "Visão geral", icon: LayoutDashboard },
              { id: "organogram", label: "Organograma", icon: Network },
              { id: "calendar", label: "Calendário", icon: CalendarRange },
              { id: "former", label: "Vínculos anteriores", icon: History },
          ] as const).map((item) => (
            <button
              key={item.id}
              aria-label={item.label}
              title={item.label}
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
        <div className={`tm-sidebar-bottom${canConfigure ? " tm-sidebar-bottom--admin" : ""}`}>
          <Link to="/" className="tm-back" title="Voltar ao mapa">
            <ArrowLeft size={17} />
            Voltar ao mapa
          </Link>
          <button type="button" className="tm-account" onClick={canConfigure ? () => setAdminOpen(true) : openAccount} disabled={openingAccount}
            aria-haspopup="dialog" aria-label={accountLabel} title={accountLabel}>
            <span className="tm-avatar tm-avatar--small">
              {openingAccount ? <Loader2 className="animate-spin" size={16}/> : initials(user.nome)}
              {canConfigure && <Settings className="tm-account-settings" size={17} aria-hidden />}
            </span>
            <span className="tm-account-copy">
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
            </span>
          </button>
        </div>
      </aside>
      <div className="tm-workspace">
        <header className="tm-topbar">
          <nav className="tm-breadcrumb" aria-label={isCommercialManager ? "Navegação da equipe" : "Filtro de hierarquia"}>
            <Users size={16} aria-hidden="true" />
            <span>Gestão de equipe</span>
            <ChevronRight size={13} />
            <strong>
              {view === "overview"
                ? "Visão geral"
                : view === "calendar" ? "Calendário" : "Vínculos anteriores"}
            </strong>
            {!isCommercialManager && <>
            <ChevronRight size={13} aria-hidden="true" />
            <button onClick={() => setScope({})}>
              Toda a minha hierarquia
            </button>
            {scope.area && (
              <>
                <ChevronRight size={13} aria-hidden="true" />
                <button onClick={() => setScope({ area: scope.area })}>
                  {areaLabel || `${LEVEL_LABEL[5]} ${scope.area}`}
                </button>
              </>
            )}
            {scope.coordination && (
              <>
                <ChevronRight size={13} aria-hidden="true" />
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
                <ChevronRight size={13} aria-hidden="true" />
                <span>
                  {regionLabel || `${LEVEL_LABEL[3]} ${scope.region}`}
                </span>
              </>
            )}
            </>}
          </nav>
          <span className="tm-access">
            <ShieldCheck size={14} />
            {isCommercialManager ? "Acesso individual" : "Acesso por hierarquia"}
          </span>
          <Link to="/" className="tm-mobile-back" aria-label="Voltar ao mapa">
            <ArrowLeft size={19} />
          </Link>
        </header>
        <main className="tm-main">
          {view !== "calendar" && <div className="tm-hero">
            <div>
              <span className="tm-eyebrow">PESSOAS & TERRITÓRIOS</span>
              <h1>
                {former
                  ? "Vínculos anteriores da equipe."
                  : isCommercialManager ? "Minha jornada" : "Sua equipe, de perto."}
              </h1>
              <p>
                {former
                  ? "Consulte funcionários que já passaram pelas regiões da sua hierarquia."
                  : isCommercialManager
                    ? "Consulte sua situação atual e acompanhe suas férias e ausências."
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
          </div>}
          {query.isPending ? (
            <TeamContentSkeleton calendar={view === "calendar"} />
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
          ) : view === "calendar" ? (
            <TeamCalendar members={members} scope={scope} onScope={isCommercialManager ? undefined : setScope}
              events={query.data.events} today={query.data.date}
              onSelect={setSelected} stale={query.isRefetchError} />
          ) : (
            <>
              {!isCommercialManager && <section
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
              </section>}
              {former && (
                <div className="tm-info">
                  <History size={16} />
                  <span>
                    As situações refletem os registros disponíveis. Vínculos
                    encerrados não representam funcionários ativos na região.
                  </span>
                </div>
              )}
              {!isCommercialManager && view === "overview" && regionLevels.length > 0 && (
                <section
                  className="tm-territories"
                  aria-label="Explorar hierarquia"
                >
                  {regionLevels.map((regionLevel) => (
                    <div
                      key={regionLevel.field}
                      className={`tm-region-options${regionLevel.field === "coordination" ? " tm-region-options--children" : ""}`}
                      role="group"
                      aria-label={regionLevel.label}
                    >
                      {regionLevel.options.map((region) => (
                        <button
                          type="button"
                          key={region.key}
                          className="tm-region"
                          aria-pressed={scope[regionLevel.field] === region.key}
                          aria-label={`${region.label}, ${region.total} ${region.total === 1 ? "pessoa" : "pessoas"}, ${region.absent ? `${region.absent} em ausência` : "equipe ativa"}. Explorar região`}
                          title={`${region.total} ${region.total === 1 ? "pessoa" : "pessoas"} · ${region.absent ? `${region.absent} em ausência` : "Equipe ativa"}`}
                          onClick={() => {
                            setScope((current) => {
                              const isSelected = current[regionLevel.field] === region.key;
                              if (regionLevel.field === "area") {
                                return isSelected ? {} : { area: region.key };
                              }
                              return isSelected
                                ? { area: current.area }
                                : { area: current.area, coordination: region.key };
                            });
                            resetFilters();
                          }}
                        >
                          <span className="tm-region-name">{region.label}</span>
                          <span className="tm-region-total">{region.total}</span>
                          {region.absent > 0 && (
                            <span className="tm-region-absent">
                              {region.absent} em ausência
                            </span>
                          )}
                          <ChevronRight size={13} aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  ))}
                </section>
              )}
              <section
                className="tm-team-section"
                aria-label={isCommercialManager && !former ? "Minha situação" : "Gerentes da equipe"}
              >
                <div className="tm-section-heading">
                  <div>
                    <h2>
                      {former
                        ? "Histórico de vínculos"
                        : isCommercialManager ? "Minha situação" : "Gerentes da equipe"}
                      {(!isCommercialManager || former) && <span className="tm-count">{filtered.length}</span>}
                    </h2>
                    <p>
                      {former
                        ? "Consulte a jornada de quem já esteve na sua hierarquia."
                        : isCommercialManager
                          ? "Clique no seu nome para atualizar sua situação ou alterar sua agência sede."
                          : "Situação atual e próximos períodos de cada funcionário."}
                    </p>
                  </div>
                  <div className="tm-team-actions">
                  {view === "overview" && (user.isAdmin || user.role === "gerente_area" || user.role === "coordenador") &&
                    <button className="tm-btn tm-export" disabled={!scoped.length} onClick={() => setSeatMembers(scoped)}>
                      <PencilLine size={15}/>Gerenciar sedes
                    </button>}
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
                  <SelectField accent="brand" aria-label="Filtrar por situação" value={status} onValueChange={setStatus}
                    options={[{ value: "all", label: "Todas as situações" }, ...statusOptions]} />
                  {!isCommercialManager && <SelectField accent="brand" aria-label="Filtrar por cargo" value={level} onValueChange={setLevel}
                    options={[{ value: "all", label: "Todos os cargos" }, ...levelOptions]} />}
                  {(search || status !== "all" || level !== "all") && (
                    <button className="tm-clear" onClick={resetFilters}>
                      <X size={14} />
                      Limpar
                    </button>
                  )}
                </div>
                <div className="tm-table-scroll">
                  <table className={`tm-table ${user.isAdmin ? "tm-table--admin" : ""}`}>
                    <colgroup>
                      <col className="tm-col-person" />
                      {user.isAdmin && <col className="tm-col-superiors" />}
                      <col className="tm-col-status" />
                      <col className="tm-col-period" />
                      <col className="tm-col-return" />
                      <col className="tm-col-actions" />
                    </colgroup>
                    <thead>
                      <tr>
                        <th>Funcionário</th>
                        {user.isAdmin && <th>Hierarquia superior</th>}
                        <th className="tm-cell-status">Situação</th>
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
                                <small>{member.label}</small>
                              </span>
                            </button>
                            {member.endedAt && (
                              <small className="tm-person-ended">
                                Vínculo encerrado ·{" "}
                                {formatTeamDate(member.endedAt)}
                              </small>
                            )}
                          </td>
                          {user.isAdmin && (
                            <td className="tm-cell-superiors">
                              {member.superiors?.length ? (
                                <div className="tm-superiors-list" role="list" aria-label={`Regiões superiores de ${member.name}`}>
                                  {[...member.superiors].sort((a, b) => b.level - a.level).map((superior) => (
                                    <Tooltip key={`${superior.level}:${superior.employeeId}`}>
                                      <TooltipTrigger asChild>
                                        <div className="tm-superior-row" role="listitem" tabIndex={0}>
                                          <span className="tm-superior-role">{superior.level === 5 ? "Gestão" : "GC III"}</span>
                                          <strong>{superior.region || (superior.level === 5 ? member.areaLabel : member.coordinationLabel) || "Região não informada"}</strong>
                                        </div>
                                      </TooltipTrigger>
                                      <TooltipContent side="top" align="start">
                                        <p className="font-semibold">{superior.name || `Funcional ${superior.employeeId}`}</p>
                                        <p>{LEVEL_LABEL[superior.level]}{superior.region ? ` · ${superior.region}` : ""}</p>
                                      </TooltipContent>
                                    </Tooltip>
                                  ))}
                                </div>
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
                    : isCommercialManager
                      ? "Consulte sua jornada e atualize sua situação, férias e ausências."
                      : "Exibição limitada à sua hierarquia. Atualize sua situação e a dos subordinados autorizados."}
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
      {canConfigure && adminOpen && <TeamAdminDialog actor={user.funcional} onClose={() => setAdminOpen(false)}
        onJourney={adminLinks.length ? () => { setAdminOpen(false); openLinks(adminLinks); } : undefined} />}
      {seatMembers && <TeamSeatsDialog members={seatMembers} onClose={() => setSeatMembers(null)}/>}
      <Dialog open={ownLinks.length > 0} onOpenChange={open => { if (!open) setOwnLinks([]); }}>
        <DialogContent className="tm-detail">
          <DialogHeader>
            <DialogTitle>Minha agência sede</DialogTitle>
            <DialogDescription>Escolha o vínculo que deseja consultar.</DialogDescription>
          </DialogHeader>
          {ownLinks.map(link => <button key={link.id} className="tm-btn" onClick={() => {
            setOwnLinks([]);
            setSelected(link.id);
          }}>{LEVEL_LABEL[link.level]} · {link.label}</button>)}
        </DialogContent>
      </Dialog>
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
