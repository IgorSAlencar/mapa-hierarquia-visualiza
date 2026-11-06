import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { Minus, Moon, Play, X } from 'lucide-react';
import { isPetPathClear, isPetPositionFree, type PetPoint, type PetWorld } from '@/lib/miniPet';
import { chooseCalmDestination, chooseHorizontalDestination, findHorizontalHome, planObstacleCrossing, sampleObstacleCrossing, crossingStillExists, supportingPlatform, type ObstacleCrossing } from '@/lib/expressinhoPlatformer';
import { collectExpressinhoObstacles } from '@/lib/expressinhoObstacles';
import { drawExpressinhoClimb } from '@/lib/expressinhoClimbFrames';
import './miniPet.css';
import type { ExpressinhoReport } from '@/lib/expressinhoInsights';
import ExpressinhoInsights from './ExpressinhoInsights';
import { EXPRESSINHO_PORTRAIT, ExpressinhoPortrait } from './ExpressinhoDialogue';

type Preference = 'active' | 'resting' | 'hidden';
type Pose = 'idle' | 'walking' | 'waving' | 'resting' | 'climbing';
const STORAGE_KEY = 'mapa-mini-igor-v1';
const MOTION_KEY = 'mapa-mini-igor-movimento-v1';
const SPRITES = `${import.meta.env.BASE_URL}mini-pet/mini-igor-sprites.png`;
const WALK_SPRITES = `${import.meta.env.BASE_URL}mini-pet/expressinho-walk-v2.png`;
const CLIMB_SPRITES = `${import.meta.env.BASE_URL}mini-pet/expressinho-climb-v1.png`;
const WALK_FRAMES = 12;
// One two-step cycle covers 48 CSS pixels, keeping cadence tied to actual travel.
const WALK_STRIDE = 48;
// Generated rows have slightly different sole baselines; align their planted feet.
const WALK_ROW_OFFSETS = [0, 1.05, 2.74];
const WIDTH = 72;
const FIRST_WALK_DELAY = 30000;
const REST_BETWEEN_WALKS = 30000;
const REACTIONS: { pose: Pose; duration: number; text?: string }[] = [
  { pose: 'waving', duration: 2600, text: 'Oi! Vim te fazer companhia.' },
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
  const floorY = useRef<number | null>(null);
  const measuredWorld = useRef<PetWorld | null>(null);
  const climbCanvas = useRef<HTMLCanvasElement>(null);
  const climbImage = useRef<HTMLImageElement | null>(null);
  const direction = useRef(-1);
  const life = useRef({ pose: 'idle' as Pose, until: 0, reactionUntil: 0, roamGoal: null as PetPoint | null, target: null as PetPoint | null, approach: null as ObstacleCrossing | null, crossing: null as ObstacleCrossing | null, crossingElapsed: 0, climbFrame: 0, groundOffset: 0, speed: 26, reaction: 0, nextSpeechAt: 0, walkedDistance: 0 });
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
    const images = [SPRITES, WALK_SPRITES, CLIMB_SPRITES, EXPRESSINHO_PORTRAIT].map((src) => {
      const image = new Image();
      image.onload = () => { if (++loaded === 4) setReady(true); };
      if (src === CLIMB_SPRITES) climbImage.current = image;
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
      const obstacles = collectExpressinhoObstacles(workspace, root.current);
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
    const layoutChanged = measuredWorld.current !== world;
    measuredWorld.current = world;
    const crossingValid = currentLife.crossing && crossingStillExists(currentLife.crossing, world);
    const unsupported = position.current && !currentLife.crossing && Math.abs(position.current.y - (world.height - 108)) > .5 && !supportingPlatform(world, position.current);
    // Hand contact intentionally overlaps the obstacle edge. Preserve an ongoing
    // climb across measurements and pauses; rehome only when its platform changes.
    const stranded = layoutChanged && position.current && !currentLife.crossing && !chooseHorizontalDestination(world, position.current, () => .5);
    if (preference === 'hidden' || !position.current || unsupported || stranded || (currentLife.crossing ? !crossingValid : !isPetPositionFree(position.current, world))) {
      const near = position.current ? { x: position.current.x, y: world.height - 108 } : undefined;
      position.current = findHorizontalHome(world, preference === 'hidden' ? undefined : near);
      floorY.current = position.current?.y ?? null;
      currentLife.target = null;
      currentLife.roamGoal = null;
      currentLife.approach = null;
      currentLife.crossing = null;
      currentLife.groundOffset = 0;
      currentLife.pose = 'idle';
      currentLife.until = 0;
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
      const support = supportingPlatform(world, point);
      if (!currentLife.crossing) currentLife.groundOffset = support ? 15 : 0;
      node.dataset.supported = String(!!support);
      node.dataset.supportLeft = support ? String(support.left) : '';
      node.dataset.supportRight = support ? String(support.right) : '';
      node.dataset.supportTop = support ? String(support.top) : '';
      node.style.transform = `translate(${point.x}px, ${point.y}px)`;
      node.dataset.pose = pose;
      node.dataset.direction = direction.current < 0 ? 'left' : 'right';
      node.dataset.crossing = currentLife.crossing ? sampleObstacleCrossing(currentLife.crossing, currentLife.crossingElapsed).phase : '';
      node.style.setProperty('--pet-ground-offset', `${currentLife.groundOffset}px`);
      if (pose === 'climbing' && climbCanvas.current && climbImage.current) {
        node.dataset.climbFrame = String(currentLife.climbFrame);
        drawExpressinhoClimb(climbCanvas.current, climbImage.current, currentLife.climbFrame);
      }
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
        root.current.dataset.jumping = String(!!currentLife.crossing && !stopped);
        root.current.dataset.traversing = String(!!currentLife.crossing);
        root.current.dataset.running = String(!stopped);
        root.current.dataset.floorY = String(floorY.current);
      }
    };
    const stopped = preference !== 'active' || motionPaused || hovered || focused || menuOpen || !pageVisible;
    if (stopped) {
      setSpeech(null);
      // Freeze both elapsed time and the exact pose while hanging on a ledge.
      paint(currentLife.crossing ? currentLife.pose : menuOpen ? 'waving' : preference === 'resting' ? 'resting' : 'idle');
      return;
    }
    // Keep valid routes across layout measurements instead of restarting the pet each second.
    if (!currentLife.crossing && currentLife.target) {
      const needsTraversal = position.current.y !== currentLife.target.y || !isPetPathClear(position.current, currentLife.target, world);
      currentLife.approach = needsTraversal ? planObstacleCrossing(world, position.current, currentLife.target) : null;
      if (needsTraversal && !currentLife.approach) currentLife.target = null;
    }
    if (!currentLife.target && !currentLife.crossing) {
      if (!currentLife.until) {
        currentLife.pose = 'idle';
        currentLife.until = window.performance.now() + FIRST_WALK_DELAY;
      }
    }
    let frame = 0;
    let idleTimer = 0;
    let previousTime = 0;
    const arrive = (time: number) => {
      const reaction = REACTIONS[currentLife.reaction % REACTIONS.length];
      currentLife.reaction += 1;
      currentLife.target = null;
      currentLife.approach = null;
      if (currentLife.roamGoal && Math.hypot(currentLife.roamGoal.x - position.current!.x, currentLife.roamGoal.y - position.current!.y) < 1) currentLife.roamGoal = null;
      currentLife.pose = reaction.pose;
      currentLife.reactionUntil = time + reaction.duration;
      currentLife.until = time + REST_BETWEEN_WALKS + Math.random() * 25000;
      if (reaction.text && time >= currentLife.nextSpeechAt) {
        const report = performanceRef.current;
        setSpeech(report ? report.insights[insightIndex.current++ % report.insights.length].text : reaction.text);
        currentLife.nextSpeechAt = time + 120000;
      }
    };
    const tick = (time: number) => {
      const elapsed = previousTime ? Math.min(time - previousTime, 64) : 0;
      previousTime = time;
      if (currentLife.crossing) {
        const previous = position.current!;
        currentLife.crossingElapsed += elapsed;
        const sample = sampleObstacleCrossing(currentLife.crossing, currentLife.crossingElapsed);
        position.current = sample.point;
        currentLife.climbFrame = sample.sprite;
        currentLife.groundOffset = sample.groundOffset;
        currentLife.pose = sample.walking ? 'walking' : 'climbing';
        if (sample.walking) currentLife.walkedDistance += Math.abs(sample.point.x - previous.x);
        if (sample.done) {
          currentLife.crossing = null;
          floorY.current = position.current.y;
          currentLife.groundOffset = 0;
          currentLife.pose = 'walking';
          currentLife.approach = currentLife.target && (position.current.y !== currentLife.target.y || !isPetPathClear(position.current, currentLife.target, world)) ? planObstacleCrossing(world, position.current, currentLife.target) : null;
        }
      } else if (currentLife.target) {
        const point = position.current!;
        const dx = currentLife.target.x - point.x;
        // Plan once per destination/layout, not on every animation frame.
        const crossing = currentLife.approach;
        const nextStop = crossing?.start ?? currentLife.target;
        const distance = Math.abs(nextStop.x - point.x);
        const travel = currentLife.speed * elapsed / 1000;
        if (Math.abs(dx) > 1) direction.current = dx < 0 ? -1 : 1;
        if (distance <= travel) {
          currentLife.walkedDistance += distance;
          position.current = { ...nextStop };
          if (crossing) {
            currentLife.crossing = crossing;
            currentLife.approach = null;
            currentLife.crossingElapsed = 0;
            currentLife.climbFrame = 0;
            currentLife.pose = 'climbing';
          } else arrive(time);
        } else {
          const next = { x: point.x + Math.sign(dx) * travel, y: point.y };
          if (isPetPathClear(point, next, world)) {
            currentLife.walkedDistance += travel;
            position.current = next;
            currentLife.pose = 'walking';
          } else {
            currentLife.target = null;
            currentLife.roamGoal = null;
            currentLife.approach = null;
            currentLife.pose = 'idle';
            currentLife.until = time + REST_BETWEEN_WALKS;
          }
        }
      } else if (time >= currentLife.until) {
        if (currentLife.roamGoal && (!isPetPositionFree(currentLife.roamGoal, world) || (currentLife.roamGoal.y !== world.height - 108 && !supportingPlatform(world, currentLife.roamGoal)))) currentLife.roamGoal = null;
        currentLife.roamGoal ??= chooseHorizontalDestination(world, position.current!);
        currentLife.target = chooseCalmDestination(world, position.current!, Math.random, currentLife.roamGoal);
        if (!currentLife.target) currentLife.roamGoal = null;
        currentLife.approach = currentLife.target && (position.current!.y !== currentLife.target.y || !isPetPathClear(position.current!, currentLife.target, world)) ? planObstacleCrossing(world, position.current!, currentLife.target) : null;
        currentLife.speed = 24 + Math.random() * 6;
        currentLife.pose = currentLife.target ? 'walking' : 'idle';
        currentLife.until = time + REST_BETWEEN_WALKS;
      } else if (time >= currentLife.reactionUntil) {
        currentLife.pose = 'idle';
      }
      paint(currentLife.pose);
      if (!currentLife.target && !currentLife.crossing && currentLife.until > time) {
        const nextChange = Math.min(currentLife.until, currentLife.reactionUntil > time ? currentLife.reactionUntil : currentLife.until);
        idleTimer = window.setTimeout(() => { frame = requestAnimationFrame(tick); }, Math.min(1000, Math.max(16, nextChange - time)));
      } else frame = requestAnimationFrame(tick);
    };
    paint(currentLife.pose);
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(idleTimer); };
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
          <button ref={restore} className="mini-pet__restore" type="button" aria-label="Mostrar Expressinho" title="Expressinho · retomar passeio" onClick={() => changePreference('active')}>
            <ExpressinhoPortrait />
          </button>
        ) : (
          <>
            <button ref={button} className="mini-pet__character" type="button" aria-label="Conversar com Expressinho"
              aria-expanded={menuOpen} aria-controls={menuOpen ? menuId : undefined}
              title={motionPaused ? 'Expressinho · movimento reduzido ativo; clique para ativar o passeio' : 'Expressinho · seu companheiro de passeio'} onClick={() => setMenuOpen((value) => !value)}>
              <span className="mini-pet__shadow" aria-hidden="true" />
              <span className="mini-pet__sprite" aria-hidden="true" />
              <canvas ref={climbCanvas} className="mini-pet__climb" width={216} height={288} aria-hidden="true" />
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
              <button type="button" className="mini-pet__action" onClick={() => changePreference('hidden')}><Minus size={14} aria-hidden="true" />Minimizar Expressinho</button>
              </div>
            </div>}
          </>
        )}
      </div>
    </div>
  );
}
