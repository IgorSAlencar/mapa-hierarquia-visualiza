import { assertTeamNowAccess, teamNowFilters, filterTeamNowOwners, teamNowClock, buildTeamNow } from '../domain/teamNow.js';
import { fetchTeamNowOwners, fetchTeamNowAgenda } from '../repositories/teamNowRepository.js';

export async function getTeamNow(user, query = {}, now = new Date()) {
  assertTeamNowAccess(user);
  const filters = teamNowFilters(query);
  const owners = filterTeamNowOwners(await fetchTeamNowOwners(user), filters);
  const visits = await fetchTeamNowAgenda(owners, teamNowClock(now).date);
  return buildTeamNow(owners, visits, now);
}
