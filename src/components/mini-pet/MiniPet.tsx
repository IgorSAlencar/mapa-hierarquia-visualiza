import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { Minus, Moon, Play, X } from 'lucide-react';
import { isPetPathClear, isPetPositionFree, type PetPoint, type PetRect, type PetWorld } from '@/lib/miniPet';
import { advanceHorizontalWalk, chooseCalmDestination, chooseHorizontalDestination, findHorizontalHome, planExpressinhoDrop, sampleExpressinhoDrop, planObstacleCrossing, sampleObstacleCrossing, crossingStillExists, supportingPlatform, type ObstacleCrossing, type ExpressinhoDrop } from '@/lib/expressinhoPlatformer';
import { collectExpressinhoObstacles } from '@/lib/expressinhoObstacles';
import { drawExpressinhoClimb } from '@/lib/expressinhoClimbFrames';
import { drawExpressinhoHeld, expressinhoHeldFrame } from '@/lib/expressinhoHeldFrames';
import './miniPet.css';
import { pickExpressinhoAnnouncement, type ExpressinhoReport } from '@/lib/expressinhoInsights';
import ExpressinhoInsights from './ExpressinhoInsights';
import { EXPRESSINHO_PORTRAIT, ExpressinhoPortrait } from './ExpressinhoDialogue';

