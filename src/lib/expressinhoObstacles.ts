import type { PetRect } from './miniPet.ts';

const PANELS = '[data-expressinho-platform], [data-route-planner-summary-dock], [data-route-planner-bottom-dock], [data-map-bottom-controls], .programs-hud, .programs-hud__detail, .pade-team, .route-planning-journey, aside, nav, [role="dialog"], [role="complementary"], [data-tutorial="main-navigation"]';
const CONTROLS = 'button, input, select, [role="combobox"]';

/** Painted containers are solid platforms, including their non-clickable gaps. */
export function collectExpressinhoObstacles(workspace: HTMLElement, companion: HTMLElement | null): PetRect[] {
  const bounds = workspace.getBoundingClientRect();
  const painted = (element: HTMLElement) => {
    const style = getComputedStyle(element);
    return style.opacity !== '0' && (!(style.backgroundColor === 'transparent' || /rgba\([^)]*,\s*0(?:\.0+)?\)$/.test(style.backgroundColor)) || style.backgroundImage !== 'none');
  };
  // Transparent layout wrappers can span far beyond the white card. Only
  // explicitly registered platforms may use that compound bounding box.
  const candidates = new Set<HTMLElement>([...workspace.querySelectorAll<HTMLElement>(PANELS)]
    .filter(element => painted(element) || element.matches('[data-expressinho-platform]')));
  const controls = [...workspace.querySelectorAll<HTMLElement>(CONTROLS)].filter(element => !companion?.contains(element));
  const measured = new Map<HTMLElement, DOMRect>();
  const rectangle = (element: HTMLElement) => {
    if (!measured.has(element)) measured.set(element, element.getBoundingClientRect());
    return measured.get(element)!;
  };
  for (const parent of workspace.querySelectorAll<HTMLElement>('div, section, aside, nav')) {
      if (companion?.contains(parent) || parent.closest('[data-expressinho-ignore]')) continue;
      if (!painted(parent)) continue;
      const rect = rectangle(parent);
      // Exclude the full map background; keep bars, cards and side panels.
      if (rect.width >= 40 && rect.height >= 24 && rect.width * rect.height < bounds.width * bounds.height * .85) candidates.add(parent);
  }
  controls.forEach(control => candidates.add(control));
  const rectangles = [...candidates]
    .filter(element => !companion?.contains(element) && !element.closest('[data-expressinho-ignore]') && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden')
    .map(rectangle).filter(rect => rect.width > 0 && rect.height > 0)
    .map(rect => ({ left: rect.left - bounds.left, top: rect.top - bounds.top, right: rect.right - bounds.left, bottom: rect.bottom - bounds.top }))
    .sort((a, b) => (b.right - b.left) * (b.bottom - b.top) - (a.right - a.left) * (a.bottom - a.top));
  const solid: PetRect[] = [];
  for (const rect of rectangles) {
    // A button or metric inside a white bar must not split its walking surface.
    if (!solid.some(parent => rect.left >= parent.left && rect.right <= parent.right && rect.top >= parent.top && rect.bottom <= parent.bottom)) solid.push(rect);
  }
  return solid;
}
