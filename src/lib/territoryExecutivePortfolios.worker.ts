import { organizeExecutivePortfolios } from './territoryExecutivePortfolios';
self.onmessage = ({ data }) => {
  try { self.postMessage({ proposal: organizeExecutivePortfolios(data.input, data.result, data.options) }); }
  catch (error) { self.postMessage({ error: error instanceof Error ? error.message : 'Não foi possível organizar as carteiras executivas.' }); }
};
