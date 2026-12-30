import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Eye, EyeOff, FileDown, Maximize, Minus, Move, PaintBucket, Plus, Users } from "lucide-react";
import { HierarchyViewSelector } from "./HierarchyViewSelector";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { buildCommercialHierarchy, type DirectoryMember, buildPreviewHierarchy, buildTeamHierarchy, previewAssignments, type PreviewMember, type TeamHierarchyArea, type TeamHierarchyFocus } from "@/lib/teamManagementHierarchy";
import { fetchCommercialPeers, fetchTeamNetwork, fetchTeamPreview2027, formatTeamDate, initials, LEVEL_LABEL, STATUS_LABEL, type TeamMember, type TeamNetworkCounts, type TeamNetwork, type TeamNetworkKind } from "@/lib/teamManagementApi";
import { PREVIEW_LEVEL_LABEL } from "@/lib/teamNetworkModel";
import "./TeamOrganogram.css";
import TeamOrganogramExportDialog from "./TeamOrganogramExportDialog";
import TeamNetworkDialog from "./TeamNetworkDialog";
import { captureOrganogramScene, type OrganogramBackground } from "@/lib/teamOrganogramScene";

type NetworkReference = Omit<TeamNetwork, "items">;
type ChartMember = TeamMember | PreviewMember | DirectoryMember;
const previewRoot = { name: "Rafael Terra Junqueira", employeeId: null };

// Count the full authorized branch, including descendants hidden by collapse.
function managerTotals(areas: TeamHierarchyArea<ChartMember>[]) {
  const byId = new Map<string, ManagerCounts>();
  const count = (people: ChartMember[]) => {
    const keys = new Set<number | string>();
    for (const person of people) {
      if ("readOnly" in person) { keys.add(person.id); continue; }
      const key = "counts" in person ? Number(person.id.split("-").pop()) : person.employeeId;
      if (key > 0) keys.add(key);
    }
    return keys.size;
  };
  const teams = areas.flatMap(area => area.coordinations);
  const totals = (groups: typeof teams) => ({
    commercial: count(groups.flatMap(group => group.members)),
    leaders: count(groups.flatMap(group => group.managers)),
  });
  for (const area of areas) {
    const areaTotals = totals(area.coordinations);
    for (const manager of area.managers) byId.set(manager.id, areaTotals);
    for (const group of area.coordinations) {
      const commercial = count(group.members);
      for (const leader of group.managers) byId.set(leader.id, { commercial });
    }
  }
  byId.set("terra", { ...totals(teams), seniors: count(areas.flatMap(area => area.managers)) });
  return byId;
}

type ManagerCounts = { commercial: number; leaders?: number; seniors?: number };
function ManagerBadge({ totals, preview }: { totals: ManagerCounts; preview: boolean }) {
  const total = totals.commercial + (totals.leaders ?? 0) + (totals.seniors ?? 0);
  const rows: [string, number][] = [];
  if (totals.seniors != null) rows.push(["Gerente sênior", totals.seniors]);
  if (totals.leaders != null) rows.push([preview ? "Gerente líder" : "Comercial 3", totals.leaders]);
  rows.push([preview ? "Gerente comercial" : "Comercial 1", totals.commercial]);
  return <Tooltip delayDuration={120}>
    <TooltipTrigger asChild>
      <button type="button" className="tm-org-manager-count" aria-label={`Total de gerentes ${total}, ${rows.map(([label, count]) => `${label} ${count}`).join(", ")}`}>
        <span>{total}</span>
      </button>
    </TooltipTrigger>
    <TooltipContent sideOffset={6} className="tm-org-manager-tooltip z-[10000]">
      <table className="text-left text-sm tabular-nums">
        <thead className="text-xs text-muted-foreground">
          <tr><th className="pb-1 font-medium">Nível</th><th className="pb-1 pl-6 text-right font-medium">Qtd.</th></tr>
        </thead>
        <tbody>
          {rows.map(([label, count]) => (
            <tr key={label} className="border-t">
              <th scope="row" className="py-1 font-normal">{label}</th>
              <td className="pl-6 text-right font-semibold">{networkNumber.format(count)}</td>
            </tr>
          ))}
        </tbody>
        {rows.length > 1 && <tfoot className="border-t font-semibold">
          <tr><th scope="row" className="pt-1">Total</th><td className="pt-1 text-right">{networkNumber.format(total)}</td></tr>
        </tfoot>}
      </table>
    </TooltipContent>
  </Tooltip>;
}
interface Props {
  preview: boolean;
  onTogglePreview: () => void;
  members: TeamMember[];
  matches: TeamMember[];
  onSelect: (id: string) => void;
  focus: TeamHierarchyFocus | null;
  onFocus: (focus: TeamHierarchyFocus) => void;
}

