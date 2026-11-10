import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advanceHorizontalWalk, chooseCalmDestination, chooseHorizontalDestination, findHorizontalHome, planExpressinhoDrop, sampleExpressinhoDrop, planObstacleCrossing, sampleObstacleCrossing, crossingStillExists, supportingPlatform } from './expressinhoPlatformer.ts';
import { isPetPathClear, isPetPositionFree } from './miniPet.ts';

const hud = { left: 580, top: 620, right: 860, bottom: 788 };
const world = { width: 1440, height: 800, obstacles: [hud] };
const floor = 692;

test('drag release falls onto the first walking surface, not through a HUD or into a wall', () => {
  const bar = { left: 395, right: 1045, top: 664, bottom: 788 };
  const detail = { left: 600, right: 930, top: 430, bottom: 651 };
  const scene = { ...world, obstacles: [bar, detail] };
  for (const [from, expectedY] of [[{ x: 1100, y: 200 }, floor], [{ x: 700, y: 200 }, 324], [{ x: 980, y: 200 }, 558]] as const) {
    const drop = planExpressinhoDrop(scene, from)!;
    assert.equal(drop.end.x, from.x);
    assert.equal(drop.end.y, expectedY);
    let previous = drop.start;
    for (let elapsed = 0; elapsed <= drop.duration + 10; elapsed += 10) {
      const point = sampleExpressinhoDrop(drop, Math.min(elapsed, drop.duration));
      assert.ok(point.y >= previous.y);
      assert.ok(isPetPathClear(previous, point, scene));
      previous = point;
    }
    assert.deepEqual(previous, drop.end);
  }
  const releasedInside = planExpressinhoDrop(scene, { x: 700, y: 500 })!;
  assert.ok(isPetPositionFree(releasedInside.end, scene));
  const wallScene = { ...world, obstacles: [{ left: 0, right: 410, top: 0, bottom: 800 }] };
  const besideWall = planExpressinhoDrop(wallScene, { x: 100, y: 200 })!;
  assert.ok(isPetPositionFree(besideWall.end, wallScene));
});

test('expanded HUD offers a reachable ledge and a route over the detail card instead of trapping the actor on the right', () => {
  const bar = { left: 395, right: 1045, top: 664, bottom: 788 };
  const detail = { left: 600, right: 930, top: 430, bottom: 651 };
  const scene = { ...world, obstacles: [bar, detail] };
  let point = { x: 1180, y: floor };
  const goal = { x: 188, y: floor };
  const visits = [];
  for (let leg = 0; leg < 12 && point.x !== goal.x; leg++) {
    const destination = chooseCalmDestination(scene, point, () => 0, goal);
    assert.ok(destination, 'a blocked direct route must offer an intermediate platform');
    const plan = planObstacleCrossing(scene, point, destination);
    if (plan) {
      assert.ok(crossingStillExists(plan, scene));
      visits.push(supportingPlatform(scene, plan.end));
      point = plan.end;
    } else {
      assert.equal(point.y, destination.y);
      assert.ok(isPetPositionFree(destination, scene));
      point = destination;
    }
  }
  assert.deepEqual(point, goal, 'the route reaches the other side of the complete HUD');
  assert.ok(visits.includes(bar) && visits.includes(detail), 'both physical surfaces are used');
});

test('almost level adjacent platforms allow a step onto the HUD rather than trapping the actor on the right', () => {
  const bar = { left: 395, right: 1045, top: 664, bottom: 804 };
  const side = { left: 1046, right: 1440, top: 670, bottom: 820 };
  const scene = { width: 1440, height: 820, obstacles: [bar, side] };
  const from = { x: 1356, y: 564 };
  const destination = chooseHorizontalDestination(scene, from, () => 0)!;
  assert.equal(supportingPlatform(scene, destination), bar);
  const trip = chooseCalmDestination(scene, from, () => 0, destination)!;
  assert.ok(trip.x < from.x);
  const near = { x: 1055, y: 564 };
  assert.ok(planObstacleCrossing(scene, near, destination));
});

test('after leaving a side panel, exploration continues across the bar rather than climbing straight back', () => {
  const bar = { left: 270, right: 1170, top: 740, bottom: 804 };
  const left = { left: 0, right: 269, top: 670, bottom: 820 };
  const right = { left: 1171, right: 1440, top: 670, bottom: 820 };
  const scene = { width: 1440, height: 820, obstacles: [bar, left, right] };
  const from = { x: 279, y: 634 };
  const destination = chooseHorizontalDestination(scene, from, () => 0, left)!;
  assert.equal(supportingPlatform(scene, destination), right);
  const waypoint = chooseCalmDestination(scene, from, () => 0, destination, left)!;
  assert.equal(waypoint.y, from.y);
  assert.ok(waypoint.x > from.x + 300);
});

