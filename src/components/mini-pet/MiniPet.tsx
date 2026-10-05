import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { EyeOff, Moon, Play, X } from 'lucide-react';
import { choosePetDestination, findPetHome, isPetPathClear, isPetPositionFree, type PetPoint, type PetWorld } from '@/lib/miniPet';
import './miniPet.css';
import type { ExpressinhoReport } from '@/lib/expressinhoInsights';
import ExpressinhoInsights from './ExpressinhoInsights';

type Preference = 'active' | 'resting' | 'hidden';
type Pose = 'idle' | 'walking' | 'waving' | 'resting' | 'jumping';
const STORAGE_KEY = 'mapa-mini-igor-v1';
const MOTION_KEY = 'mapa-mini-igor-movimento-v1';
const SPRITES = `${import.meta.env.BASE_URL}mini-pet/mini-igor-sprites.png`;
const WALK_SPRITES = `${import.meta.env.BASE_URL}mini-pet/expressinho-walk-v2.png`;
const WALK_FRAMES = 12;
// One two-step cycle covers 48 CSS pixels, keeping cadence tied to actual travel.
const WALK_STRIDE = 48;
// Generated rows have slightly different sole baselines; align their planted feet.
const WALK_ROW_OFFSETS = [0, 1.05, 2.74];
const WIDTH = 72;
const REACTIONS: { pose: Pose; duration: number; text?: string }[] = [
  { pose: 'waving', duration: 2600, text: 'Oi! Vim te fazer companhia.' },
  { pose: 'jumping', duration: 700, text: 'Um pulinho de alegria!' },
  { pose: 'idle', duration: 2000 },
  { pose: 'resting', duration: 6200, text: 'Pausinha rápida... já volto.' },
  { pose: 'idle', duration: 1600 },
  { pose: 'waving', duration: 2300, text: 'Vou explorar mais um pouquinho.' },
];

function readPreference(): Preference {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'resting' || value === 'hidden' ? value : 'active';
  } catch { return 'active'; }
}