const networkNumber = new Intl.NumberFormat("pt-BR");
const networkCountText = (value: number | null | undefined, loading: boolean) =>
  loading ? "carregando" : value == null ? "indisponível" : networkNumber.format(value);

function NetworkCounts({ counts, data, loading, member, onOpen }: {
  counts?: TeamNetworkCounts; data?: NetworkReference; loading: boolean;
  member: ChartMember; onOpen: (kind: TeamNetworkKind, trigger: HTMLButtonElement) => void;
}) {
  const snapshot = data?.snapshot ? formatTeamDate(data.snapshot.slice(0, 10)) : "indisponível";
  const period = data?.period ? `${String(data.period).slice(4)}/${String(data.period).slice(0, 4)}` : "mês anterior";
  return <span className="tm-org-network" aria-label="Quantidades da rede">
    {([
      ["agencies", "AG", "Agências abertas", `fotografia de ${snapshot}`],
      ["pas", "PA", "PAs abertos", `fotografia de ${snapshot}`],
      ["stores", "BE", "Lojas ativas", period],
    ] as const).map(([key, label, description, reference]) => {
      const value = counts?.[key];
      const detail = `${description}: ${networkCountText(value, loading)} · ${reference}`;
      const displayed = loading ? "…" : value == null ? "—" : networkNumber.format(value);
      return <button type="button" key={key} className={`tm-org-network__badge tm-org-network__badge--${key}`}
        disabled={loading} aria-haspopup="dialog" aria-label={`Ver ${label} de ${member.name}: ${networkCountText(value, loading)}`} title={detail}
        onClick={event => onOpen(label, event.currentTarget)}>
        <span className="tm-org-network__label" aria-hidden="true">{label}</span>
        <span className="tm-org-network__value" style={{ fontSize: `${Math.min(12, 42 / displayed.length)}px` }} aria-hidden="true">{displayed}</span>
      </button>;
    })}
  </span>;
}