test('a card above the HUD can return to its parent bar without being forced to the opposite edge', () => {
  const bar = { left: 395, right: 1045, top: 664, bottom: 804 };
  const detail = { left: 538, right: 868, top: 500, bottom: 651 };
  const scene = { width: 1440, height: 820, obstacles: [bar, detail] };
  const destination = chooseHorizontalDestination(scene, { x: 510, y: 394 }, () => 0, bar)!;
  assert.equal(supportingPlatform(scene, destination), bar);
  assert.ok(destination.x < detail.left);
});

test('landing on the left ledge continues inward rather than mounting and dropping at the same edge forever', () => {
  const bar = { left: 395, right: 1045, top: 664, bottom: 804 };
  const detail = { left: 538, right: 868, top: 500, bottom: 651 };
  const scene = { width: 1440, height: 820, obstacles: [bar, detail] };
  const inward = chooseHorizontalDestination(scene, { x: 399, y: 558 }, () => 0, null, 1)!;
  assert.equal(supportingPlatform(scene, inward), detail);
  const outward = chooseHorizontalDestination(scene, { x: 399, y: 558 }, () => 0, null, -1)!;
  assert.equal(outward.y, 712);
  assert.ok(outward.x < bar.left);
});

test('occasional outings cover a useful span without walking indefinitely', () => {
  const from = { x: 1200, y: floor };
  const short = chooseCalmDestination({ ...world, obstacles: [] }, from, () => 0)!;
  assert.equal(short.y, from.y);
  assert.ok(Math.abs(short.x - from.x) >= 300 && Math.abs(short.x - from.x) <= 360);
  const near = { x: 880, y: floor };
  const end = chooseCalmDestination(world, near, () => 0)!;
  const mount = planObstacleCrossing(world, near, end)!;
  assert.equal(mount.kind, 'mount');
  assert.ok(Math.abs(mount.exitX - mount.crestX) <= 220);
  assert.equal(supportingPlatform(world, end), hud);
  const bar = { left: 200, right: 1100, top: 700, bottom: 788 };
  const scene = { ...world, obstacles: [bar] };
  const onLeft = { x: 172, y: 594 };
  const waypoint = chooseCalmDestination(scene, onLeft, () => 0, { x: 1110, y: floor })!;
  assert.equal(supportingPlatform(scene, waypoint), bar);
  assert.ok(waypoint.x > onLeft.x && waypoint.x - onLeft.x <= 360, 'departure across the bar resumes toward the same edge after resting');
});

for (const direction of [-1, 1]) test(`a low HUD receives an autonomous jump with clearance, direction ${direction}`, () => {
  const bar = { left: 395, right: 1045, top: 680, bottom: 788 };
  const scene = { ...world, obstacles: [bar] };
  const from = { x: direction > 0 ? 200 : 1180, y: floor };
  const end = { x: direction > 0 ? 615 : 749, y: 574 };
  const jump = planObstacleCrossing(scene, from, end)!;
  assert.equal(jump.kind, 'hop');
  assert.ok(crossingStillExists(jump, scene));
  let previous = jump.start;
  for (let elapsed = 0; elapsed <= jump.duration + 10; elapsed += 10) {
    const sample = sampleObstacleCrossing(jump, Math.min(elapsed, jump.duration));
    assert.ok(isPetPathClear(previous, sample.point, scene), 'the airborne path clears the HUD, including takeoff and landing');
    assert.ok(Math.hypot(sample.point.x - previous.x, sample.point.y - previous.y) < 15);
    previous = sample.point;
  }
  assert.deepEqual(previous, end);
});

test('walking accelerates and brakes smoothly at different refresh rates', () => {
  const positions = [];
  for (const fps of [30, 60, 120]) {
    let remaining = 360, velocity = 0;
    for (let frame = 0; frame < fps; frame++) {
      const step = advanceHorizontalWalk(remaining, velocity, 50, 1000 / fps);
      assert.ok(step.velocity >= 0 && step.velocity <= 50);
      assert.ok(step.distance >= 0 && step.distance <= remaining);
      remaining -= step.distance; velocity = step.velocity;
    }
    positions.push(360 - remaining);
    let slowed = false;
    for (let frame = 0; frame < fps * 10 && remaining > 0; frame++) {
      const step = advanceHorizontalWalk(remaining, velocity, 50, 1000 / fps);
      if (step.velocity < velocity) slowed = true;
      remaining -= step.distance; velocity = step.velocity;
    }
    assert.equal(remaining, 0);
    assert.ok(slowed);
  }
  assert.ok(Math.max(...positions) - Math.min(...positions) < .5, 'movement does not depend on display refresh rate');
});

