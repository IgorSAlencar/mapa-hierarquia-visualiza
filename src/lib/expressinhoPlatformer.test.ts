import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseHorizontalDestination, findHorizontalHome, planObstacleCrossing, sampleObstacleCrossing, crossingStillExists } from './expressinhoPlatformer.ts';
import { isPetPositionFree } from './miniPet.ts';

const hud = { left: 580, top: 620, right: 860, bottom: 788 };
const world = { width: 1440, height: 800, obstacles: [hud] };
const floor = 692;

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

test('crowded 1024px desktop starts in a walkable horizontal lane instead of a 21px pocket', () => {
  const scene = { width: 1024, height: 687, obstacles: [
    { left: 187, top: 548, right: 837, bottom: 671 },
    { left: 0, top: 630, right: 100, bottom: 671 },
    { left: 950, top: 542, right: 1008, bottom: 671 },
  ] };
  assert.equal(chooseHorizontalDestination(scene, { x: 858, y: 579 }, () => .5), null);
  const home = findHorizontalHome(scene)!;
  assert.ok(home);
  assert.ok(isPetPositionFree(home, scene));
  const destination = chooseHorizontalDestination(scene, home, () => .5)!;
  assert.ok(destination && Math.abs(destination.x - home.x) >= 140);
  assert.equal(destination.y, home.y);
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

test('obstacles outside the platform cannot intersect the flight path', () => {
  const ceiling = { left: 950, top: 450, right: 1020, bottom: 580 };
  const scene = { ...world, obstacles: [hud, ceiling] };
  const plan = planObstacleCrossing(scene, { x: 1200, y: floor }, { x: 200, y: floor });
  if (plan) {
    const others = { ...scene, obstacles: scene.obstacles.filter((o) => !plan.members.includes(o)) };
    for (let t = 0; t <= plan.duration; t += 10) assert.ok(isPetPositionFree(sampleObstacleCrossing(plan, t).point, others));
  } else assert.equal(chooseHorizontalDestination(scene, { x: 1200, y: floor }, () => 0)?.y, floor);
});
