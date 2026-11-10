import { isPetPathClear, isPetPositionFree, type PetPoint, type PetRect, type PetWorld } from './miniPet.ts';

const WIDTH = 72;
const HEIGHT = 96;
const GAP = 10;
const EDGE = 12;
export type CrossingPhase = 'prepare' | 'reach' | 'pull' | 'cross' | 'descend' | 'land';
export interface ObstacleCrossing {
  direction: -1 | 1; obstacle: PetRect; members: PetRect[]; start: PetPoint; end: PetPoint;
  contactX: number; crestX: number; exitX: number; platformY: number; hangY: number;
  durations: number[]; duration: number; mode: 'vault' | 'climb';
  kind?: 'mount' | 'departure' | 'hop';
  endGroundOffset?: number;
}
export interface CrossingSample { point: PetPoint; phase: CrossingPhase; sprite: number; walking: boolean; done: boolean; groundOffset: number }
export interface ExpressinhoDrop { start: PetPoint; end: PetPoint; duration: number; elapsed: number }
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);
const intersects = (a: PetRect, b: PetRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const sameRect = (a: PetRect, b: PetRect) => a.left === b.left && a.right === b.right && a.top === b.top && a.bottom === b.bottom;

/** Ease into a walk and brake before arrival; cadence still follows actual distance. */
export function advanceHorizontalWalk(remaining: number, velocity: number, speed: number, elapsedMs: number) {
  const seconds = Math.max(0, Math.min(elapsedMs, 100)) / 1000;
  if (seconds === 0 || remaining <= 0) return { distance: 0, velocity };
  const target = Math.min(speed, Math.sqrt(2 * 220 * remaining));
  const nextVelocity = velocity < target ? Math.min(target, velocity + 180 * seconds) : Math.max(target, velocity - 220 * seconds);
  const distance = Math.min(remaining, (velocity + nextVelocity) / 2 * seconds);
  return { distance: remaining - distance < .5 ? remaining : distance, velocity: nextVelocity };
}

/** Release onto the first solid surface below, using the same lanes as autonomous walking. */
export function planExpressinhoDrop(world: PetWorld, released: PetPoint): ExpressinhoDrop | null {
  const start = { x: clamp(released.x, EDGE, world.width - WIDTH - EDGE), y: clamp(released.y, EDGE, world.height - HEIGHT - EDGE) };
  const floor = world.height - HEIGHT - EDGE;
  const roofs = world.obstacles.filter(rect => start.x + WIDTH / 2 >= rect.left && start.x + WIDTH / 2 <= rect.right)
    .map(rect => ({ x: start.x, y: rect.top - HEIGHT - GAP }))
    .filter(point => isPetPositionFree(point, world));
  const below = [...roofs, { x: start.x, y: floor }].filter(point => point.y >= start.y && isPetPathClear(start, point, world)).sort((a, b) => a.y - b.y);
  // A drop inside a card resolves to its exposed top. A full-height panel has
  // no usable roof, so use the nearest free walking lane beside it.
  const end = below[0] ?? roofs.filter(point => point.y <= start.y).sort((a, b) => b.y - a.y)[0] ?? findHorizontalHome(world, { x: start.x, y: floor });
  if (!end) return null;
  return { start, end, duration: clamp(Math.sqrt(2 * Math.hypot(end.x - start.x, end.y - start.y) / 1500) * 1000, 220, 1000), elapsed: 0 };
}

export function sampleExpressinhoDrop(drop: ExpressinhoDrop, elapsed: number): PetPoint {
  const t = clamp(elapsed / drop.duration, 0, 1);
  return { x: mix(drop.start.x, drop.end.x, smooth(t)), y: mix(drop.start.y, drop.end.y, drop.end.y >= drop.start.y ? t * t : smooth(t)) };
}

export function supportingPlatform(world: PetWorld, point: PetPoint): PetRect | null {
  return world.obstacles.find(rect => Math.abs(point.y - (rect.top - HEIGHT - GAP)) < .5
    && point.x + WIDTH / 2 >= rect.left && point.x + WIDTH / 2 <= rect.right) ?? null;
}

function platformLimits(world: PetWorld, rect: PetRect) {
  return { left: Math.max(EDGE, rect.left - WIDTH / 2 + 8), right: Math.min(world.width - WIDTH - EDGE, rect.right - WIDTH / 2 - 8) };
}

function crossingFits(plan: ObstacleCrossing, world: PetWorld): boolean {
  const others = plan.kind === 'hop' ? world : { ...world, obstacles: world.obstacles.filter(rect => !plan.members.some(member => sameRect(member, rect))) };
  let previous = plan.start;
  for (let elapsed = 0; elapsed < plan.duration + 30; elapsed += 30) {
    const point = sampleObstacleCrossing(plan, Math.min(elapsed, plan.duration)).point;
    if (!isPetPathClear(previous, point, others)) return false;
    previous = point;
  }
  return true;
}

/** Prefer one floor lane and adjust X before ever choosing a different initial lane. */
export function findHorizontalHome(world: PetWorld, near?: PetPoint): PetPoint | null {
  if (!Number.isFinite(world.width) || !Number.isFinite(world.height) || world.width < WIDTH + EDGE * 2 || world.height < HEIGHT + EDGE * 2) return null;
  const y = clamp(near?.y ?? world.height - HEIGHT - EDGE, EDGE, world.height - HEIGHT - EDGE);
  const desired = clamp(near?.x ?? world.width - WIDTH - EDGE, EDGE, world.width - WIDTH - EDGE);
  const candidates = [desired, EDGE, world.width - WIDTH - EDGE, ...world.obstacles.flatMap((rect) => [rect.left - WIDTH - GAP, rect.right + GAP, rect.left + 4, rect.right - WIDTH - 4, (rect.left + rect.right - WIDTH) / 2])]
    .filter((x) => x >= EDGE && x <= world.width - WIDTH - EDGE).sort((a, b) => Math.abs(a - desired) - Math.abs(b - desired));
  for (const x of candidates) {
    const point = { x, y };
    if (isPetPositionFree(point, world) && chooseHorizontalDestination(world, point, () => .5)) return point;
  }
  // A character can physically fit between the HUD and a dock yet have no
  // room for a single step. At layout/initial placement, prefer a nearby lane
  // with a real horizontal walk rather than leaving it stranded in that gap.
  const lanes = [...new Set(world.obstacles.map(rect => rect.top - HEIGHT - GAP))]
    .filter(lane => lane >= EDGE && lane <= world.height - HEIGHT - EDGE)
    .sort((a, b) => {
      const span = (lane: number) => Math.max(0, ...world.obstacles.filter(rect => Math.abs(rect.top - HEIGHT - GAP - lane) < .5).map(rect => rect.right - rect.left));
      return span(b) - span(a) || Math.abs(a - y) - Math.abs(b - y);
    });
  let smallPlatform: PetPoint | null = null;
  for (const lane of lanes) for (const x of candidates) {
    const point = { x, y: lane };
    if (!isPetPositionFree(point, world) || !supportingPlatform(world, point)) continue;
    const destination = chooseHorizontalDestination(world, point, () => .5);
    if (!destination) continue;
    if (Math.abs(destination.x - point.x) >= 140) return point;
    smallPlatform ??= point;
  }
  return smallPlatform;
}

/** First object on a horizontal path. Nested/adjacent controls form one platform. */
export function nextHorizontalObstacle(world: PetWorld, from: PetPoint, to: PetPoint): PetRect | null {
  if (from.y !== to.y || from.x === to.x) return null;
  const direction = Math.sign(to.x - from.x);
  const sweep = { left: Math.min(from.x, to.x) - GAP, right: Math.max(from.x, to.x) + WIDTH + GAP, top: from.y - GAP, bottom: from.y + HEIGHT + GAP };
  const hits = world.obstacles.filter((rect) => intersects(rect, sweep) && (direction > 0 ? rect.right + GAP > from.x : rect.left - WIDTH - GAP < from.x));
  return hits.sort((a, b) => direction > 0 ? a.left - b.left : b.right - a.right)[0] ?? null;
}

export function planObstacleCrossing(world: PetWorld, from: PetPoint, to: PetPoint): ObstacleCrossing | null {
  if (from.y !== to.y) {
    const support = supportingPlatform(world, from);
    const platform = supportingPlatform(world, to);
    if (support && to.y > from.y) return planPlatformDeparture(world, from, to);
    return platform ? planPlatformMount(world, from, platform, to) : null;
  }
  const first = nextHorizontalObstacle(world, from, to);
  if (!first) return null;
  const direction = to.x > from.x ? 1 : -1;
  const members = new Set<PetRect>([first]);
  const obstacle = { ...first };
  // Nested controls belong to the panel. Join only touching tops at the same
  // height; a higher nearby div must not create an imaginary roof over a gap.
  let changed = true;
  while (changed) {
    changed = false;
    for (const rect of world.obstacles) {
      const contained = rect.left >= obstacle.left && rect.right <= obstacle.right && rect.top >= obstacle.top && rect.bottom <= obstacle.bottom;
      const sharedTop = Math.abs(rect.top - obstacle.top) < .5 && rect.left <= obstacle.right + 1 && rect.right >= obstacle.left - 1;
      if (members.has(rect) || (!contained && !sharedTop)) continue;
      members.add(rect); changed = true;
      obstacle.left = Math.min(obstacle.left, rect.left); obstacle.right = Math.max(obstacle.right, rect.right);
      obstacle.top = Math.min(obstacle.top, rect.top); obstacle.bottom = Math.max(obstacle.bottom, rect.bottom);
    }
  }
  const start = { x: direction > 0 ? obstacle.left - WIDTH - GAP : obstacle.right + GAP, y: from.y };
  const end = { x: direction > 0 ? obstacle.right + GAP : obstacle.left - WIDTH - GAP, y: from.y };
  const platformY = obstacle.top - HEIGHT - GAP;
  if (platformY < EDGE || !isPetPositionFree(start, world) || !isPetPositionFree(end, world)
    || !isPetPathClear(from, start, world) || direction * (start.x - from.x) < -1
    || direction * (end.x - to.x) > 0) return null;
  const contactX = direction > 0 ? obstacle.left - WIDTH + 4 : obstacle.right - 4;
  const crestX = direction > 0 ? obstacle.left + 4 : obstacle.right - WIDTH - 4;
  const exitX = direction > 0 ? obstacle.right - WIDTH / 2 : obstacle.left - WIDTH / 2;
  // The raised palms sit 10px below the registered canvas origin.
  const hangY = Math.min(from.y, obstacle.top - 10);
  const mode = obstacle.right - obstacle.left <= 100 ? 'vault' : 'climb';
  const durations = [240, Math.max(450, (from.y - hangY) * 4), 850, mode === 'vault' ? 500 : Math.max(400, Math.abs(exitX - crestX) / 50 * 1000), Math.max(600, (from.y - platformY) * 3), 280];
  const plan: ObstacleCrossing = { direction, obstacle, members: [...members], start, end, contactX, crestX, exitX, platformY, hangY, mode, durations, duration: durations.reduce((sum, value) => sum + value, 0) };
  return crossingFits(plan, world) ? plan : null;
}

/** A panel near the viewport edge can be climbed without requiring a far-side landing. */
export function planPlatformMount(world: PetWorld, from: PetPoint, obstacle: PetRect, destination?: PetPoint): ObstacleCrossing | null {
  const direction = from.x + WIDTH / 2 < obstacle.left ? 1 : from.x + WIDTH / 2 > obstacle.right ? -1 : 0;
  if (!direction) return null;
  const platformY = obstacle.top - HEIGHT - GAP;
  const start = { x: direction > 0 ? obstacle.left - WIDTH - GAP : obstacle.right + GAP, y: from.y };
  const crestX = direction > 0 ? obstacle.left + 4 : obstacle.right - WIDTH - 4;
  const limits = platformLimits(world, obstacle);
  const originSupport = supportingPlatform(world, from);
  if (platformY < EDGE || platformY >= from.y || !isPetPathClear(from, start, world)
    || (originSupport && !supportingPlatform(world, start))) return null;
  // An expanded detail card may cover the middle of the HUD. Land on an
  // actual exposed ledge instead of rejecting the entire bar.
  const landings = destination ? [destination] : [
    { x: clamp((obstacle.left + obstacle.right - WIDTH) / 2, limits.left, limits.right), y: platformY },
    { x: clamp(crestX + direction * 140, limits.left, limits.right), y: platformY },
    { x: clamp(crestX, limits.left, limits.right), y: platformY },
  ];
  const hangY = Math.min(from.y, obstacle.top - 10);
  for (const end of landings) {
    if (!isPetPositionFree(end, world)) continue;
    const durations = [200, Math.max(400, (from.y - hangY) * 3), 750, Math.max(280, Math.abs(end.x - crestX) / 50 * 1000), 80, 220];
    const plan: ObstacleCrossing = { kind: 'mount', direction, obstacle, members: [obstacle], start, end, contactX: direction > 0 ? obstacle.left - WIDTH + 4 : obstacle.right - 4, crestX, exitX: end.x, platformY, hangY, mode: 'climb', endGroundOffset: 15, durations, duration: durations.reduce((a, b) => a + b, 0) };
    const jumpStart = { x: start.x - direction * 70, y: start.y };
    if (from.y - platformY <= 160 && Math.abs(end.x - jumpStart.x) <= 440
      && direction * (jumpStart.x - from.x) >= -1 && isPetPathClear(from, jumpStart, world)
      && (!originSupport || supportingPlatform(world, jumpStart))) {
      const hopDurations = [150, 200, 200, 200, 200, 180];
      const hop: ObstacleCrossing = { ...plan, kind: 'hop', mode: 'vault', start: jumpStart, durations: hopDurations, duration: hopDurations.reduce((a, b) => a + b, 0) };
      if (crossingFits(hop, world)) return hop;
    }
    if (crossingFits(plan, world)) return plan;
  }
  return null;
}

/** Walk to a real edge, then drop to a clear floor; never extend the platform into empty space. */
export function planPlatformDeparture(world: PetWorld, from: PetPoint, end: PetPoint): ObstacleCrossing | null {
  const obstacle = supportingPlatform(world, from);
  const landing = supportingPlatform(world, end);
  if (!obstacle || end.y <= from.y || (!landing && end.y !== world.height - HEIGHT - EDGE) || !isPetPositionFree(end, world)) return null;
  const direction = end.x > obstacle.right ? 1 : end.x + WIDTH < obstacle.left ? -1 : 0;
  if (!direction) return null;
  const exitX = direction > 0 ? obstacle.right - WIDTH / 2 : obstacle.left - WIDTH / 2;
  const durations = [1, 1, 1, Math.max(100, Math.abs(exitX - from.x) / 50 * 1000), Math.max(500, (end.y - from.y) * 2.5), 220];
  const plan: ObstacleCrossing = { kind: 'departure', direction, obstacle, members: [obstacle], start: { ...from }, end, contactX: from.x, crestX: from.x, exitX, platformY: from.y, hangY: from.y, mode: 'climb', endGroundOffset: landing ? 15 : 0, durations, duration: durations.reduce((a, b) => a + b, 0) };
  return crossingFits(plan, world) ? plan : null;
}

function platformTransitions(world: PetWorld, from: PetPoint, previous?: PetRect | null): ObstacleCrossing[] {
  const support = supportingPlatform(world, from);
  if (!support) return [];
  const routes: ObstacleCrossing[] = [];
  for (const rect of world.obstacles) {
    if (rect.top >= support.top || rect.left > support.right + WIDTH || rect.right < support.left - WIDTH) continue;
    if (previous && sameRect(rect, previous)) continue;
    const limits = platformLimits(world, rect);
    const direction = from.x + WIDTH / 2 < rect.left ? 1 : -1;
    const farEnd = { x: direction > 0 ? limits.right : limits.left, y: rect.top - HEIGHT - GAP };
    const mount = planPlatformMount(world, from, rect, farEnd) ?? planPlatformMount(world, from, rect);
    if (mount) routes.push(mount);
  }
  for (const x of [support.left - WIDTH - GAP, support.right + GAP]) {
    const heights = [world.height - HEIGHT - EDGE, ...world.obstacles.filter(rect => rect.top > support.top).map(rect => rect.top - HEIGHT - GAP)];
    for (const y of heights) {
      const departure = planPlatformDeparture(world, from, { x, y });
      const landing = departure && supportingPlatform(world, departure.end);
      const returningToParent = previous && previous.left <= support.left && previous.right >= support.right && previous.top > support.top;
      if (departure && !(previous && landing && sameRect(previous, landing) && !returningToParent)) routes.push(departure);
    }
  }
  return routes;
}

/** All ordinary destinations keep the floor Y; only explicit obstacle traversal changes Y. */
export function chooseHorizontalDestination(world: PetWorld, from: PetPoint, random: () => number = Math.random, previousPlatform?: PetRect | null, facing?: -1 | 1): PetPoint | null {
  if (!isPetPositionFree(from, world)) return null;
  const support = supportingPlatform(world, from);
  if (support) {
    const limits = platformLimits(world, support);
    const transitions = platformTransitions(world, from, previousPlatform);
    const stepUp = transitions.find(route => route.kind !== 'departure');
    if (stepUp) {
      const preferredDirection = facing ?? (random() < .5 ? -1 : 1);
      const forwardExit = transitions.find(route => route.kind === 'departure' && route.end.y === world.height - HEIGHT - EDGE && (route.end.x - from.x) * preferredDirection > 0);
      // After stepping down, continue out of the HUD rather than immediately
      // climbing back onto the same card in the opposite direction.
      if (forwardExit && (stepUp.end.x - from.x) * preferredDirection < 0) return forwardExit.end;
      return stepUp.end;
    }
    // After exploring the bar, leave through an available edge instead of bouncing forever.
    if (Math.min(Math.abs(from.x - limits.left), Math.abs(from.x - limits.right)) < 40) {
      const exit = transitions.filter(route => route.kind === 'departure').sort((a, b) => Math.abs(a.end.x - from.x) - Math.abs(b.end.x - from.x))[0];
      if (exit) return exit.end;
    }
    const trySupported = (x: number) => {
      const point = { x: clamp(x, limits.left, limits.right), y: from.y };
      return limits.right >= limits.left && Math.abs(point.x - from.x) >= 32 && isPetPathClear(from, point, world) ? point : null;
    };
    for (let attempt = 0; attempt < 16; attempt++) {
      const value = random();
      const chosen = trySupported(limits.left + clamp(Number.isFinite(value) ? value : .5, 0, 1) * (limits.right - limits.left));
      if (chosen && Math.abs(chosen.x - from.x) >= 140) return chosen;
    }
    const edges = [limits.left, limits.right, ...world.obstacles.flatMap(rect => [rect.left - WIDTH - GAP, rect.right + GAP])]
      .filter(x => x >= limits.left && x <= limits.right).sort((a, b) => Math.abs(b - from.x) - Math.abs(a - from.x));
    for (const x of edges) { const chosen = trySupported(x); if (chosen) return chosen; }
    return null;
  }
  // A blocked far-side landing must not prevent exploring a wide panel at all.
  for (const obstacle of [...world.obstacles].sort((a, b) => Math.abs(a.left - from.x) - Math.abs(b.left - from.x))) {
    if (obstacle.right - obstacle.left < 200 || obstacle.bottom <= from.y) continue;
    const farSide = { x: from.x > obstacle.right ? obstacle.left - WIDTH - GAP : obstacle.right + GAP, y: from.y };
    if (planObstacleCrossing(world, from, farSide)) continue;
    const mount = planPlatformMount(world, from, obstacle);
    if (mount && Math.abs(mount.start.x - from.x) <= 650) return mount.end;
  }
  const tryPoint = (x: number) => {
    const point = { x: clamp(x, EDGE, world.width - WIDTH - EDGE), y: from.y };
    if (Math.abs(point.x - from.x) < 32 || !isPetPositionFree(point, world)) return null;
    if (isPetPathClear(from, point, world)) return Math.abs(point.x - from.x) <= 650 ? point : null;
    // A wide HUD may itself span more than a usual walk. Limit the approach,
    // while still allowing the actor to cross the entire platform.
    const crossing = planObstacleCrossing(world, from, point);
    return crossing && Math.abs(crossing.start.x - from.x) <= 650 ? point : null;
  };
  for (let attempt = 0; attempt < 32; attempt++) {
    const value = random();
    const result = tryPoint(EDGE + clamp(Number.isFinite(value) ? value : .5, 0, 1) * (world.width - WIDTH - EDGE * 2));
    if (result && Math.abs(result.x - from.x) >= 140) return result;
  }
  for (const x of [from.x - 650, from.x + 650, from.x - 320, from.x + 320,
    ...world.obstacles.flatMap(rect => [rect.left - WIDTH - GAP, rect.right + GAP]), from.x - 96, from.x + 96, EDGE, world.width - WIDTH - EDGE]) {
    const result = tryPoint(x); if (result) return result;
  }
  return null;
}

/** Occasional substantial outings, with pauses between trips rather than tiny interrupted steps. */
export function chooseCalmDestination(world: PetWorld, from: PetPoint, random: () => number = Math.random, goal?: PetPoint | null, previousPlatform?: PetRect | null): PetPoint | null {
  let destination = goal ?? chooseHorizontalDestination(world, from, random, previousPlatform);
  if (!destination) return null;
  let traversal = planObstacleCrossing(world, from, destination);
  if (!traversal && (from.y !== destination.y || !isPetPathClear(from, destination, world))) {
    const routes = supportingPlatform(world, from) ? platformTransitions(world, from, previousPlatform) : world.obstacles
      .filter(rect => rect.right - rect.left >= 100)
      .map(rect => planPlatformMount(world, from, rect)).filter((route): route is ObstacleCrossing => !!route);
    const next = routes.sort((a, b) => Number(a.kind === 'departure') - Number(b.kind === 'departure') || Math.abs(a.end.x - destination!.x) - Math.abs(b.end.x - destination!.x))[0];
    if (!next) return null;
    destination = next.end;
    traversal = next;
  }
  if (traversal && traversal.kind !== 'departure' && traversal.mode === 'climb') {
    const platform = traversal.members[0];
    const limits = platformLimits(world, platform);
    const crestX = traversal.direction > 0 ? platform.left + 4 : platform.right - WIDTH - 4;
    const end = { x: clamp(crestX + traversal.direction * 220, limits.left, limits.right), y: platform.top - HEIGHT - GAP };
    const mount = planPlatformMount(world, from, platform, end);
    if (mount) { destination = mount.end; traversal = mount; }
  }
  const waypoint = traversal?.kind === 'departure' ? { x: traversal.exitX, y: from.y } : traversal?.start ?? destination;
  if (Math.abs(waypoint.x - from.x) > 360) {
    const short = { x: from.x + Math.sign(waypoint.x - from.x) * 360, y: from.y };
    if (isPetPathClear(from, short, world) && (from.y === world.height - HEIGHT - EDGE || supportingPlatform(world, short))) return short;
  }
  return destination;
}

export function sampleObstacleCrossing(plan: ObstacleCrossing, elapsed: number): CrossingSample {
  let remaining = Math.max(0, elapsed); let stage = 0;
  while (stage < plan.durations.length - 1 && remaining >= plan.durations[stage]) remaining -= plan.durations[stage++];
  const t = clamp(remaining / plan.durations[stage], 0, 1); const eased = smooth(t);
  const done = elapsed >= plan.duration;
  if (plan.kind === 'hop') {
    if (stage === 0) return { point: { ...plan.start }, phase: 'prepare', sprite: 1, walking: false, done, groundOffset: 0 };
    if (stage === 5) return { point: { ...plan.end }, phase: 'land', sprite: t < .6 ? 14 : 15, walking: false, done, groundOffset: 15 };
    const progress = clamp((elapsed - plan.durations[0]) / 800, 0, 1);
    const height = (plan.start.y - plan.end.y) * .75 + 55;
    const frames = [2, 3, 4, 5, 8, 9, 12, 13];
    return { point: { x: mix(plan.start.x, plan.end.x, smooth(progress)), y: mix(plan.start.y, plan.end.y, progress) - Math.sin(Math.PI * progress) * height }, phase: (['reach', 'pull', 'cross', 'descend'] as const)[stage - 1], sprite: frames[Math.min(7, Math.floor(progress * 8))], walking: false, done, groundOffset: 15 * smooth(clamp((progress - .8) / .2, 0, 1)) };
  }
  if (plan.kind === 'departure' && stage < 3) return { point: { ...plan.start }, phase: 'prepare', sprite: 12, walking: false, done, groundOffset: 15 };
  if (stage === 0) return { point: { ...plan.start }, phase: 'prepare', sprite: t < .6 ? 0 : 1, walking: false, done, groundOffset: 0 };
  if (stage === 1) return { point: { x: mix(plan.start.x, plan.contactX, Math.min(1, t * 3)), y: mix(plan.start.y, plan.hangY, 1 - (1 - t) ** 2) }, phase: 'reach', sprite: 2 + Math.min(3, Math.floor(t * 4)), walking: false, done, groundOffset: 0 };
  if (stage === 2) return { point: { x: mix(plan.contactX, plan.crestX, smooth(clamp((t - .75) / .25, 0, 1))), y: mix(plan.hangY, plan.platformY, smooth(Math.min(1, t / .75))) }, phase: 'pull', sprite: 6 + Math.min(5, Math.floor(t * 6)), walking: false, done, groundOffset: 15 * smooth(clamp((t - .75) / .25, 0, 1)) };
  if (stage === 3) return { point: { x: mix(plan.crestX, plan.exitX, t), y: plan.platformY - (plan.mode === 'vault' ? Math.sin(Math.PI * t) * 10 : 0) }, phase: 'cross', sprite: t < .5 ? 12 : 13, walking: plan.mode === 'climb', done, groundOffset: 15 };
  const landingOffset = plan.endGroundOffset ?? 0;
  if (stage === 4) return { point: { x: mix(plan.exitX, plan.end.x, eased), y: mix(plan.platformY, plan.end.y, eased) }, phase: 'descend', sprite: t < .25 ? 12 : 13, walking: false, done, groundOffset: mix(15, landingOffset, eased) };
  return { point: { ...plan.end }, phase: 'land', sprite: t < .65 ? 14 : 15, walking: false, done, groundOffset: landingOffset };
}

export function crossingStillExists(plan: ObstacleCrossing, world: PetWorld): boolean {
  return plan.members.every(member => world.obstacles.some(rect => sameRect(member, rect))) && crossingFits(plan, world);
}
