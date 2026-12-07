import { municipalityCodeFromProperties, buildProductionQuantileScale, productionQuantileClass } from './municipalityChoropleth';
import { apiFetch } from '@/lib/apiClient';

export type PopulationIndicator = 'population';
export interface MunicipalityPopulation {
  code: string;
  name: string;
  uf: string;
  population: number | null;
}
export interface PopulationDataset {
  source: string;
  rows: MunicipalityPopulation[];
}

export function fetchPopulationDataset(uf: string, signal?: AbortSignal): Promise<PopulationDataset> {
  const query = new URLSearchParams({ ufSigla: uf });
  return apiFetch(`${import.meta.env.VITE_API_BASE_URL ?? ''}/api/expresso/population?${query}`, { signal })
    .then(async (response) => {
      if (!response.ok) throw new Error('Não foi possível consultar a população na base SQL.');
      const data = await response.json() as PopulationDataset;
      if (!Array.isArray(data.rows)) throw new Error('Resposta inválida da base populacional.');
      return data;
    });
}

export function populationFeatures(
  mesh: GeoJSON.FeatureCollection,
  rows: MunicipalityPopulation[],
  indicator: PopulationIndicator,
  municipalityCode: string | null,
) {
  const byCode = new Map(rows.map((row) => [row.code, row]));
  const scale = buildProductionQuantileScale(rows.flatMap((row) => row[indicator] == null ? [] : [row[indicator]!]));
  const features = mesh.features
    .filter((feature) => !municipalityCode || municipalityCodeFromProperties(feature.properties) === municipalityCode)
    .map((feature) => {
      const code = municipalityCodeFromProperties(feature.properties);
      const row = code ? byCode.get(code) : null;
      const value = row?.[indicator];
      return { ...feature, properties: {
        ...feature.properties,
        heatMissing: value == null ? 1 : 0,
        heatZero: value === 0 ? 1 : 0,
        heatClass: value == null ? -1 : productionQuantileClass(value, scale.thresholds),
      } };
    });
  return { collection: { type: 'FeatureCollection', features } as GeoJSON.FeatureCollection, scale };
}
