import { simulateTerritories } from './territorySimulation';
import { territorySimulationPreview } from './territorySimulationMap';

self.onmessage = (event) => {
  try {
    const { input, options, base } = event.data;
    const result = simulateTerritories(input, options);
    self.postMessage({ result, preview: territorySimulationPreview(base, input, result) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Não foi possível simular essa distribuição.' });
  }
};