function PersonCard({ totals, expanded, onExpand, member, context, showSituations, showPortfolio, onOpenJourney, counts, network, networkLoading, onNetwork }: {
  totals?: ManagerCounts;
  expanded?: boolean;
  onExpand?: () => void;
  member: ChartMember;
  context: boolean;
  showSituations: boolean;
  showPortfolio: boolean;
  onOpenJourney: () => void;
  counts?: TeamNetworkCounts;
  network?: NetworkReference;
  networkLoading: boolean;
  onNetwork: (kind: TeamNetworkKind, trigger: HTMLButtonElement) => void;
}) {
  const readOnly = "readOnly" in member;
  const action = readOnly ? `${member.name} · ${member.label} · Somente leitura` : undefined;
  const branchLabel = `${expanded ? "Recolher" : "Mostrar"} ${member.level === 5 ? "líderes" : "gerentes comerciais"} de ${member.name}`;
  const current = "situation" in member ? member : null;
  const commercialNumber = "counts" in member && member.level === 3 ? member.label.match(/\b\d{1,4}$/)?.[0] : undefined;
  const next = current && [...current.scheduled].sort((a, b) => a.start.localeCompare(b.start))[0];
  const absent = current && current.situation.status !== "ativo";
  const name = member.name.trim().split(/\s+/);
  const lastName = name.pop();
  const contentRef = useRef<HTMLSpanElement>(null);
  const copyRef = useRef<HTMLSpanElement>(null);
  const [textScale, setTextScale] = useState(1);

  useLayoutEffect(() => {
    const content = contentRef.current;
    const copy = copyRef.current;
    if (!content || !copy) return;
    const fitText = () => {
      const style = getComputedStyle(content);
      const availableHeight = content.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      const next = Math.min(1, availableHeight / Math.max(1, copy.offsetHeight), content.clientWidth / Math.max(1, copy.scrollWidth));
      setTextScale(next);
    };
    fitText();
    const observer = new ResizeObserver(fitText);
    observer.observe(content);
    observer.observe(copy);
    return () => observer.disconnect();
  }, [member.name, member.label, member.level]);

  return (
    <div className={`tm-org-person ${member.level === 3 ? "tm-org-person--regional" : ""} ${context ? "tm-org-person--context" : ""} ${!showPortfolio ? "tm-org-person--no-portfolio" : ""}`}>
    <button
      type="button"
      className="tm-org-person__open"
      disabled={readOnly}
      onClick={onOpenJourney}
      title={action ?? (current ? `Funcional ${current.employeeId}${context ? " · Contexto da hierarquia" : ""}` : `Abrir jornada de ${member.name}`)}
      aria-label={action ?? (current ? `Abrir jornada de ${current.name}, ${LEVEL_LABEL[current.level]}${showSituations ? `, ${STATUS_LABEL[current.situation.status]}` : ""}${context ? ", contexto da hierarquia" : ""}${showPortfolio ? `, agências: ${networkCountText(counts?.agencies, networkLoading)}, PAs: ${networkCountText(counts?.pas, networkLoading)}, lojas ativas no mês anterior: ${networkCountText(counts?.stores, networkLoading)}` : ""}` : `Abrir jornada de ${member.name}, ${PREVIEW_LEVEL_LABEL[member.level]}`)}
    >
      <span className="tm-org-person__content" ref={contentRef}>
        <span className="tm-org-avatar" aria-hidden="true"><span>{commercialNumber ?? initials(member.name)}</span></span>
        <span className="tm-org-person__copy" ref={copyRef} style={{ transform: `scale(${textScale})` }}>
        <span className="tm-org-person__name">
          {name.length > 0 && <span>{name.join(" ")}</span>}
          <strong>{lastName}</strong>
        </span>
        <span className="tm-org-role">{"counts" in member ? PREVIEW_LEVEL_LABEL[member.level] : member.level === 3 ? member.label : LEVEL_LABEL[member.level]}</span>
        </span>
      </span>
      {!onExpand && <span className="tm-org-person__footer">
      {"counts" in member && member.level === 3 && member.name !== member.label &&
        <span className="tm-org-person__period">{member.label}</span>}
      {current && showSituations && <span className="tm-org-person__meta">
        <span className="tm-org-person__situation">
          <span className={`tm-org-status tm-org-status--${current.situation.status}`}>
            {STATUS_LABEL[current.situation.status]}
          </span>
          {absent ? (
            <span>Retorno: {current.situation.returnDate ? formatTeamDate(current.situation.returnDate) : "a definir"}</span>
          ) : next ? (
            <span>{STATUS_LABEL[next.status]} em {formatTeamDate(next.start)}</span>
          ) : null}
        </span>
        {absent && (
          <span className="tm-org-person__period">
            {formatTeamDate(current.situation.start)} · {current.situation.end ? formatTeamDate(current.situation.end) : "Período indeterminado"}
          </span>
        )}
      </span>}
      </span>}
    </button>
    {onExpand && <div className="tm-org-person__footer">
      <button type="button" className="tm-org-person__period tm-org-person__expand"
        aria-expanded={expanded} aria-label={branchLabel} onClick={onExpand}>
        {expanded ? "− Recolher" : member.level === 5 ? "+ Líderes" : "+ Comerciais"}
      </button>
    </div>}
    {totals && <ManagerBadge totals={totals} preview={!current} />}
    {showPortfolio && <NetworkCounts counts={counts} data={network} loading={networkLoading} member={member} onOpen={onNetwork} />}
    </div>
  );
}

function UnavailableManager({ level }: { level: 4 | 5 }) {
  return (
    <div className="tm-org-placeholder">
      <div>
        <span className="tm-org-avatar" aria-hidden="true"><span><Users size={30} /></span></span>
        <strong>{LEVEL_LABEL[level]}</strong><span>Vínculo não disponível nesta consulta</span>
      </div>
    </div>
  );
}