test('ordinary destinations and initial displacement stay in the same horizontal lane', () => {
  const clear = { ...world, obstacles: [] };
  for (const random of [0, .1, .5, .9, 1, NaN]) {
    const destination = chooseHorizontalDestination(clear, { x: 1200, y: floor }, () => random);
    assert.ok(destination);
    assert.equal(destination.y, floor);
    assert.ok(isPetPositionFree(destination, clear));
  }
  assert.equal(findHorizontalHome(world, { x: 650, y: floor })?.y, floor);
});

for (const direction of [1, -1]) test(`climb crosses the HUD in direction ${direction} and returns to the floor`, () => {
  const from = { x: direction > 0 ? 200 : 1200, y: floor };
  const to = { x: direction > 0 ? 1200 : 200, y: floor };
  const plan = planObstacleCrossing(world, from, to);
  assert.ok(plan);
  assert.equal(plan.mode, 'climb');
  assert.equal(plan.direction, direction);
  const samples = Array.from({ length: Math.ceil(plan.duration / 10) + 1 }, (_, i) => sampleObstacleCrossing(plan, Math.min(plan.duration, i * 10)));
  assert.deepEqual(new Set(samples.map((s) => s.phase)), new Set(['prepare', 'reach', 'pull', 'cross', 'descend', 'land']));
  assert.equal(samples.at(-1)!.point.y, floor);
  assert.deepEqual(samples.at(-1)!.point, plan.end);
  assert.ok(samples.at(-1)!.done);
  assert.ok(samples.filter((s) => s.walking).every((s) => s.point.y === plan.platformY));
  const visibleFrames = new Set(samples.filter((s) => !s.walking).map((s) => s.sprite));
  assert.equal(visibleFrames.size, 16, 'reach, hands, knee support and landing use every detailed pose');
  for (let i = 1; i < samples.length; i++) {
    assert.ok(Math.hypot(samples[i].point.x - samples[i - 1].point.x, samples[i].point.y - samples[i - 1].point.y) < 15, 'path has no teleports at phase boundaries');
  }
});

test('a small button receives an autonomous vault with an airborne arc', () => {
  const button = { left: 700, top: 720, right: 748, bottom: 768 };
  const plan = planObstacleCrossing({ ...world, obstacles: [button] }, { x: 1100, y: floor }, { x: 200, y: floor });
  assert.ok(plan);
  assert.equal(plan.mode, 'vault');
  const elapsed = plan.durations.slice(0, 3).reduce((a, b) => a + b, 0) + plan.durations[3] / 2;
  const peak = sampleObstacleCrossing(plan, elapsed);
  assert.equal(peak.phase, 'cross');
  assert.ok(peak.point.y < plan.platformY);
  assert.equal(peak.walking, false);
});

test('the actual wide HUD can be crossed even when it exceeds an ordinary walk length', () => {
  const scene = { ...world, obstacles: [{ left: 395, top: 664, right: 1045, bottom: 788 }] };
  const from = { x: 1284, y: floor };
  const destination = chooseHorizontalDestination(scene, from, () => 0);
  assert.ok(destination && destination.x < 395 - 72);
  assert.ok(planObstacleCrossing(scene, from, destination));
});

test('crowded 1024px desktop escapes a 21px floor pocket by climbing the complete HUD', () => {
  const scene = { width: 1024, height: 687, obstacles: [
    { left: 187, top: 548, right: 837, bottom: 671 },
    { left: 0, top: 630, right: 100, bottom: 671 },
    { left: 950, top: 542, right: 1008, bottom: 671 },
  ] };
  const from = { x: 858, y: 579 };
  const mounted = chooseHorizontalDestination(scene, from, () => .5)!;
  assert.ok(supportingPlatform(scene, mounted));
  assert.equal(planObstacleCrossing(scene, from, mounted)?.kind, 'mount');
  const home = findHorizontalHome(scene)!;
  assert.ok(home);
  assert.ok(isPetPositionFree(home, scene));
  const destination = chooseHorizontalDestination(scene, home, () => .5)!;
  assert.ok(destination && Math.abs(destination.x - home.x) >= 140);
  assert.ok(planObstacleCrossing(scene, home, destination));
});

