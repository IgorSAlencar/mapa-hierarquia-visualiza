import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Eye, EyeOff, FileDown, Maximize, Minus, Move, PaintBucket, Plus, Users } from "lucide-react";
import { buildTeamHierarchy, type TeamHierarchyFocus } from "@/lib/teamManagementHierarchy";
import { formatTeamDate, initials, LEVEL_LABEL, STATUS_LABEL, type TeamMember } from "@/lib/teamManagementApi";
import "./TeamOrganogram.css";
import TeamOrganogramExportDialog from "./TeamOrganogramExportDialog";
import { captureOrganogramScene, type OrganogramBackground } from "@/lib/teamOrganogramScene";

interface Props {
  members: TeamMember[];
  matches: TeamMember[];
  onSelect: (id: string) => void;
  focus: TeamHierarchyFocus | null;
  onFocus: (focus: TeamHierarchyFocus) => void;
}

function PersonCard({ member, context, showSituations, onSelect }: {
  member: TeamMember;
  context: boolean;
  showSituations: boolean;
  onSelect: Props["onSelect"];
}) {
  const next = [...member.scheduled].sort((a, b) => a.start.localeCompare(b.start))[0];
  const absent = member.situation.status !== "ativo";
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
    <button
      type="button"
      className={`tm-org-person ${member.level === 3 ? "tm-org-person--regional" : ""} ${context ? "tm-org-person--context" : ""}`}
      onClick={() => onSelect(member.id)}
      title={`Funcional ${member.employeeId}${context ? " · Contexto da hierarquia" : ""}`}
      aria-label={`Abrir jornada de ${member.name}, ${LEVEL_LABEL[member.level]}${showSituations ? `, ${STATUS_LABEL[member.situation.status]}` : ""}${context ? ", contexto da hierarquia" : ""}`}
    >
      <span className="tm-org-person__content" ref={contentRef}>
        <span className="tm-org-avatar" aria-hidden="true"><span>{initials(member.name)}</span></span>
        <span className="tm-org-person__copy" ref={copyRef} style={{ transform: `scale(${textScale})` }}>
        <span className="tm-org-person__name">
          {name.length > 0 && <span>{name.join(" ")}</span>}
          <strong>{lastName}</strong>
        </span>
        <span className="tm-org-role">{member.level === 3 ? member.label : LEVEL_LABEL[member.level]}</span>
        </span>
      </span>
      {showSituations && <span className="tm-org-person__meta">
        <span className="tm-org-person__situation">
          <span className={`tm-org-status tm-org-status--${member.situation.status}`}>
            {STATUS_LABEL[member.situation.status]}
          </span>
          {absent ? (
            <span>Retorno: {member.situation.returnDate ? formatTeamDate(member.situation.returnDate) : "a definir"}</span>
          ) : next ? (
            <span>{STATUS_LABEL[next.status]} em {formatTeamDate(next.start)}</span>
          ) : null}
        </span>
        {absent && (
          <span className="tm-org-person__period">
            {formatTeamDate(member.situation.start)} · {member.situation.end ? formatTeamDate(member.situation.end) : "Período indeterminado"}
          </span>
        )}
      </span>}
    </button>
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

export default function TeamOrganogram({ members, matches, onSelect, focus, onFocus }: Props) {
  const hierarchy = useMemo(() => buildTeamHierarchy(members, matches), [members, matches]);
  const visibleHierarchy = useMemo(() => focus ? hierarchy.filter((area) => area.key === focus.area).map((area) => ({
    ...area, coordinations: focus.coordination === undefined ? area.coordinations : area.coordinations.filter((coordination) => coordination.key === focus.coordination),
  })) : hierarchy, [hierarchy, focus]);
  const matchIds = useMemo(() => new Set(matches.map((m) => m.id)), [matches]);
  const overviewColumns = hierarchy.map((area) => {
    const count = Math.max(1, area.coordinations.length);
    return `${count * 340 + (count - 1) * 40}px`;
  }).join(" ");
  const [showSituations, setShowSituations] = useState(true);
  const [background, setBackground] = useState<OrganogramBackground>(() => {
    try { return localStorage.getItem("team-organogram-background") === "white" ? "white" : "pattern"; }
    catch { return "pattern"; }
  });
  const [exportOpen, setExportOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [autoFit, setAutoFit] = useState(Boolean(focus));
  const [fitRevision, setFitRevision] = useState(0);
  const [panning, setPanning] = useState(false);
  const [geometry, setGeometry] = useState({ width: 0, height: 0, viewportWidth: 0, viewportHeight: 0 });
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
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
    setAutoFit(Boolean(focus));
    setZoom(1);
    setFitRevision((current) => current + 1);
    if (viewportRef.current) {
      viewportRef.current.scrollLeft = 0;
      viewportRef.current.scrollTop = 0;
    }
  }, [focus?.area, focus?.coordination]);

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
  const person = (member: TeamMember) => (
    <PersonCard key={member.id} member={member} context={!matchIds.has(member.id)} showSituations={showSituations} onSelect={onSelect} />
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

  return (
    <div className="tm-org" data-background={background} data-view={focus ? "region" : "overview"}>
      <div className="tm-org-controls" role="toolbar" aria-label="Controles do organograma">
        <button type="button" className="tm-org-control" aria-pressed={background === "white"} onClick={() => setBackground((current) => current === "white" ? "pattern" : "white")}>
          <PaintBucket size={16} aria-hidden="true" />{background === "white" ? "Fundo pontilhado" : "Fundo branco"}
        </button>
        <button type="button" className="tm-org-control" aria-pressed={!showSituations} onClick={() => setShowSituations((current) => !current)}>
          {showSituations ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
          {showSituations ? "Ocultar situações" : "Mostrar situações"}
        </button>
        <div className="tm-org-zoom-controls">
          <button type="button" aria-label="Diminuir zoom" disabled={zoom <= 0.15} onClick={() => changeZoom(zoom - 0.1)}><Minus size={17} /></button>
          <button type="button" className="tm-org-zoom-value" aria-label={`Zoom ${Math.round(zoom * 100)}%. Restaurar para 100%`} onClick={() => changeZoom(1)}>{Math.round(zoom * 100)}%</button>
          <button type="button" aria-label="Aumentar zoom" disabled={zoom >= 2} onClick={() => changeZoom(zoom + 0.1)}><Plus size={17} /></button>
        </div>
        <button type="button" className="tm-org-control" onClick={() => { setAutoFit(true); setFitRevision((current) => current + 1); }}>
          <Maximize size={16} aria-hidden="true" />Ajustar à tela
        </button>
        <button type="button" className="tm-org-control" onClick={() => setExportOpen(true)}><FileDown size={16} aria-hidden="true" />Exportar / imprimir</button>
      </div>
      <div className={`tm-org-viewport ${panning ? "is-panning" : ""}`} ref={viewportRef}
        tabIndex={0} role="region" aria-label="Estrutura hierárquica da equipe, com rolagem horizontal"
        onPointerDown={startPan} onPointerMove={movePan} onPointerUp={endPan} onPointerCancel={endPan}
        onLostPointerCapture={() => { dragRef.current = null; setPanning(false); }}>
        <div className="tm-org-stage" style={{ width: geometry.width * zoom, height: geometry.height * zoom + 112 }}>
        <div className={`tm-org-canvas ${!focus ? "tm-org-canvas--overview" : ""}`} ref={canvasRef} style={{ transform: `scale(${zoom})`, left }}>
          {!focus ? <>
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
          </> : visibleHierarchy.map((area) => (
            <section className="tm-org-area" key={area.key} aria-label={area.label}>
              <div className="tm-org-root">
                {areaLabel(area)}
                {area.managers.length ? area.managers.map(person) : <UnavailableManager level={5} />}
              </div>
              {area.coordinations.length > 0 && (
                <ul className="tm-org-branches" aria-label={`Equipes de ${area.label}`}>
                  {area.coordinations.map((coordination) => (
                    <li className="tm-org-branch" key={coordination.key}>
                      <div className="tm-org-branch__head">
                        {coordinationLabel(area, coordination)}
                        {coordination.managers.length ? coordination.managers.map(person) : <UnavailableManager level={4} />}
                      </div>
                      {coordination.members.length > 0 && (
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
          ))}
        </div>
        </div>
      </div>
      <div className="tm-org-pan-hint"><Move size={14} aria-hidden="true" />Arraste o fundo para mover · Role o mouse para dar zoom</div>
      <TeamOrganogramExportDialog open={exportOpen} onOpenChange={setExportOpen} getScene={getScene} />
    </div>
  );
}
