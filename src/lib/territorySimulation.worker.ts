import { simulateTerritories } from './territorySimulation';
import { territorySimulationPreview } from './territorySimulationMap';

self.onmessage = (event) => {
  try {
    const { input, options, base } = event.data;
    const result = simulateTerritories(input, options, progress => self.postMessage({ progress }));
    self.postMessage({ progress: { phase: 'preview', initialManagers: result.before.length,
      currentManagers: result.activeManagerKeys.length, targetManagers: result.activeManagerKeys.length } });
    self.postMessage({ result, preview: territorySimulationPreview(base, input, result) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Não foi possível simular essa distribuição.' });
  }
};
