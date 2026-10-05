export type PetRect = { left: number; top: number; right: number; bottom: number };
/** Position of the sprite's upper-left corner within the map workspace. */
export type PetPoint = { x: number; y: number };
export type PetWorld = { width: number; height: number; obstacles: PetRect[] };

const EDGE_MARGIN = 12;
const OBSTACLE_MARGIN = 10;
const PET_WIDTH = 72;
const PET_HEIGHT = 96;
type Geometry = { bounds: PetRect; blocked: PetRect[] };

function geometry(world: PetWorld, petWidth: number, petHeight: number): Geometry | null {
  if (![world.width, world.height, petWidth, petHeight].every(Number.isFinite) || petWidth <= 0 || petHeight <= 0) return null;
  const bounds = { left: EDGE_MARGIN, top: EDGE_MARGIN, right: world.width - EDGE_MARGIN - petWidth, bottom: world.height - EDGE_MARGIN - petHeight };
  if (bounds.right < bounds.left || bounds.bottom < bounds.top) return null;
  const blocked = world.obstacles
    .filter(({ left, top, right, bottom }) => [left, top, right, bottom].every(Number.isFinite) && right > left && bottom > top)
    .map(({ left, top, right, bottom }) => ({
      left: left - OBSTACLE_MARGIN - petWidth,
      top: top - OBSTACLE_MARGIN - petHeight,
      right: right + OBSTACLE_MARGIN,
      bottom: bottom + OBSTACLE_MARGIN,
    }));
  return { bounds, blocked };
}

function positionFree(point: PetPoint, { bounds, blocked }: Geometry): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y)
    && point.x >= bounds.left && point.x <= bounds.right && point.y >= bounds.top && point.y <= bounds.bottom
    && !blocked.some(({ left, top, right, bottom }) => point.x > left && point.x < right && point.y > top && point.y < bottom);
}

/** A slab intersection checks the entire segment, including arbitrarily thin obstacles. */
function crossesRectangle(from: PetPoint, to: PetPoint, rect: PetRect): boolean {
  let enter = 0;
  let exit = 1;
  for (const [origin, delta, min, max] of [
    [from.x, to.x - from.x, rect.left, rect.right],
    [from.y, to.y - from.y, rect.top, rect.bottom],
  ]) {
    if (delta === 0) {
      if (origin <= min || origin >= max) return false;
    } else {
      const first = (min - origin) / delta;
      const last = (max - origin) / delta;
      enter = Math.max(enter, Math.min(first, last));
      exit = Math.min(exit, Math.max(first, last));
      if (enter >= exit) return false;
    }
  }
  return enter < exit;
}

function pathClear(from: PetPoint, to: PetPoint, scene: Geometry): boolean {
  return positionFree(from, scene) && positionFree(to, scene)
    && !scene.blocked.some((rect) => crossesRectangle(from, to, rect));
}

export function isPetPositionFree(point: PetPoint, world: PetWorld, petWidth = PET_WIDTH, petHeight = PET_HEIGHT): boolean {
  const scene = geometry(world, petWidth, petHeight);
  return scene !== null && positionFree(point, scene);
}

export function isPetPathClear(from: PetPoint, to: PetPoint, world: PetWorld, petWidth = PET_WIDTH, petHeight = PET_HEIGHT): boolean {
  const scene = geometry(world, petWidth, petHeight);
  return scene !== null && pathClear(from, to, scene);
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

/** Start near the lower-right corner; after a panel opens, move to the nearest free location. */
export function findPetHome(world: PetWorld, near?: PetPoint): PetPoint | null {
  const scene = geometry(world, PET_WIDTH, PET_HEIGHT);
  if (!scene) return null;
  const { bounds, blocked } = scene;
  const desired = {
    x: clamp(Number.isFinite(near?.x) ? near!.x : bounds.right, bounds.left, bounds.right),
    y: clamp(Number.isFinite(near?.y) ? near!.y : bounds.bottom, bounds.top, bounds.bottom),
  };
  if (positionFree(desired, scene)) return desired;

  // Free regions are bounded by workspace edges and expanded obstacle edges.
  const xs = [...new Set([bounds.left, bounds.right, desired.x, ...blocked.flatMap((rect) => [rect.left, rect.right])])]
    .filter((x) => x >= bounds.left && x <= bounds.right);
  const ys = [...new Set([bounds.top, bounds.bottom, desired.y, ...blocked.flatMap((rect) => [rect.top, rect.bottom])])]
    .filter((y) => y >= bounds.top && y <= bounds.bottom);
  let best: PetPoint | null = null;
  let distance = Infinity;
  for (const x of xs) {
    for (const y of ys) {
      const candidate = { x, y };
      const nextDistance = (x - desired.x) ** 2 + (y - desired.y) ** 2;
      if (nextDistance < distance && positionFree(candidate, scene)) {
        best = candidate;
        distance = nextDistance;
      }
    }
  }
  return best;
}

/** Pick reachable points across the map, preferring substantial movement on both axes. */
export function choosePetDestination(world: PetWorld, from: PetPoint, random: () => number = Math.random): PetPoint | null {
  const scene = geometry(world, PET_WIDTH, PET_HEIGHT);
  if (!scene || !positionFree(from, scene)) return null;
  const { bounds } = scene;
  let fallback: PetPoint | null = null;
  let fallbackScore = -Infinity;
  const consider = (candidate: PetPoint): PetPoint | null => {
    const dx = Math.abs(candidate.x - from.x);
    const dy = Math.abs(candidate.y - from.y);
    const distance = Math.hypot(dx, dy);
    if (distance < 24 || distance > 650 || !pathClear(from, candidate, scene)) return null;
    if (distance >= 140 && dx >= 32 && dy >= 24) return candidate;
    const score = Math.min(dx, dy) + distance / 10;
    if (score > fallbackScore) {
      fallback = candidate;
      fallbackScore = score;
    }
    return null;
  };
  const sample = () => {
    const value = random();
    return Number.isFinite(value) ? clamp(value, 0, 1) : 0.5;
  };
  for (let attempt = 0; attempt < 64; attempt += 1) {
    const chosen = consider({
      x: bounds.left + sample() * (bounds.right - bounds.left),
      y: bounds.top + sample() * (bounds.bottom - bounds.top),
    });
    if (chosen) return chosen;
  }

  // Narrow pockets may elude random samples. Try short walks in every direction.
  for (const distance of [320, 180, 96, 32]) {
    for (const [dx, dy] of [[1, 1], [-1, 1], [-1, -1], [1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const chosen = consider({
        x: clamp(from.x + dx * distance, bounds.left, bounds.right),
        y: clamp(from.y + dy * distance, bounds.top, bounds.bottom),
      });
      if (chosen) return chosen;
    }
  }
  return fallback;
}
