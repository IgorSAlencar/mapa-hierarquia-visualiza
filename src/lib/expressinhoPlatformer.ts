import { findPetHome, isPetPathClear, isPetPositionFree, type PetPoint, type PetRect, type PetWorld } from './miniPet.ts';

const WIDTH = 72;
const HEIGHT = 96;
const GAP = 10;
const EDGE = 12;
export type CrossingPhase = 'prepare' | 'reach' | 'pull' | 'cross' | 'descend' | 'land';
export interface ObstacleCrossing {
  direction: -1 | 1; obstacle: PetRect; members: PetRect[]; start: PetPoint; end: PetPoint;
  contactX: number; crestX: number; exitX: number; platformY: number; hangY: number;
  durations: number[]; duration: number; mode: 'vault' | 'climb';
}
export interface CrossingSample { point: PetPoint; phase: CrossingPhase; sprite: number; walking: boolean; done: boolean; groundOffset: number }
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);
const intersects = (a: PetRect, b: PetRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const sameRect = (a: PetRect, b: PetRect) => a.left === b.left && a.right === b.right && a.top === b.top && a.bottom === b.bottom;

function crossingFits(plan: ObstacleCrossing, world: PetWorld): boolean {
  const others = { ...world, obstacles: world.obstacles.filter(rect => !plan.members.some(member => sameRect(member, rect))) };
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
  const candidates = [desired, EDGE, world.width - WIDTH - EDGE, ...world.obstacles.flatMap((rect) => [rect.left - WIDTH - GAP, rect.right + GAP])]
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
    .sort((a, b) => Math.abs(a - y) - Math.abs(b - y));
  for (const lane of lanes) for (const x of candidates) {
    const point = { x, y: lane };
    if (isPetPositionFree(point, world) && candidates.some(end => Math.abs(end - x) >= 140 && isPetPathClear(point, { x: end, y: lane }, world))) return point;
  }
  return findPetHome(world, { x: desired, y });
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
  const first = nextHorizontalObstacle(world, from, to);
  if (!first) return null;
  const direction = to.x > from.x ? 1 : -1;
  const members = new Set<PetRect>([first]);
  const obstacle = { ...first };
  // Include controls above the HUD and nearby buttons so the head/landing clears them too.
  let changed = true;
  while (changed) {
    changed = false;
    const corridor = { left: obstacle.left - WIDTH - GAP * 2, right: obstacle.right + WIDTH + GAP * 2, top: obstacle.top - HEIGHT - GAP, bottom: from.y + HEIGHT + GAP };
    for (const rect of world.obstacles) {
      if (members.has(rect) || !intersects(rect, corridor)) continue;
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
  const durations = [240, Math.max(450, (from.y - hangY) * 4), 850, mode === 'vault' ? 500 : Math.max(400, Math.abs(exitX - crestX) / 82 * 1000), Math.max(600, (from.y - platformY) * 3), 280];
  const plan: ObstacleCrossing = { direction, obstacle, members: [...members], start, end, contactX, crestX, exitX, platformY, hangY, mode, durations, duration: durations.reduce((sum, value) => sum + value, 0) };
  return crossingFits(plan, world) ? plan : null;
}

/** All ordinary destinations keep the floor Y; only explicit obstacle traversal changes Y. */
export function chooseHorizontalDestination(world: PetWorld, from: PetPoint, random: () => number = Math.random): PetPoint | null {
  if (!isPetPositionFree(from, world)) return null;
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

export function sampleObstacleCrossing(plan: ObstacleCrossing, elapsed: number): CrossingSample {
  let remaining = Math.max(0, elapsed); let stage = 0;
  while (stage < plan.durations.length - 1 && remaining >= plan.durations[stage]) remaining -= plan.durations[stage++];
  const t = clamp(remaining / plan.durations[stage], 0, 1); const eased = smooth(t);
  const done = elapsed >= plan.duration;
  if (stage === 0) return { point: { ...plan.start }, phase: 'prepare', sprite: t < .6 ? 0 : 1, walking: false, done, groundOffset: 0 };
  if (stage === 1) return { point: { x: mix(plan.start.x, plan.contactX, Math.min(1, t * 3)), y: mix(plan.start.y, plan.hangY, 1 - (1 - t) ** 2) }, phase: 'reach', sprite: 2 + Math.min(3, Math.floor(t * 4)), walking: false, done, groundOffset: 0 };
  if (stage === 2) return { point: { x: mix(plan.contactX, plan.crestX, smooth(clamp((t - .75) / .25, 0, 1))), y: mix(plan.hangY, plan.platformY, smooth(Math.min(1, t / .75))) }, phase: 'pull', sprite: 6 + Math.min(5, Math.floor(t * 6)), walking: false, done, groundOffset: 15 * smooth(clamp((t - .75) / .25, 0, 1)) };
  if (stage === 3) return { point: { x: mix(plan.crestX, plan.exitX, t), y: plan.platformY - (plan.mode === 'vault' ? Math.sin(Math.PI * t) * 10 : 0) }, phase: 'cross', sprite: t < .5 ? 12 : 13, walking: plan.mode === 'climb', done, groundOffset: 15 };
  if (stage === 4) return { point: { x: mix(plan.exitX, plan.end.x, eased), y: mix(plan.platformY, plan.end.y, eased) }, phase: 'descend', sprite: t < .25 ? 12 : 13, walking: false, done, groundOffset: 15 * (1 - eased) };
  return { point: { ...plan.end }, phase: 'land', sprite: t < .65 ? 14 : 15, walking: false, done, groundOffset: 0 };
}

export function crossingStillExists(plan: ObstacleCrossing, world: PetWorld): boolean {
  return plan.members.every(member => world.obstacles.some(rect => sameRect(member, rect))) && crossingFits(plan, world);
}
