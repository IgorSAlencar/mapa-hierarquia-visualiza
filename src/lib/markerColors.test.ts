import assert from 'node:assert/strict';
import test from 'node:test';
import { multiplierColors } from './markerColors.ts';

const office = (codMult: number) => ({ kind: 'multiplicador' as const, codMult });

test('as 22 sedes da carga local têm cores distintas e estáveis sob filtros', () => {
  const offices = [17, 24, 31, 38, 49, 51, 63, 68, 74, 83, 94, 102,
    115, 121, 129, 134, 141, 153, 162, 177, 183, 194].map(office);
  const colors = multiplierColors(offices);
  assert.equal(new Set(colors.values()).size, offices.length);
  assert.equal(multiplierColors([office(194)]).get(194), colors.get(194));
  assert.deepEqual(multiplierColors([...offices].reverse()), colors);
});

test('um registro sem sede cadastrada não cria uma cor própria', () => {
  const colors = multiplierColors([
    office(63), { kind: 'funcionario', codMult: 63 },
    { kind: 'funcionario', codMult: 199 }, { kind: 'consultor', codMult: null },
  ]);
  assert.deepEqual([...colors.keys()], [63]);
});
