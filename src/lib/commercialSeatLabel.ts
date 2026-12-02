import { validSeatUf } from './territorySimulationStates.ts';

/** The suffix identifies the headquarters agency, never the stores in the portfolio. */
export function commercialSeatLabel(name: string, seatUf?: string | null): string {
  const uf = validSeatUf(seatUf);
  if (!uf) return name;
  const label = name.trim();
  return `${label.replace(/\s*\/\s*(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\s*$/i, '')}/${uf}`;
}
