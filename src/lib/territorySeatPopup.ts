import { commercialSeatLabel } from './commercialSeatLabel.ts';
import { comparisonColors } from './territorySimulationComparison.ts';

export function createTerritorySeatPopup(properties: Record<string, unknown>, onFocus?: () => void): HTMLElement {
  const view = properties.view === 'current' || properties.view === 'both' ? properties.view : 'proposed';
  const color = properties.seatIcon && /^#[\da-f]{6}$/i.test(String(properties.color)) ? String(properties.color) : comparisonColors[view];
  const personName = String(properties.person ?? '').trim();
  const words = personName.split(/\s+/).filter(Boolean);
  const initials = words.length ? [words[0], ...(words.length > 1 ? [words[words.length - 1]] : [])].map(word => word[0]).join('').toUpperCase() : 'GC';

  const card = document.createElement('article');
  card.className = 'territory-seat-popup-card';
  card.style.setProperty('--seat-popup-accent', color);
  card.setAttribute('aria-label', 'Informações da sede');
  const header = document.createElement('header');
  header.className = 'territory-seat-popup-header';
  const icon = document.createElement('span');
  icon.className = 'territory-seat-popup-icon'; icon.textContent = 'S'; icon.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.className = 'territory-seat-popup-label';
  label.textContent = view === 'both' ? 'Sede atual e proposta' : view === 'current' ? 'Sede atual' : 'Sede proposta';
  header.append(icon, label);
  const title = document.createElement('h4');
  title.className = 'territory-seat-popup-title';
  title.textContent = commercialSeatLabel(String(properties.name ?? '').trim() || 'Gerência', typeof properties.seatUf === 'string' ? properties.seatUf : null);

  const person = document.createElement('div');
  person.className = 'territory-seat-popup-person';
  const avatar = document.createElement('span');
  avatar.className = 'territory-seat-popup-avatar'; avatar.textContent = initials; avatar.setAttribute('aria-hidden', 'true');
  const copy = document.createElement('div');
  copy.className = 'territory-seat-popup-person-copy';
  const caption = document.createElement('span'); caption.className = 'sr-only'; caption.textContent = 'Responsável';
  const name = document.createElement('strong'); name.textContent = personName || 'Responsável não informado';
  copy.append(caption, name); person.append(avatar, copy);
  card.append(header, title, person);
  if (onFocus) {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'territory-seat-popup-focus'; button.textContent = 'Focar na região';
    button.addEventListener('click', event => { event.stopPropagation(); onFocus(); });
    card.append(button);
  }
  return card;
}