test('a bar against the left edge is explored and left through its available right edge', () => {
  const bar = { left: 65, right: 715, top: 660, bottom: 784 };
  const scene = { width: 1253, height: 800, obstacles: [bar] };
  const from = { x: 1160, y: 692 };
  const destination = chooseHorizontalDestination(scene, from, () => 0)!;
  const mount = planObstacleCrossing(scene, from, destination)!;
  assert.equal(mount.kind, 'mount');
  assert.equal(supportingPlatform(scene, mount.end), bar);
  const edge = chooseHorizontalDestination(scene, mount.end, () => 0)!;
  assert.equal(supportingPlatform(scene, edge), bar);
  const floorDestination = chooseHorizontalDestination(scene, edge, () => 0)!;
  const departure = planObstacleCrossing(scene, edge, floorDestination)!;
  assert.equal(departure.kind, 'departure');
  assert.equal(departure.end.y, 692);
  assert.ok(departure.end.x >= bar.right + 10);
  for (const plan of [mount, departure]) {
    let previous = plan.start;
    for (let t = 0; t <= plan.duration + 10; t += 10) {
      const sample = sampleObstacleCrossing(plan, Math.min(t, plan.duration));
      assert.ok(Math.hypot(sample.point.x - previous.x, sample.point.y - previous.y) < 15);
      if (sample.walking) assert.equal(supportingPlatform(scene, sample.point), bar);
      previous = sample.point;
    }
    assert.ok(crossingStillExists(plan, scene));
    assert.equal(crossingStillExists(plan, { ...scene, obstacles: [] }), false);
  }
});

test('walking on a full div reaches both ends, including the non-clickable middle, without walking into thin air', () => {
  const bar = { left: 200, top: 700, right: 1100, bottom: 770 };
  const scene = { ...world, obstacles: [bar] };
  const from = { x: 600, y: 594 };
  const left = chooseHorizontalDestination(scene, from, () => 0)!;
  const right = chooseHorizontalDestination(scene, from, () => 1)!;
  assert.ok(right.x - left.x > 800, 'the whole 900px surface is usable, rather than just its buttons');
  assert.equal(supportingPlatform(scene, left), bar);
  assert.equal(supportingPlatform(scene, right), bar);
  assert.equal(supportingPlatform(scene, { x: 1250, y: from.y }), null);
  for (const end of [left, right]) {
    assert.equal(end.y, from.y);
    assert.ok(isPetPositionFree(end, scene));
  }
});

test('nested controls are one platform and unavailable headroom makes the actor turn back', () => {
  const nested = { left: 700, top: 655, right: 750, bottom: 690 };
  const plan = planObstacleCrossing({ ...world, obstacles: [hud, nested] }, { x: 1200, y: floor }, { x: 200, y: floor });
  assert.equal(plan?.members.length, 2);
  const wall = { left: 580, top: 0, right: 860, bottom: 800 };
  const blocked = { ...world, obstacles: [wall] };
  assert.equal(planObstacleCrossing(blocked, { x: 1200, y: floor }, { x: 200, y: floor }), null);
  const chosen = chooseHorizontalDestination(blocked, { x: 1200, y: floor }, () => 0);
  assert.ok(chosen && chosen.x >= wall.right + 10 && chosen.y === floor);
});

test('layout changes invalidate a crossing while unchanged measurements preserve it', () => {
  const plan = planObstacleCrossing(world, { x: 1200, y: floor }, { x: 200, y: floor })!;
  assert.ok(crossingStillExists(plan, JSON.parse(JSON.stringify(world))));
  assert.equal(crossingStillExists(plan, { ...world, obstacles: [] }), false);
  assert.equal(crossingStillExists(plan, { ...world, width: 500 }), false);
  assert.equal(crossingStillExists(plan, { ...world, obstacles: [hud, { left: 580, top: 0, right: 860, bottom: 800 }] }), false, 'a new panel invalidates the flight path');
});

test('a higher adjacent div never becomes an imaginary extension of the bar roof', () => {
  const upper = { left: 860, top: 450, right: 920, bottom: 550 };
  const scene = { ...world, obstacles: [hud, upper] };
  const plan = planObstacleCrossing(scene, { x: 1200, y: floor }, { x: 200, y: floor });
  if (plan) {
    assert.equal(plan.obstacle.top, hud.top);
    assert.equal(plan.members.includes(upper), false);
    for (let t = 0; t <= plan.duration; t += 20) {
      const sample = sampleObstacleCrossing(plan, t);
      if (sample.walking) assert.ok(supportingPlatform(scene, sample.point));
    }
  } else assert.equal(plan, null, 'a blocked ascent turns back instead of inventing a floating surface');
});

test('obstacles outside the platform cannot intersect the flight path', () => {
  const ceiling = { left: 950, top: 450, right: 1020, bottom: 580 };
  const scene = { ...world, obstacles: [hud, ceiling] };
  const plan = planObstacleCrossing(scene, { x: 1200, y: floor }, { x: 200, y: floor });
  if (plan) {
    const others = { ...scene, obstacles: scene.obstacles.filter((o) => !plan.members.includes(o)) };
    for (let t = 0; t <= plan.duration; t += 10) assert.ok(isPetPositionFree(sampleObstacleCrossing(plan, t).point, others));
  } else assert.equal(chooseHorizontalDestination(scene, { x: 1200, y: floor }, () => 0)?.y, floor);
});
