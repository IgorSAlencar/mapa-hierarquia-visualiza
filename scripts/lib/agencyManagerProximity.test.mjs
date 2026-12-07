import test from 'node:test';
import assert from 'node:assert/strict';
import { planAgencyManagers } from './agencyManagerProximity.mjs';

function fixture() {
  const agencies = [{ COD_AG: '1', LATITUDE: -23, LONGITUDE: -46 },
    { COD_AG: '2', LATITUDE: -24, LONGITUDE: -48 }, { COD_AG: '3', LATITUDE: -23.01, LONGITUDE: -46 }];
  const managers = [{ CHAVE_SUPERVISAO: 101, COD_AG: '1', LAT: -23, LON: -46 },
    { CHAVE_SUPERVISAO: 102, COD_AG: '2', LAT: -24, LON: -48 }];
  const parent = id => ({ CHAVE_SUPERVISAO: id, DESC_SUPERVISAO: `SUP ${id}`,
    CHAVE_COORDENACAO: id + 100, DESC_COORDENACAO: `COORD ${id}`,
    CHAVE_GERENCIA_AREA: id + 200, DESC_GERENCIA_AREA: `AREA ${id}` });
  const structure = [{ COD_AG: '1', UF: 'SP', ...parent(102) },
    { COD_AG: '2', UF: 'SP', ...parent(101) }, { COD_AG: '3', UF: 'SP', ...parent(102) }];
  return { agencies, managers, structure };
}

test('assigns by fixed seats across previous parents and carries the complete manager hierarchy', () => {
  const data = fixture();
  const original = structuredClone(data);
  const plan = planAgencyManagers(data);
  assert.deepEqual(plan.assignments.map(a => a.CHAVE_SUPERVISAO), [101, 102, 101]);
  assert.deepEqual(plan.assignments.map(a => a.CHAVE_COORDENACAO), [201, 202, 201]);
  assert.deepEqual(plan.assignments.map(a => a.CHAVE_GERENCIA_AREA), [301, 302, 301]);
  assert.equal(plan.summary.changedManagers, 3);
  assert.equal(plan.summary.managersWithoutAgencies, 0);
  assert.deepEqual(data, original);
  const after = { ...data, structure: data.structure.map((row, i) => ({ ...row, ...plan.assignments[i] })) };
  assert.equal(planAgencyManagers(after).summary.changedManagers, 0);
});

test('rejects ambiguous manager and coordinator parents', () => {
  const data = fixture();
  data.structure[2].CHAVE_GERENCIA_AREA = 999;
  assert.throws(() => planAgencyManagers(data), /ambígua/);
  const other = fixture();
  other.structure[1].CHAVE_COORDENACAO = other.structure[0].CHAVE_COORDENACAO;
  assert.throws(() => planAgencyManagers(other), /mais de uma área/);
});

test('rejects missing and incoherent seats instead of silently excluding managers', () => {
  const data = fixture();
  data.managers[0].LAT = null;
  assert.throws(() => planAgencyManagers(data), /Sede/);
  data.managers[0].LAT = -30;
  assert.throws(() => planAgencyManagers(data), /Sede/);
});

test('rejects duplicate or unlocated agencies and missing managers', () => {
  const data = fixture();
  data.agencies.push(data.agencies[0]);
  assert.throws(() => planAgencyManagers(data), /duplicada/);
  const missing = fixture();
  missing.managers.pop();
  assert.throws(() => planAgencyManagers(missing), /ausente/);
  const unlocated = fixture();
  unlocated.agencies[2].LATITUDE = null;
  assert.throws(() => planAgencyManagers(unlocated), /sem coordenadas/);
});
