// Synthetic, repeatable CPU benchmark. No database or external services.
// node --experimental-strip-types scripts/benchmark-territory-simulation.mjs [module] [output.json] [agencies/manager] [stores/agency] [target] [relocate] [baseline.json]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

if (isMainThread) {
  const settings = { module: resolve(process.argv[2] ?? 'src/lib/territorySimulation.ts'), agencies: Number(process.argv[4] ?? 3),
    stores: Number(process.argv[5] ?? 20), target: Number(process.argv[6] ?? 6), relocate: process.argv[7] !== 'false' };
  const worker = new Worker(new URL(import.meta.url), { workerData: settings });
  const timeout = setTimeout(() => { void worker.terminate(); process.exitCode = 1; console.error('Benchmark exceeded 120 seconds.'); }, 120_000);
  worker.once('message', async report => {
    clearTimeout(timeout);
    if (process.argv[8]) {
      const baseline = JSON.parse(await readFile(process.argv[8], 'utf8'));
      assert.deepEqual(report.fixture, baseline.fixture);
      assert.deepEqual(report.result, baseline.result, 'CPU optimization must preserve the benchmark proposal');
    }
    if (process.argv[3]) await writeFile(process.argv[3], JSON.stringify(report));
    console.log(JSON.stringify({ fixture: report.fixture, elapsedMs: report.elapsedMs, balance: report.result.balanceAfter,
      productiveKm: report.result.productiveAverageAfter, maximumKm: report.result.maximumAfter, managers: report.result.activeManagerKeys.length }));
  });
  worker.once('error', error => { clearTimeout(timeout); console.error(error); process.exitCode = 1; });
} else {
  const { simulateTerritories } = await import(pathToFileURL(workerData.module).href);
  const managers = Array.from({ length: 46 }, (_, index) => ({ key: index + 1, name: `Gerência ${index + 1}`, person: `Pessoa ${index + 1}`,
    areaManagerKey: index % 6, seat: [-54 + index % 12, -25 + index % 4] }));
  const agencies = managers.flatMap(manager => Array.from({ length: workerData.agencies }, (_, index) => {
    const id = `${manager.key}-${index}`, position = [manager.seat[0] + index * .1, manager.seat[1] + index * .03];
    return { id, name: `Agência ${id}`, owner: manager.key, locked: false, position,
      stores: Array.from({ length: workerData.stores }, (_, store) => ({ id: `${id}-${store}`, name: `Loja ${id}-${store}`, agencyId: id,
        municipalityCode: '3550308', position: [position[0] + store * .001, position[1]], credit: (manager.key % 7 + 1) * 1000,
        business: manager.key % 11 * 10, accounting: manager.key % 13 * 100, months: 2, breakEven: store % 2 })) };
  }));
  const input = { period: 202611, productionPeriods: [202610, 202611], available: true, productionAvailable: true,
    municipalities: { type: 'FeatureCollection', features: [] }, managers, agencies };
  const options = { managerKeys: managers.map(manager => manager.key), metrics: ['stores', 'credit', 'business'], priority: 60, preserve: 25,
    radiusKm: null, relocate: workerData.relocate, reduceManagers: true, maximumManagers: workerData.target,
    flexibleConsolidation: true, allowCrossGestao: true, productiveProximity: true, ignoreCoordinateOutliers: true };
  const started = performance.now(), result = simulateTerritories(input, options);
  parentPort.postMessage({ fixture: { managers: managers.length, agencies: agencies.length, stores: agencies.length * workerData.stores,
    target: workerData.target, relocate: workerData.relocate }, elapsedMs: performance.now() - started, result });
}