/** Autonomous decorative companion. Navigation never depends on user commands. */
export default function MiniPet({ performance = null }: { performance?: ExpressinhoReport | null }) {
  const [preference, setPreference] = useState<Preference>(readPreference);
  const [ready, setReady] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [speech, setSpeech] = useState<string | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [motionEnabled, setMotionEnabled] = useState(() => {
    try { return localStorage.getItem(MOTION_KEY) === 'enabled'; } catch { return false; }
  });
  const motionPaused = reducedMotion && !motionEnabled;
  const [pageVisible, setPageVisible] = useState(() => !document.hidden);
  const [world, setWorld] = useState<PetWorld | null>(null);
  const [hasSpace, setHasSpace] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const mover = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const speechBubble = useRef<HTMLDivElement>(null);
  const layoutBubbles = useRef<(() => void) | null>(null);
  const performanceRef = useRef(performance);
  performanceRef.current = performance;
  const insightIndex = useRef(0);
  const restore = useRef<HTMLButtonElement>(null);
  const position = useRef<PetPoint | null>(null);
  const direction = useRef(-1);
  const life = useRef({ pose: 'idle' as Pose, until: 0, target: null as PetPoint | null, speed: 48, reaction: 0, nextSpeechAt: 0, walkedDistance: 0 });
  const returningFocus = useRef(false);
  const menuId = useId();

  useEffect(() => { setSpeech(null); insightIndex.current = 0; }, [performance?.key]);
  useEffect(() => {
    const observer = new ResizeObserver(() => layoutBubbles.current?.());
    if (menu.current) observer.observe(menu.current);
    if (speechBubble.current) observer.observe(speechBubble.current);
    layoutBubbles.current?.();
    return () => observer.disconnect();
  }, [menuOpen, speech, performance?.key]);

  useEffect(() => {
    let loaded = 0;
    const images = [SPRITES, WALK_SPRITES].map((src) => {
      const image = new Image();
      image.onload = () => { if (++loaded === 2) setReady(true); };
      image.src = src;
      return image;
    });
    return () => { images.forEach((image) => { image.onload = null; }); };
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const motionChanged = () => setReducedMotion(media.matches);
    const visibilityChanged = () => setPageVisible(!document.hidden);
    media.addEventListener('change', motionChanged);
    document.addEventListener('visibilitychange', visibilityChanged);
    return () => {
      media.removeEventListener('change', motionChanged);
      document.removeEventListener('visibilitychange', visibilityChanged);
    };
  }, []);

  useEffect(() => {
    if (!ready || !pageVisible) return;
    const workspace = root.current?.parentElement;
    if (!workspace) return;
    const measure = () => {
      const bounds = workspace.getBoundingClientRect();
      const obstacles = Array.from(workspace.querySelectorAll<HTMLElement>(
        'button, input, select, [role="dialog"], [role="complementary"], [data-tutorial="main-navigation"], .programs-hud, .programs-hud__detail, [data-route-planner-bottom-dock], [data-map-bottom-controls]'
      )).filter((element) => !root.current?.contains(element) && element.getClientRects().length > 0)
        .map((element) => element.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0)
        .map((rect) => ({ left: rect.left - bounds.left, top: rect.top - bounds.top, right: rect.right - bounds.left, bottom: rect.bottom - bounds.top }));
      const next: PetWorld = { width: bounds.width, height: bounds.height, obstacles };
      setWorld((previous) => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(workspace);
    const timer = window.setInterval(measure, 1000);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.clearInterval(timer);
      window.removeEventListener('resize', measure);
    };
  }, [ready, pageVisible]);

  useEffect(() => {
    if (!world || !mover.current) return;
    const node = mover.current;
    const currentLife = life.current;
    // Relocate only if a newly opened panel or a resize occupies the current position.
    if (preference === 'hidden' || !position.current || !isPetPositionFree(position.current, world)) {
      position.current = findPetHome(world, preference === 'hidden' ? undefined : position.current ?? undefined);
      currentLife.target = null;
    }
    setHasSpace(!!position.current);
    if (!position.current) return;
    const arrangeBubbles = () => {
      const point = position.current!;
      const bubbleWidth = performanceRef.current ? 280 : 226;
      const bubbleLeft = Math.max(8 - point.x, Math.min((WIDTH - bubbleWidth) / 2, world.width - point.x - bubbleWidth - 8));
      node.style.setProperty('--pet-bubble-left', `${bubbleLeft}px`);
      node.style.setProperty('--pet-bubble-max-height', `${Math.max(120, world.height - 126)}px`);
      const menuHeight = (menu.current?.offsetHeight ?? (reducedMotion ? 200 : 153)) + 10;
      const speechHeight = (speechBubble.current?.offsetHeight ?? 88) + 10;
      const bubbleBelow = point.y < (menuOpen ? menuHeight : speechHeight) + 8;
      node.dataset.bubbleSide = bubbleBelow ? 'below' : 'above';
      node.style.setProperty('--pet-menu-top', `${bubbleBelow ? Math.min(110, world.height - point.y - menuHeight) : -menuHeight}px`);
      node.style.setProperty('--pet-speech-top', `${bubbleBelow ? Math.min(110, world.height - point.y - speechHeight) : -speechHeight}px`);
      node.style.setProperty('--pet-tail-left', `${Math.max(16, Math.min(bubbleWidth - 24, WIDTH / 2 - bubbleLeft - 7))}px`);
    };
    layoutBubbles.current = arrangeBubbles;
    const paint = (pose: Pose) => {
      const point = position.current!;
      node.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`;
      node.dataset.pose = pose;
      node.dataset.direction = direction.current < 0 ? 'left' : 'right';
      if (pose === 'walking') {
        const walkFrame = Math.floor(currentLife.walkedDistance % WALK_STRIDE / WALK_STRIDE * WALK_FRAMES);
        if (node.dataset.walkFrame !== String(walkFrame)) {
          node.dataset.walkFrame = String(walkFrame);
          node.style.setProperty('--pet-walk-column', `${walkFrame % 4 * 100 / 3}%`);
          node.style.setProperty('--pet-walk-row', `${Math.floor(walkFrame / 4) * 50}%`);
          node.style.setProperty('--pet-walk-offset-y', `${WALK_ROW_OFFSETS[Math.floor(walkFrame / 4)]}px`);
        }
      }
      arrangeBubbles();
      if (root.current) {
        root.current.dataset.state = pose;
        root.current.dataset.jumping = String(pose === 'jumping');
      }
    };
    const stopped = preference !== 'active' || motionPaused || hovered || focused || menuOpen || !pageVisible;
    if (stopped) {
      currentLife.target = null;
      currentLife.pose = 'idle';
      currentLife.until = 0;
      setSpeech(null);
      paint(menuOpen ? 'waving' : preference === 'resting' ? 'resting' : 'idle');
      return;
    }
    // Keep valid routes across layout measurements instead of restarting the pet each second.
    if (currentLife.target && !isPetPathClear(position.current, currentLife.target, world)) currentLife.target = null;
    if (!currentLife.target) {
      currentLife.pose = 'idle';
      currentLife.until = window.performance.now() + 850;
    }
    let frame = 0;
    let previousTime = 0;
    const arrive = (time: number) => {
      const reaction = REACTIONS[currentLife.reaction % REACTIONS.length];
      currentLife.reaction += 1;
      currentLife.target = null;
      currentLife.pose = reaction.pose === 'jumping' && !isPetPositionFree({ x: position.current!.x, y: position.current!.y - 28 }, world) ? 'idle' : reaction.pose;
      currentLife.until = time + reaction.duration + (reaction.pose === 'jumping' ? 0 : Math.random() * 1200);
      if (reaction.text && time >= currentLife.nextSpeechAt) {
        const report = performanceRef.current;
        setSpeech(report ? report.insights[insightIndex.current++ % report.insights.length].text : reaction.text);
        currentLife.nextSpeechAt = time + 120000;
      }
    };
    const tick = (time: number) => {
      const elapsed = previousTime ? Math.min(time - previousTime, 64) : 0;
      previousTime = time;
      if (currentLife.target) {
        const point = position.current!;
        const dx = currentLife.target.x - point.x;
        const dy = currentLife.target.y - point.y;
        const distance = Math.hypot(dx, dy);
        const travel = currentLife.speed * elapsed / 1000;
        if (distance <= travel) {
          currentLife.walkedDistance += distance;
          position.current = currentLife.target;
          arrive(time);
        } else {
          const next = { x: point.x + dx / distance * travel, y: point.y + dy / distance * travel };
          if (isPetPathClear(point, next, world)) {
            currentLife.walkedDistance += travel;
            position.current = next;
            if (Math.abs(dx) > 1) direction.current = dx < 0 ? -1 : 1;
            currentLife.pose = 'walking';
          } else {
            currentLife.target = null;
            currentLife.pose = 'idle';
            currentLife.until = time + 1000;
          }
        }
      } else if (time >= currentLife.until) {
        currentLife.target = choosePetDestination(world, position.current!);
        currentLife.speed = 42 + Math.random() * 16;
        currentLife.pose = currentLife.target ? 'walking' : 'idle';
        currentLife.until = time + 2500;
      }
      paint(currentLife.pose);
      frame = requestAnimationFrame(tick);
    };
    paint(currentLife.pose);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [world, preference, motionPaused, reducedMotion, hovered, focused, menuOpen, pageVisible]);

  useEffect(() => {
    if (!speech) return;
    const timeout = window.setTimeout(() => setSpeech(null), performanceRef.current ? 8000 : 3800);
    return () => window.clearTimeout(timeout);
  }, [speech, performance?.key]);

  useEffect(() => {
    if (!menuOpen) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setMenuOpen(false); button.current?.focus(); }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!returningFocus.current) return;
    returningFocus.current = false;
    if (preference === 'hidden') restore.current?.focus();
    else button.current?.focus();
  }, [preference]);

  const changePreference = (next: Preference) => {
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* Still works without browser storage. */ }
    returningFocus.current = true;
    setPreference(next);
    setMenuOpen(false);
    setHovered(false);
    setFocused(false);
  };

  const enableMotion = () => {
    try { localStorage.setItem(MOTION_KEY, 'enabled'); } catch { /* Use the choice for this session. */ }
    setMotionEnabled(true);
    changePreference('active');
  };

  const followSystemMotion = () => {
    try { localStorage.removeItem(MOTION_KEY); } catch { /* Use the choice for this session. */ }
    setMotionEnabled(false);
    setMenuOpen(false);
  };

  return (
    <div ref={root} className="mini-pet" data-ready={ready && hasSpace} data-insights={!!performance} data-motion-override={motionEnabled} data-motion-paused={motionPaused} aria-label="Companheiro do mapa"
      style={{ visibility: ready && hasSpace ? 'visible' : 'hidden', '--mini-pet-sprites': `url("${SPRITES}")`, '--mini-pet-walk-sprites': `url("${WALK_SPRITES}")` } as CSSProperties}>
      <div ref={mover} className="mini-pet__mover"
        onPointerEnter={(event) => { if (event.pointerType === 'mouse') setHovered(true); }}
        onPointerLeave={() => setHovered(false)}
        onFocusCapture={(event) => setFocused(event.target.matches(':focus-visible'))}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) { setFocused(false); setMenuOpen(false); }
        }}>
        {preference === 'hidden' ? (
          <button ref={restore} className="mini-pet__restore" type="button" aria-label="Mostrar Expressinho" onClick={() => changePreference('active')}>
            <span className="mini-pet__avatar" aria-hidden="true" /><span>Expressinho</span>
          </button>
        ) : (
          <>
            <button ref={button} className="mini-pet__character" type="button" aria-label="Conversar com Expressinho"
              aria-expanded={menuOpen} aria-controls={menuOpen ? menuId : undefined}
              title={motionPaused ? 'Expressinho · movimento reduzido ativo; clique para ativar o passeio' : 'Expressinho · seu companheiro de passeio'} onClick={() => setMenuOpen((value) => !value)}>
              <span className="mini-pet__shadow" aria-hidden="true" />
              <span className="mini-pet__sprite" aria-hidden="true" />
              <span className="mini-pet__spark" aria-hidden="true">✦</span>
              <span className="mini-pet__sleep" aria-hidden="true">z z z</span>
            </button>
            {speech && !menuOpen && <div ref={speechBubble} className="mini-pet__speech" data-autonomous-speech aria-hidden="true">
              <span className="mini-pet__speech-name">Expressinho</span>
              {performance && <span className="mini-pet__speech-context">{performance.context}</span>}<p>{speech}</p>
            </div>}
            {menuOpen && <div ref={menu} id={menuId} className="mini-pet__menu" role="dialog" aria-label="Expressinho">
              <div className="mini-pet__menu-content">
              <div className="mini-pet__heading"><strong><span className="mini-pet__status-light" aria-hidden="true" />Expressinho</strong><button type="button" aria-label="Fechar conversa" onClick={() => { setMenuOpen(false); button.current?.focus(); }}><X size={14} aria-hidden="true" /></button></div>
              <p className="mini-pet__dialogue">{motionPaused ? 'Movimento reduzido do sistema ativo. Meu passeio está desativado.' : preference === 'resting' ? 'Só descansando um pouquinho...' : 'Oi! Estou passeando por aqui.'}</p>
              {performance && <ExpressinhoInsights report={performance} compact />}
              {motionPaused && <button type="button" className="mini-pet__action mini-pet__action--enable" onClick={enableMotion}><Play size={14} aria-hidden="true" />Ativar movimento do Expressinho</button>}
              {reducedMotion && motionEnabled && <button type="button" className="mini-pet__action" onClick={followSystemMotion}><Moon size={14} aria-hidden="true" />Usar movimento do sistema</button>}
              <button type="button" className="mini-pet__action" onClick={() => changePreference(preference === 'resting' ? 'active' : 'resting')}>
                {preference === 'resting' ? <Play size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />}
                {preference === 'resting' ? 'Retomar passeio' : 'Pausar passeio'}
              </button>
              <button type="button" className="mini-pet__action" onClick={() => changePreference('hidden')}><EyeOff size={14} aria-hidden="true" />Ocultar Expressinho</button>
              </div>
            </div>}
          </>
        )}
      </div>
    </div>
  );
}