type Preference = 'active' | 'resting' | 'hidden';
type Pose = 'idle' | 'walking' | 'waving' | 'resting' | 'climbing' | 'held';
const STORAGE_KEY = 'mapa-mini-igor-v1';
const MOTION_KEY = 'mapa-mini-igor-movimento-v1';
const SPRITES = `${import.meta.env.BASE_URL}mini-pet/mini-igor-sprites.png`;
const WALK_SPRITES = `${import.meta.env.BASE_URL}mini-pet/expressinho-walk-v2.png`;
const CLIMB_SPRITES = `${import.meta.env.BASE_URL}mini-pet/expressinho-climb-v1.png`;
const HELD_SPRITES = `${import.meta.env.BASE_URL}mini-pet/expressinho-held-v2.png`;
const WALK_FRAMES = 12;
// One two-step cycle covers 48 CSS pixels, keeping cadence tied to actual travel.
const WALK_STRIDE = 48;
// Generated rows have slightly different sole baselines; align their planted feet.
const WALK_ROW_OFFSETS = [0, 1.05, 2.74];
const WIDTH = 72;
const FIRST_WALK_DELAY = 30000;
const REST_BETWEEN_WALKS = 30000;
const INACTIVE_AFTER = 120000;
const REACTIONS: { pose: Pose; duration: number }[] = [
  { pose: 'waving', duration: 1600 },
  { pose: 'idle', duration: 2000 },
  { pose: 'idle', duration: 2000 },
  { pose: 'idle', duration: 1600 },
  { pose: 'idle', duration: 2000 },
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
  const [inactive, setInactive] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [held, setHeld] = useState(false);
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
  const spokenInsights = useRef(new Set<string>());
  const restore = useRef<HTMLButtonElement>(null);
  const position = useRef<PetPoint | null>(null);
  const floorY = useRef<number | null>(null);
  const measuredWorld = useRef<PetWorld | null>(null);
  const climbCanvas = useRef<HTMLCanvasElement>(null);
  const climbImage = useRef<HTMLImageElement | null>(null);
  const heldCanvas = useRef<HTMLCanvasElement>(null);
  const heldImage = useRef<HTMLImageElement | null>(null);
  const direction = useRef(-1);
  const drag = useRef<{ pointerId: number; x: number; y: number; offsetX: number; offsetY: number; workspace: DOMRect; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const life = useRef({ pose: 'idle' as Pose, until: 0, reactionUntil: 0, previousPlatform: null as PetRect | null, drop: null as ExpressinhoDrop | null, roamGoal: null as PetPoint | null, target: null as PetPoint | null, approach: null as ObstacleCrossing | null, crossing: null as ObstacleCrossing | null, crossingElapsed: 0, climbFrame: 0, groundOffset: 0, speed: 50, velocity: 0, reaction: 0, nextSpeechAt: 0, walkedDistance: 0 });
  const returningFocus = useRef(false);
  const menuId = useId();

  useEffect(() => { setSpeech(null); }, [performance?.key]);
  useEffect(() => { if (inactive) setSpeech(null); }, [inactive]);
  useEffect(() => {
    let lastActivity = window.performance.now();
    let sleeping = false;
    let timer = 0;
    const check = () => {
      const remaining = INACTIVE_AFTER - (window.performance.now() - lastActivity);
      if (remaining > 0) timer = window.setTimeout(check, remaining);
      else { sleeping = true; setInactive(true); }
    };
    const active = () => {
      lastActivity = window.performance.now();
      if (sleeping) {
        sleeping = false; setInactive(false);
        timer = window.setTimeout(check, INACTIVE_AFTER);
      }
    };
    const visible = () => { if (!document.hidden) active(); };
    const events = ['pointermove', 'pointerdown', 'pointerup', 'keydown', 'wheel', 'scroll'] as const;
    events.forEach(event => window.addEventListener(event, active, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', visible);
    timer = window.setTimeout(check, INACTIVE_AFTER);
    return () => {
      window.clearTimeout(timer);
      events.forEach(event => window.removeEventListener(event, active, true));
      document.removeEventListener('visibilitychange', visible);
    };
  }, []);
  useEffect(() => {
    const observer = new ResizeObserver(() => layoutBubbles.current?.());
    if (menu.current) observer.observe(menu.current);
    if (speechBubble.current) observer.observe(speechBubble.current);
    layoutBubbles.current?.();
    return () => observer.disconnect();
  }, [menuOpen, speech, performance?.key]);

  useEffect(() => {
    let loaded = 0;
    const sources = [SPRITES, WALK_SPRITES, CLIMB_SPRITES, HELD_SPRITES, EXPRESSINHO_PORTRAIT];
    const images = sources.map((src) => {
      const image = new Image();
      image.onload = () => { if (++loaded === sources.length) setReady(true); };
      if (src === CLIMB_SPRITES) climbImage.current = image;
      if (src === HELD_SPRITES) heldImage.current = image;
      image.src = src;
      return image;
    });
    return () => { images.forEach((image) => { image.onload = null; }); };
  }, []);

  useEffect(() => {
    if (!held || !ready || !heldCanvas.current || !heldImage.current) return;
    const canvas = heldCanvas.current, image = heldImage.current;
    const started = window.performance.now();
    let animation = 0, drawn = -1;
    const paintHeld = (time: number) => {
      const frame = expressinhoHeldFrame(time - started, motionPaused);
      if (frame !== drawn) {
        drawExpressinhoHeld(canvas, image, frame);
        canvas.dataset.frame = String(frame);
        drawn = frame;
      }
      if (!motionPaused) animation = requestAnimationFrame(paintHeld);
    };
    paintHeld(started);
    return () => cancelAnimationFrame(animation);
  }, [held, ready, motionPaused]);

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
    if (currentLife.drop && (!isPetPositionFree(currentLife.drop.end, world) || (currentLife.drop.end.y !== world.height - 108 && !supportingPlatform(world, currentLife.drop.end)))) currentLife.drop = planExpressinhoDrop(world, position.current!);
    if (currentLife.drop && motionPaused) {
      position.current = currentLife.drop.end;
      floorY.current = currentLife.drop.end.y;
      currentLife.drop = null;
    }
    const layoutChanged = measuredWorld.current !== world;
    measuredWorld.current = world;
    const crossingValid = currentLife.crossing && crossingStillExists(currentLife.crossing, world);
    const unsupported = position.current && !currentLife.crossing && Math.abs(position.current.y - (world.height - 108)) > .5 && !supportingPlatform(world, position.current);
    // Hand contact intentionally overlaps the obstacle edge. Preserve an ongoing
    // climb across measurements and pauses; rehome only when its platform changes.
    const stranded = layoutChanged && position.current && !currentLife.crossing && !chooseHorizontalDestination(world, position.current, () => .5);
    if (!held && !dragging && !currentLife.drop && (preference === 'hidden' || !position.current || unsupported || stranded || (currentLife.crossing ? !crossingValid : !isPetPositionFree(position.current, world)))) {
      const near = position.current ? { x: position.current.x, y: world.height - 108 } : undefined;
      position.current = findHorizontalHome(world, preference === 'hidden' ? undefined : near);
      floorY.current = position.current?.y ?? null;
      currentLife.target = null;
      currentLife.roamGoal = null;
      currentLife.previousPlatform = null;
      currentLife.approach = null;
      currentLife.crossing = null;
      currentLife.groundOffset = 0;
      currentLife.pose = 'idle';
      currentLife.until = 0;
      currentLife.velocity = 0;
    }
    setHasSpace(!!position.current);
    if (!position.current) return;
    const arrangeBubbles = () => {
      const point = position.current;
      if (!point) return;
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
      if (pose === 'climbing' && climbCanvas.current && climbImage.current && node.dataset.climbFrame !== String(currentLife.climbFrame)) {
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
      if (menu.current || speechBubble.current) arrangeBubbles();
      if (root.current) {
        root.current.dataset.state = pose;
        root.current.dataset.jumping = String(!!currentLife.crossing && !stopped);
        root.current.dataset.traversing = String(!!currentLife.crossing);
        root.current.dataset.falling = String(!!currentLife.drop);
        root.current.dataset.running = String(!stopped && (preference === 'active' || !!currentLife.drop) && !(inactive && !currentLife.crossing && !currentLife.drop));
        root.current.dataset.floorY = String(floorY.current);
      }
    };
    const inactivityRest = inactive && !currentLife.crossing && !currentLife.drop && !menuOpen && !dragging && !held;
    const stopped = held || dragging || (preference !== 'active' && !currentLife.drop) || motionPaused || ((hovered || focused) && !currentLife.drop) || menuOpen || !pageVisible || inactivityRest;
    if (stopped) {
      currentLife.velocity = 0;
      setSpeech(null);
      // Freeze both elapsed time and the exact pose while hanging on a ledge.
      paint(held ? 'held' : currentLife.crossing ? currentLife.pose : menuOpen ? 'waving' : preference === 'resting' || inactivityRest ? 'resting' : 'idle');
      return;
    }
    // Keep valid routes across layout measurements instead of restarting the pet each second.
    if (!currentLife.crossing && currentLife.target) {
      const needsTraversal = position.current.y !== currentLife.target.y || !isPetPathClear(position.current, currentLife.target, world);
      currentLife.approach = needsTraversal ? planObstacleCrossing(world, position.current, currentLife.target) : null;
      if (needsTraversal && !currentLife.approach) currentLife.target = null;
    }
    if (!currentLife.target && !currentLife.crossing && !currentLife.drop) {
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
      currentLife.velocity = 0;
      if (currentLife.roamGoal && Math.hypot(currentLife.roamGoal.x - position.current!.x, currentLife.roamGoal.y - position.current!.y) < 1) currentLife.roamGoal = null;
      currentLife.pose = reaction.pose;
      currentLife.reactionUntil = time + reaction.duration;
      currentLife.until = time + REST_BETWEEN_WALKS + Math.random() * 25000;
      if (!inactive && time >= currentLife.nextSpeechAt) {
        const announcement = pickExpressinhoAnnouncement(performanceRef.current, spokenInsights.current);
        if (announcement) {
          spokenInsights.current.add(announcement.key);
          if (spokenInsights.current.size > 100) spokenInsights.current.delete(spokenInsights.current.values().next().value!);
          setSpeech(announcement.text);
          currentLife.nextSpeechAt = time + 120000;
        }
      }
    };
    const tick = (time: number) => {
      const elapsed = previousTime ? Math.min(time - previousTime, 100) : 0;
      previousTime = time;
      // Finish a jump before falling asleep; never freeze in mid-air because
      // the user stopped interacting with the application.
      if (inactive && !currentLife.crossing && !currentLife.drop) {
        currentLife.target = null;
        currentLife.approach = null;
        currentLife.velocity = 0;
        currentLife.pose = 'resting';
        paint(currentLife.pose);
        return;
      }
      if (currentLife.drop) {
        currentLife.drop.elapsed += elapsed;
        position.current = sampleExpressinhoDrop(currentLife.drop, currentLife.drop.elapsed);
        currentLife.pose = 'idle';
        if (currentLife.drop.elapsed >= currentLife.drop.duration) {
          floorY.current = currentLife.drop.end.y;
          currentLife.drop = null;
          currentLife.until = time + REST_BETWEEN_WALKS;
          currentLife.reactionUntil = 0;
          currentLife.pose = preference === 'resting' ? 'resting' : 'idle';
        }
      } else if (currentLife.crossing) {
        const previous = position.current!;
        currentLife.crossingElapsed += elapsed;
        const sample = sampleObstacleCrossing(currentLife.crossing, currentLife.crossingElapsed);
        position.current = sample.point;
        currentLife.climbFrame = sample.sprite;
        currentLife.groundOffset = sample.groundOffset;
        currentLife.pose = sample.walking ? 'walking' : 'climbing';
        if (sample.walking) currentLife.walkedDistance += Math.abs(sample.point.x - previous.x);
        if (sample.done) {
          currentLife.previousPlatform = supportingPlatform(world, currentLife.crossing.start);
          currentLife.crossing = null;
          floorY.current = position.current.y;
          currentLife.groundOffset = 0;
          currentLife.pose = 'walking';
          currentLife.approach = currentLife.target && (position.current.y !== currentLife.target.y || !isPetPathClear(position.current, currentLife.target, world)) ? planObstacleCrossing(world, position.current, currentLife.target) : null;
        }
      } else if (currentLife.target) {
        const point = position.current!;
        // Plan once per destination/layout, not on every animation frame.
        const crossing = currentLife.approach;
        const nextStop = crossing?.start ?? currentLife.target;
        const dx = nextStop.x - point.x;
        const distance = Math.abs(nextStop.x - point.x);
        const step = advanceHorizontalWalk(distance, currentLife.velocity, currentLife.speed, elapsed);
        currentLife.velocity = step.velocity;
        const travel = step.distance;
        if (Math.abs(dx) > 1) direction.current = dx < 0 ? -1 : 1;
        if (distance <= travel) {
          currentLife.walkedDistance += distance;
          position.current = { ...nextStop };
          if (crossing) {
            direction.current = crossing.direction;
            currentLife.crossing = crossing;
            currentLife.approach = null;
            currentLife.crossingElapsed = 0;
            currentLife.climbFrame = 0;
            currentLife.pose = 'climbing';
            currentLife.velocity = 0;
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
            currentLife.velocity = 0;
          }
        }
      } else if (time >= currentLife.until) {
        if (currentLife.roamGoal && (!isPetPositionFree(currentLife.roamGoal, world) || (currentLife.roamGoal.y !== world.height - 108 && !supportingPlatform(world, currentLife.roamGoal)))) currentLife.roamGoal = null;
        const startingOuting = !currentLife.roamGoal;
        currentLife.roamGoal ??= chooseHorizontalDestination(world, position.current!, Math.random, currentLife.previousPlatform, direction.current < 0 ? -1 : 1);
        currentLife.target = chooseCalmDestination(world, position.current!, Math.random, currentLife.roamGoal, currentLife.previousPlatform);
        if (startingOuting && currentLife.target) currentLife.previousPlatform = null;
        if (!currentLife.target) currentLife.roamGoal = null;
        currentLife.approach = currentLife.target && (position.current!.y !== currentLife.target.y || !isPetPathClear(position.current!, currentLife.target, world)) ? planObstacleCrossing(world, position.current!, currentLife.target) : null;
        currentLife.speed = 46 + Math.random() * 8;
        currentLife.velocity = 0;
        currentLife.pose = currentLife.target ? 'walking' : 'idle';
        currentLife.until = time + REST_BETWEEN_WALKS;
      } else if (time >= currentLife.reactionUntil) {
        currentLife.pose = 'idle';
      }
      paint(currentLife.pose);
      if (preference !== 'active' && !currentLife.drop) return;
      if (!currentLife.target && !currentLife.crossing && !currentLife.drop && currentLife.until > time) {
        const nextChange = Math.min(currentLife.until, currentLife.reactionUntil > time ? currentLife.reactionUntil : currentLife.until);
        idleTimer = window.setTimeout(() => { frame = requestAnimationFrame(tick); }, Math.min(1000, Math.max(16, nextChange - time)));
      } else frame = requestAnimationFrame(tick);
    };
    paint(currentLife.pose);
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(idleTimer); };
  }, [world, preference, motionPaused, reducedMotion, hovered, focused, menuOpen, pageVisible, inactive, dragging, held]);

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

  const startDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !position.current || !world || life.current.drop) return;
    const workspace = root.current!.parentElement!.getBoundingClientRect();
    drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, offsetX: event.clientX - workspace.left - position.current.x, offsetY: event.clientY - workspace.top - position.current.y, workspace, moved: false };
    suppressClick.current = false;
    setHeld(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId || !world || !mover.current) return;
    if (!current.moved && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 6) return;
    if (!current.moved) {
      current.moved = true;
      life.current.target = null; life.current.roamGoal = null; life.current.previousPlatform = null; life.current.approach = null; life.current.crossing = null; life.current.drop = null; life.current.velocity = 0;
      setSpeech(null); setMenuOpen(false); setDragging(true);
    }
    event.preventDefault();
    const point = { x: Math.max(12, Math.min(world.width - 84, event.clientX - current.workspace.left - current.offsetX)), y: Math.max(12, Math.min(world.height - 108, event.clientY - current.workspace.top - current.offsetY)) };
    position.current = point;
    mover.current.style.transform = `translate(${point.x}px, ${point.y}px)`;
    mover.current.style.setProperty('--pet-ground-offset', '0px');
  };
  const finishDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = null;
    setHeld(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!current.moved || !world || !position.current) return;
    suppressClick.current = true;
    life.current.drop = planExpressinhoDrop(world, position.current);
    life.current.pose = 'idle';
    life.current.until = window.performance.now() + REST_BETWEEN_WALKS;
    setHovered(false); setFocused(false); setDragging(false);
  };

  return (
    <div ref={root} className="mini-pet" data-ready={ready && hasSpace} data-held={held} data-dragging={dragging} data-inactive={inactive} data-insights={!!performance} data-motion-override={motionEnabled} data-motion-paused={motionPaused} aria-label="Companheiro do mapa"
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
              title={motionPaused ? 'Expressinho · movimento reduzido ativo; clique para ativar o passeio' : 'Expressinho · arraste para mover ou clique para conversar'}
              onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={finishDrag} onPointerCancel={finishDrag} onLostPointerCapture={finishDrag}
              onClick={() => { if (suppressClick.current) { suppressClick.current = false; return; } setMenuOpen((value) => !value); }}>
              <span className="mini-pet__shadow" aria-hidden="true" />
              <span className="mini-pet__sprite" aria-hidden="true" />
              <canvas ref={climbCanvas} className="mini-pet__climb" width={216} height={288} aria-hidden="true" />
              <canvas ref={heldCanvas} className="mini-pet__held" width={288} height={360} aria-hidden="true" />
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
