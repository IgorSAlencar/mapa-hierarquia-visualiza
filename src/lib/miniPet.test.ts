import assert from 'node:assert/strict';
import test from 'node:test';
import { choosePetDestination, findPetHome, isPetPathClear, isPetPositionFree, type PetWorld } from './miniPet.ts';

function seededRandom(seed = 17) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

test('posição considera o corpo inteiro, margem dos obstáculos e todas as bordas', () => {
  const world: PetWorld = { width: 800, height: 600, obstacles: [{ left: 200, top: 200, right: 300, bottom: 300 }] };
  assert.equal(isPetPositionFree({ x: 12, y: 12 }, world), true);
  assert.equal(isPetPositionFree({ x: 716, y: 492 }, world), true);
  assert.equal(isPetPositionFree({ x: 717, y: 492 }, world), false);
  assert.equal(isPetPositionFree({ x: 12, y: 493 }, world), false);
  assert.equal(isPetPositionFree({ x: 11, y: 12 }, world), false);
  assert.equal(isPetPositionFree({ x: 118, y: 200 }, world), true);
  assert.equal(isPetPositionFree({ x: 119, y: 200 }, world), false);
  assert.equal(isPetPositionFree({ x: 200, y: 94 }, world), true);
  assert.equal(isPetPositionFree({ x: 200, y: 95 }, world), false);
  assert.equal(isPetPositionFree({ x: 159, y: 200 }, world, 32, 40), false);
  assert.equal(isPetPositionFree({ x: 158, y: 200 }, world, 32, 40), true);
});

test('trajeto contínuo não atravessa uma divisória fina com destinos livres', () => {
  const world: PetWorld = { width: 1000, height: 800, obstacles: [{ left: 500, top: 0, right: 501, bottom: 800 }] };
  const from = { x: 100, y: 200 };
  const to = { x: 800, y: 210 };
  assert.ok(isPetPositionFree(from, world) && isPetPositionFree(to, world));
  assert.equal(isPetPathClear(from, to, world), false);
  assert.equal(isPetPathClear(to, from, world), false);
  assert.equal(isPetPathClear(from, { x: 400, y: 650 }, world), true);
});

test('trajeto diagonal respeita corpo e margem, permitindo tangência exata', () => {
  const world: PetWorld = { width: 600, height: 600, obstacles: [{ left: 200, top: 200, right: 300, bottom: 300 }] };
  assert.equal(isPetPathClear({ x: 100, y: 100 }, { x: 350, y: 150 }, world), false);
  assert.equal(isPetPathClear({ x: 18, y: 194 }, { x: 194, y: 18 }, world), true);
  assert.equal(isPetPathClear({ x: 18, y: 195 }, { x: 195, y: 18 }, world), false);
  assert.equal(isPetPathClear({ x: 118, y: 20 }, { x: 118, y: 400 }, world), true);
  assert.equal(isPetPathClear({ x: 100, y: 100 }, { x: 700, y: 100 }, world), false);
});

test('lar começa no canto inferior direito e se ajusta ao espaço livre mais próximo', () => {
  const world: PetWorld = { width: 800, height: 600, obstacles: [] };
  assert.deepEqual(findPetHome(world), { x: 716, y: 492 });
  assert.deepEqual(findPetHome(world, { x: -20, y: 1000 }), { x: 12, y: 492 });
  world.obstacles.push({ left: 500, top: 400, right: 800, bottom: 600 });
  assert.deepEqual(findPetHome(world), { x: 716, y: 294 });
  assert.deepEqual(findPetHome(world, { x: 490, y: 440 }), { x: 418, y: 440 });
});

test('passeios variam em ambos os eixos e exploram o mapa inteiro', () => {
  const world: PetWorld = { width: 1400, height: 950, obstacles: [] };
  const random = seededRandom();
  let from = findPetHome(world)!;
  const points = [];
  for (let i = 0; i < 120; i += 1) {
    const to = choosePetDestination(world, from, random);
    assert.ok(to);
    assert.ok(isPetPathClear(from, to, world));
    const dx = Math.abs(to.x - from.x);
    const dy = Math.abs(to.y - from.y);
    assert.ok(dx >= 32 && dy >= 24);
    assert.ok(Math.hypot(dx, dy) >= 140 && Math.hypot(dx, dy) <= 650);
    points.push(to);
    from = to;
  }
  assert.ok(Math.min(...points.map(({ x }) => x)) < 250);
  assert.ok(Math.max(...points.map(({ x }) => x)) > 1100);
  assert.ok(Math.min(...points.map(({ y }) => y)) < 180);
  assert.ok(Math.max(...points.map(({ y }) => y)) > 650);
});

test('destinos permanecem na região alcançável sem saltar através de painéis', () => {
  const world: PetWorld = { width: 1000, height: 800, obstacles: [{ left: 500, top: 0, right: 501, bottom: 800 }] };
  const random = seededRandom(80);
  let from = { x: 100, y: 200 };
  for (let i = 0; i < 40; i += 1) {
    const to = choosePetDestination(world, from, random);
    assert.ok(to && to.x <= 418);
    assert.ok(isPetPathClear(from, to, world));
    from = to;
  }
});

test('fallback determinístico encontra passeio quando amostras repetidas ficam paradas', () => {
  const world: PetWorld = { width: 900, height: 700, obstacles: [] };
  const from = { x: (12 + 816) / 2, y: (12 + 592) / 2 };
  const to = choosePetDestination(world, from, () => 0.5);
  assert.ok(to && to.x !== from.x && to.y !== from.y);
  assert.ok(isPetPathClear(from, to, world));
});

test('espaço insuficiente ou ocupado não gera destinos, e encaixe exato permite descansar', () => {
  const crowded: PetWorld = { width: 900, height: 800, obstacles: [{ left: 0, top: 0, right: 900, bottom: 800 }] };
  assert.equal(findPetHome(crowded), null);
  assert.equal(choosePetDestination(crowded, { x: 100, y: 100 }), null);
  assert.equal(findPetHome({ width: 95, height: 800, obstacles: [] }), null);
  assert.equal(findPetHome({ width: 900, height: 119, obstacles: [] }), null);
  const exact: PetWorld = { width: 96, height: 120, obstacles: [] };
  assert.deepEqual(findPetHome(exact), { x: 12, y: 12 });
  assert.equal(choosePetDestination(exact, { x: 12, y: 12 }), null);
});

test('geometria inválida não produz coordenadas CSS inválidas', () => {
  assert.equal(findPetHome({ width: NaN, height: 800, obstacles: [] }), null);
  assert.equal(findPetHome({ width: 900, height: Infinity, obstacles: [] }), null);
  const world: PetWorld = { width: 900, height: 800, obstacles: [] };
  assert.equal(isPetPositionFree({ x: NaN, y: 20 }, world), false);
  assert.equal(isPetPositionFree({ x: 20, y: 20 }, world, 0, 96), false);
  assert.equal(isPetPathClear({ x: 20, y: 20 }, { x: Infinity, y: 20 }, world), false);
});
