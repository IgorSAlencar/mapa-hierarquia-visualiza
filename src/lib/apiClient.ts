export const AUTH_EXPIRED_EVENT = 'mapa-auth-expired';
export const VISIT_AGENDA_CHANGED_EVENT = 'mapa-visit-agenda-changed';

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const response = await fetch(input, {
    ...init,
    credentials: 'include',
  });
  if (response.status === 401) {
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
  }
  const method = (init.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  const url = input instanceof Request ? input.url : String(input);
  if (response.ok && ['POST', 'PATCH', 'DELETE', 'PUT'].includes(method) && /\/api\/(roteiros|visitas)(?:\/|\?|$)/.test(url)) {
    window.dispatchEvent(new Event(VISIT_AGENDA_CHANGED_EVENT));
  }
  return response;
}
