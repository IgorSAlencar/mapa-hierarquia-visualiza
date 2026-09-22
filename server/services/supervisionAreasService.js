import { getTerritoryData } from './territoryService.js';

/** Same monthly calculation, preserving the GeoJSON contract and own-area access. */
export async function getAuthorizedSupervisionAreas(user, refresh = false) {
  return (await getTerritoryData({ user, refresh })).areas;
}