export default function TeamOrganogram({ members, matches, onSelect, focus, onFocus, preview, onTogglePreview }: Props) {
  const { user } = useAuth();
  const [showPortfolio, setShowPortfolio] = useState(true);
  const network = useQuery({
    queryKey: ["team-network", user.funcional, user.role, user.isAdmin],
    queryFn: ({ signal }) => fetchTeamNetwork(signal),
    staleTime: 60_000,
    enabled: showPortfolio && !preview && matches.length > 0,
    refetchInterval: showPortfolio && !preview ? 60_000 : false,
    retry: 1,
  });
  const networkById = useMemo(() => new Map((network.data?.items ?? []).map((item) => [item.id, item])), [network.data]);
  const simulation = useQuery({
    queryKey: ["team-preview-2027", user.funcional, user.role, user.isAdmin],
    queryFn: ({ signal }) => fetchTeamPreview2027(signal),
    enabled: preview,
    staleTime: 60_000,
    retry: false,
  });
  const peerView = !preview && !user.isAdmin && user.role === "supervisor";
  const peers = useQuery({
    queryKey: ["commercial-peers", user.funcional, members.map(m => m.id)],
    queryFn: ({signal}) => fetchCommercialPeers(signal),
    enabled: peerView && members.length > 0,
    refetchInterval: peerView ? 60_000 : false,
    retry: 1,
  });
  const hierarchy = useMemo<TeamHierarchyArea<ChartMember>[]>(() => {
    if (preview) return buildPreviewHierarchy(simulation.data);
    if (peerView) return buildCommercialHierarchy(
      members.filter(m => m.employeeId === Number(user.funcional)), peers.data ?? []);
    return buildTeamHierarchy(members, matches);
  }, [preview, simulation.data, peerView, user.funcional, peers.data, members, matches]);
  const visibleHierarchy = useMemo(() => focus ? hierarchy.filter((area) => area.key === focus.area).map((area) => ({
    ...area, coordinations: focus.coordination === undefined ? area.coordinations : area.coordinations.filter((coordination) => coordination.key === focus.coordination),
  })) : hierarchy, [hierarchy, focus]);
  const exportArea = visibleHierarchy.length === 1 ? visibleHierarchy[0] : undefined;
  const exportCoordination = exportArea?.coordinations.length === 1 ? exportArea.coordinations[0].label : undefined;
  const exportFilename = [
    "Organograma",
    exportArea?.label,
    exportCoordination === exportArea?.label ? undefined : exportCoordination,
    preview ? "Prévia 2027" : undefined,
  ].filter(Boolean).join(" - ");
  const matchIds = useMemo(() => new Set(matches.map((m) => m.id)), [matches]);
  const overviewColumns = hierarchy.map((area) => {
    const count = Math.max(1, area.coordinations.length);
    return `${count * 340 + (count - 1) * 40}px`;
  }).join(" ");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [showTerra, setShowTerra] = useState(true);
  const terraAction = `${showTerra ? "Ocultar" : "Mostrar"} ${previewRoot.name}`;
  const managerCounts = useMemo(() => managerTotals(hierarchy), [hierarchy]);
  const branches = visibleHierarchy.flatMap(area => [String(area.key), ...area.coordinations.map(c => `${area.key}-${c.key}`)]);
  const allOpen = branches.every(id => expanded.has(id));
  const [showSituations, setShowSituations] = useState(true);
  const [background, setBackground] = useState<OrganogramBackground>(() => {
    try { return localStorage.getItem("team-organogram-background") === "white" ? "white" : "pattern"; }
    catch { return "pattern"; }
  });
  const [exportOpen, setExportOpen] = useState(false);
  const [journeyChoice, setJourneyChoice] = useState<{ name: string; assignments: TeamMember[] } | null>(null);
  const [networkSelection, setNetworkSelection] = useState<{ member: TeamMember | PreviewMember; kind: TeamNetworkKind } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [autoFit, setAutoFit] = useState(Boolean(focus));
  const [fitRevision, setFitRevision] = useState(0);
  const [panning, setPanning] = useState(false);
  const [geometry, setGeometry] = useState({ width: 0, height: 0, viewportWidth: 0, viewportHeight: 0 });
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const networkTriggerRef = useRef<HTMLButtonElement | null>(null);
  const dragRef = useRef<{ pointerId: number; x: number; y: number; left: number; top: number } | null>(null);
  const anchorRef = useRef<{ x: number; y: number; contentX: number; contentY: number } | null>(null);
  const left = Math.max(0, (geometry.viewportWidth - geometry.width * zoom) / 2);
  useEffect(() => {
    try { localStorage.setItem("team-organogram-background", background); } catch { /* Optional preference; the screen remains usable without storage. */ }
  }, [background]);
  const getScene = useCallback(() => {
    if (!canvasRef.current) return Promise.reject(new Error("Aguarde o organograma carregar."));
    return captureOrganogramScene(canvasRef.current, background);
  }, [background]);
  useLayoutEffect(() => {
    anchorRef.current = null;
    dragRef.current = null;
    setPanning(false);
    setAutoFit(preview || peerView || Boolean(focus));
    setExpanded(new Set(focus && preview ? [String(focus.area), ...(focus.coordination == null ? [] : [`${focus.area}-${focus.coordination}`])] : []));
    setZoom(1);
    setFitRevision((current) => current + 1);
    if (viewportRef.current) {
      viewportRef.current.scrollLeft = 0;
      viewportRef.current.scrollTop = 0;
    }
  }, [focus, preview, peerView]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const canvas = canvasRef.current;
    if (!viewport || !canvas) return;
    const measure = () => {
      const next = { width: canvas.offsetWidth, height: canvas.offsetHeight, viewportWidth: viewport.clientWidth, viewportHeight: viewport.clientHeight };
      setGeometry((previous) => Object.keys(next).every((key) => previous[key] === next[key]) ? previous : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [focus?.area, focus?.coordination]);

  useLayoutEffect(() => {
    if (!autoFit || !geometry.width || !geometry.height) return;
    setZoom(Math.max(0.15, Math.min(1, (geometry.viewportWidth - 32) / geometry.width, (geometry.viewportHeight - 112) / geometry.height)));
  }, [autoFit, geometry, fitRevision]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const anchor = anchorRef.current;
    if (anchor) {
      viewport.scrollLeft = left + anchor.contentX * zoom - anchor.x;
      viewport.scrollTop = 88 + anchor.contentY * zoom - anchor.y;
      anchorRef.current = null;
    } else if (autoFit) {
      viewport.scrollLeft = Math.max(0, (geometry.width * zoom - geometry.viewportWidth) / 2);
      viewport.scrollTop = 0;
    }
  }, [zoom, left, geometry, autoFit, fitRevision]);

  const changeZoom = useCallback((requested: number, x?: number, y?: number) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const next = Math.max(0.15, Math.min(2, requested));
    if (next === zoom) return;
    const anchorX = x ?? viewport.clientWidth / 2;
    const anchorY = y ?? viewport.clientHeight / 2;
    anchorRef.current = {
      x: anchorX, y: anchorY,
      contentX: (viewport.scrollLeft + anchorX - left) / zoom,
      contentY: (viewport.scrollTop + anchorY - 88) / zoom,
    };
    setAutoFit(false);
    setZoom(next);
  }, [zoom, left]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const bounds = viewport.getBoundingClientRect();
      changeZoom(zoom * Math.exp(-event.deltaY * 0.002), event.clientX - bounds.left, event.clientY - bounds.top);
    };
    viewport.addEventListener("wheel", wheel, { passive: false });
    return () => viewport.removeEventListener("wheel", wheel);
  }, [zoom, changeZoom]);

  const startPan = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" || event.button !== 0 || (event.target as Element).closest("button")) return;
    const viewport = event.currentTarget;
    dragRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop };
    viewport.setPointerCapture(event.pointerId);
    setPanning(true);
    event.preventDefault();
  };
  const movePan = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.currentTarget.scrollLeft = drag.left - (event.clientX - drag.x);
    event.currentTarget.scrollTop = drag.top - (event.clientY - drag.y);
  };
  const endPan = (event: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setPanning(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const toggleBranch = (id: string) => {
    setAutoFit(true);
    setExpanded(previous => {
      const next = new Set(previous);
      if (next.has(id)) {
        for (const key of previous) if (key === id || key.startsWith(id + "-")) next.delete(key);
      } else next.add(id);
      return next;
    });
  };
  const openPreviewJourney = (person: PreviewMember | typeof previewRoot) => {
    const owner = "owner" in person ? person.owner : person;
    const commercialKey = "owner" in person && person.level === 3 ? person.owner.key : null;
    const assignments = previewAssignments(members, owner, commercialKey);
    if (assignments.length === 1) onSelect(assignments[0].id);
    else setJourneyChoice({ name: person.name, assignments });
  };
  const person = (member: ChartMember) => (
    <PersonCard key={member.id} member={member} context={!preview && !peerView && !matchIds.has(member.id)} showSituations={showSituations} showPortfolio={showPortfolio && !("readOnly" in member)}
      onOpenJourney={() => {
        if ("counts" in member) openPreviewJourney(member);
        else if ("situation" in member) onSelect(member.id);
      }}
      totals={managerCounts.get(member.id)}
      expanded={preview && member.level !== 3 ? expanded.has(member.id) : undefined}
      onExpand={preview && member.level !== 3 ? () => toggleBranch(member.id) : undefined}
      counts={"counts" in member ? member.counts : networkById.get(member.id)} network={preview ? simulation.data : network.data} networkLoading={!preview && network.isPending}
      onNetwork={(kind, trigger) => { if ("readOnly" in member) return; networkTriggerRef.current = trigger; setNetworkSelection({ member, kind }); }} />
  );
  const areaLabel = (area: typeof hierarchy[number]) => (
    <button type="button" className="tm-org-area-label tm-org-region-trigger"
      aria-label={`Abrir organograma de ${area.label}`} onClick={() => onFocus({ area: area.key })}>{area.label}</button>
  );
  const coordinationLabel = (area: typeof hierarchy[number], coordination: typeof area.coordinations[number]) => (
    <button type="button" className="tm-org-area-label tm-org-coordination-label tm-org-region-trigger"
      aria-label={`Abrir organograma de ${coordination.label}, ${area.label}`}
      onClick={() => onFocus({ area: area.key, coordination: coordination.key })}>{coordination.label}</button>
  );

  const renderArea = (area: typeof hierarchy[number]) => (
    <section className="tm-org-area" key={area.key} aria-label={area.label}>
      {!peerView && <div className="tm-org-root">
        {areaLabel(area)}
        {area.managers.length ? area.managers.map(person) : <UnavailableManager level={5} />}
      </div>}
      {(!preview || expanded.has(String(area.key))) && area.coordinations.length > 0 && (
        <ul className={peerView ? "tm-org-branches tm-org-peers" : "tm-org-branches"} aria-label={`Equipes de ${area.label}`}>
          {area.coordinations.map((coordination) => (
            <li className="tm-org-branch" key={coordination.key}>
              <div className="tm-org-branch__head">
                {peerView ? <h3>{coordination.label}</h3> : coordinationLabel(area, coordination)}
                {coordination.managers.length ? coordination.managers.map(person) : <UnavailableManager level={4} />}
              </div>
              {(!preview || expanded.has(`${area.key}-${coordination.key}`)) && coordination.members.length > 0 && (
                <ul className="tm-org-reports" aria-label={`Gerentes comerciais de ${coordination.label}`}>
                  {Array.from({ length: Math.min(4, coordination.members.length) }, (_, column) => (
                    <li className="tm-org-report-column" key={column}>
                      <ul className="tm-org-report-stack">
                        {coordination.members.filter((_, index) => index % Math.min(4, coordination.members.length) === column)
                          .map((member) => <li key={member.id}>{person(member)}</li>)}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <div className="tm-org" data-background={background} data-view={focus ? "region" : "overview"}>
      <div className="tm-org-controls" role="toolbar" aria-label="Controles do organograma">
        <HierarchyViewSelector compact preview={preview} onChange={onTogglePreview} />
        {preview && <button type="button" className="tm-org-control tm-org-terra-toggle"
          title={terraAction} aria-label={terraAction} onClick={() => setShowTerra(value => !value)}>
          {showTerra ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>}
        {peerView && (peers.isLoading || peers.isError) && <span className="tm-org-peer-note" role="status">
          {peers.isError ? "Não foi possível atualizar os colegas." : "Carregando equipe…"}
        </span>}
        {visibleHierarchy.length > 0 && <>
        {preview && <button type="button" className="tm-org-control" aria-pressed={allOpen}
          onClick={() => { setAutoFit(true); setExpanded(new Set(allOpen ? [] : branches)); }}>
          <Users size={16} aria-hidden="true" />{allOpen ? "Recolher todos" : "Mostrar todos os comerciais"}
        </button>}
        <button type="button" className="tm-org-control" aria-pressed={background === "white"} onClick={() => setBackground((current) => current === "white" ? "pattern" : "white")}>
          <PaintBucket size={16} aria-hidden="true" />{background === "white" ? "Fundo pontilhado" : "Fundo branco"}
        </button>
        <button type="button" className="tm-org-control" aria-pressed={!showPortfolio} onClick={() => setShowPortfolio(current => !current)}>
          {showPortfolio ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
          {showPortfolio ? "Ocultar carteira" : "Mostrar carteira"}
        </button>
        {!preview && <button type="button" className="tm-org-control" aria-pressed={!showSituations} onClick={() => setShowSituations((current) => !current)}>
          {showSituations ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
          {showSituations ? "Ocultar situações" : "Mostrar situações"}
        </button>}
        <div className="tm-org-zoom-controls">
          <button type="button" aria-label="Diminuir zoom" disabled={zoom <= 0.15} onClick={() => changeZoom(zoom - 0.1)}><Minus size={17} /></button>
          <button type="button" className="tm-org-zoom-value" aria-label={`Zoom ${Math.round(zoom * 100)}%. Restaurar para 100%`} onClick={() => changeZoom(1)}>{Math.round(zoom * 100)}%</button>
          <button type="button" aria-label="Aumentar zoom" disabled={zoom >= 2} onClick={() => changeZoom(zoom + 0.1)}><Plus size={17} /></button>
        </div>
        <button type="button" className="tm-org-control" onClick={() => { setAutoFit(true); setFitRevision((current) => current + 1); }}>
          <Maximize size={16} aria-hidden="true" />Ajustar à tela
        </button>
        <button type="button" className="tm-org-control" onClick={() => setExportOpen(true)}><FileDown size={16} aria-hidden="true" />Exportar / imprimir</button>
        </>}
      </div>
      <div className={`tm-org-viewport ${panning ? "is-panning" : ""}`} ref={viewportRef}
        tabIndex={0} role="region" aria-label="Estrutura hierárquica da equipe, com rolagem horizontal"
        onPointerDown={startPan} onPointerMove={movePan} onPointerUp={endPan} onPointerCancel={endPan}
        onLostPointerCapture={() => { dragRef.current = null; setPanning(false); }}>
        <div className="tm-org-stage" style={{ width: geometry.width * zoom, height: geometry.height * zoom + 112 }}>
        <div className={`tm-org-canvas ${!focus && !preview && !peerView ? "tm-org-canvas--overview" : ""}`} ref={canvasRef} style={{ transform: `scale(${zoom})`, left }}>
          {!visibleHierarchy.length ? null : !focus && !preview && !peerView ? <>
            <section className="tm-org-overview-level" aria-label="Gerentes de gestão">
              <h2 className="tm-org-level-title">Ger. Gestão</h2>
              <p className="tm-org-level-hint">Selecione a faixa vermelha para abrir o organograma da região.</p>
              <div className="tm-org-overview-row" style={{ gridTemplateColumns: overviewColumns }}>
                {hierarchy.map((area) => <div className={`tm-org-overview-tile tm-org-overview-area ${area.coordinations.length ? "tm-org-overview-area--linked" : ""}`} data-area-key={area.key} key={area.key}>
                  {areaLabel(area)}
                  {area.managers.length ? area.managers.map(person) : <UnavailableManager level={5} />}
                </div>)}
              </div>
            </section>
            <section className="tm-org-overview-level" aria-label="Gerentes comerciais III">
              <h2 className="tm-org-level-title">Ger. Comercial III</h2>
              <div className="tm-org-overview-row" style={{ gridTemplateColumns: overviewColumns }}>
                {hierarchy.map((area) => <div className={`tm-org-overview-coordination-group ${!area.coordinations.length ? "is-empty" : ""}`} data-area-key={area.key} key={area.key}>
                  {area.coordinations.map((coordination) => <div className="tm-org-overview-tile tm-org-overview-coordination-tile" key={coordination.key}>
                    {coordinationLabel(area, coordination)}
                    {coordination.managers.length ? coordination.managers.map(person) : <UnavailableManager level={4} />}
                    <span className="tm-org-overview-parent">{area.label}</span>
                  </div>)}
                </div>)}
              </div>
            </section>
          </> : preview && showTerra ? (
            <section className="tm-org-area" aria-label="Prévia 2027">
              <div className="tm-org-root">
                <div className="tm-org-person">
                  <button type="button" className="tm-org-person__open" aria-label={`Abrir jornada de ${previewRoot.name}`}
                    onClick={() => openPreviewJourney(previewRoot)}>
                    <span className="tm-org-person__content">
                      <span className="tm-org-avatar" aria-hidden="true"><span>RJ</span></span>
                      <span className="tm-org-person__name"><span>Rafael Terra</span><strong>Junqueira</strong></span>
                    </span>
                  </button>
                  <ManagerBadge totals={managerCounts.get("terra")!} preview />
                </div>
              </div>
              <ul className="tm-org-branches" aria-label="Gerência Sênior">
                {visibleHierarchy.map(area => <li className="tm-org-branch" key={area.key}>{renderArea(area)}</li>)}
              </ul>
            </section>
          ) : visibleHierarchy.map(renderArea)}
        </div>
        </div>
      </div>
      {visibleHierarchy.length ? <div className="tm-org-pan-hint"><Move size={14} aria-hidden="true" />Arraste o fundo para mover · Role o mouse para dar zoom</div>
        : <div className="tm-org-message tm-org-empty" role="status">
          {!preview ? "Nenhum funcionário vinculado nesta hierarquia." : simulation.isPending ? "Carregando prévia de 2027…"
            : simulation.isError ? <><p>Não foi possível carregar a prévia de 2027.</p>
              <button className="tm-btn" onClick={() => void simulation.refetch()}>Tentar novamente</button></>
            : "Nenhuma agência disponível nesta prévia para o seu acesso."}
        </div>}
      <TeamOrganogramExportDialog open={exportOpen} onOpenChange={setExportOpen} getScene={getScene} suggestedFilename={exportFilename} />
      {journeyChoice && <Dialog open onOpenChange={open => { if (!open) setJourneyChoice(null); }}>
        <DialogContent className="tm-detail">
          <DialogHeader>
            <span className="tm-eyebrow">PRÉVIA 2027</span>
            <DialogTitle>Jornada do funcionário</DialogTitle>
            <DialogDescription>{journeyChoice.assignments.length
              ? `Escolha o vínculo de ${journeyChoice.name} para consultar a jornada.`
              : `Jornada indisponível para ${journeyChoice.name}. Nenhum vínculo ativo foi encontrado na equipe que você pode consultar.`}</DialogDescription>
          </DialogHeader>
          {journeyChoice.assignments.map(link => <button type="button" className="tm-btn" key={link.id}
            onClick={() => { setJourneyChoice(null); onSelect(link.id); }}>
            {link.name} · Funcional {link.employeeId} · {link.label}
          </button>)}
          <div className="tm-dialog-actions">
            <button type="button" className="tm-btn" onClick={() => setJourneyChoice(null)}>Fechar</button>
          </div>
        </DialogContent>
      </Dialog>}
      {networkSelection && <TeamNetworkDialog key={`${networkSelection.member.id}:${networkSelection.kind}`}
        member={networkSelection.member} kind={networkSelection.kind} onClose={() => setNetworkSelection(null)}
        onRestoreFocus={() => networkTriggerRef.current?.focus({ preventScroll: true })} />}
    </div>
  );
}
