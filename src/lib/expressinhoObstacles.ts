import type { PetRect } from './miniPet.ts';

const PANELS = '[data-expressinho-platform], [data-route-planner-summary-dock], [data-route-planner-bottom-dock], [data-map-bottom-controls], .programs-hud, .programs-hud__detail, .pade-team, .route-planning-journey, aside, nav, [role="dialog"], [role="complementary"], [data-tutorial="main-navigation"]';
const CONTROLS = 'button, input, select, [role="combobox"]';

/** Painted containers are solid platforms, including their non-clickable gaps. */
export function collectExpressinhoObstacles(workspace: HTMLElement, companion: HTMLElement | null): PetRect[] {
  const bounds = workspace.getBoundingClientRect();
  const styles = new Map<HTMLElement, CSSStyleDeclaration>();
  const styleOf = (element: HTMLElement) => {
    if (!styles.has(element)) styles.set(element, getComputedStyle(element));
    return styles.get(element)!;
  };
  const painted = (element: HTMLElement) => {
    const style = styleOf(element);
    return style.opacity !== '0' && (!(style.backgroundColor === 'transparent' || /rgba\([^)]*,\s*0(?:\.0+)?\)$/.test(style.backgroundColor)) || style.backgroundImage !== 'none');
  };
  // Transparent layout wrappers can span far beyond the white card. Only
  // explicitly registered platforms may use that compound bounding box.
  const candidates = new Set<HTMLElement>([...workspace.querySelectorAll<HTMLElement>(PANELS)]
    .filter(element => painted(element) || element.matches('[data-expressinho-platform]')));
  const controls = [...workspace.querySelectorAll<HTMLElement>(CONTROLS)].filter(element => !companion?.contains(element));
  const measured = new Map<HTMLElement, DOMRect | null>();
  const rectangle = (element: HTMLElement): DOMRect | null => {
    if (measured.has(element)) return measured.get(element)!;
    if (companion?.contains(element) || element.closest('[data-expressinho-ignore], .mapboxgl-canvas-container, .mapboxgl-marker') || !element.getClientRects().length) return null;
    let rect = element.getBoundingClientRect();
    if (!painted(element) && element.matches('[data-expressinho-platform]')) {
      // A collapsed HUD still has a wide layout wrapper. Its platform must
      // follow the visible restore button, not that invisible wrapper.
      const children = [...element.children].filter((child): child is HTMLElement => child instanceof HTMLElement)
        .filter(child => !['absolute', 'fixed'].includes(styleOf(child).position))
        .map(child => rectangle(child)).filter((child): child is DOMRect => !!child);
      if (!children.length) { measured.set(element, null); return null; }
      const left = Math.min(...children.map(child => child.left)), top = Math.min(...children.map(child => child.top));
      rect = new DOMRect(left, top, Math.max(...children.map(child => child.right)) - left, Math.max(...children.map(child => child.bottom)) - top);
    }
    let left = Math.max(bounds.left, rect.left), right = Math.min(bounds.right, rect.right);
    let top = Math.max(bounds.top, rect.top), bottom = Math.min(bounds.bottom, rect.bottom);
    for (let ancestor: HTMLElement | null = element; ancestor && ancestor !== workspace.parentElement; ancestor = ancestor.parentElement) {
      const style = styleOf(ancestor);
      if (Number(style.opacity) <= .01 || style.visibility === 'hidden' || style.display === 'none') { measured.set(element, null); return null; }
      if (ancestor === element) continue;
      const clip = ancestor.getBoundingClientRect();
      if (/hidden|clip|auto|scroll/.test(style.overflowX)) { left = Math.max(left, clip.left); right = Math.min(right, clip.right); }
      if (/hidden|clip|auto|scroll/.test(style.overflowY)) { top = Math.max(top, clip.top); bottom = Math.min(bottom, clip.bottom); }
    }
    const visible = right > left && bottom > top ? new DOMRect(left, top, right - left, bottom - top) : null;
    measured.set(element, visible);
    return visible;
  };
  for (const parent of workspace.querySelectorAll<HTMLElement>('div, section, aside, nav')) {
      if (companion?.contains(parent) || parent.closest('[data-expressinho-ignore]')) continue;
      if (!painted(parent)) continue;
      const rect = rectangle(parent);
      if (!rect) continue;
      // Exclude the full map background; keep bars, cards and side panels.
      if (rect.width >= 40 && rect.height >= 24 && rect.width * rect.height < bounds.width * bounds.height * .85) candidates.add(parent);
  }
  controls.forEach(control => candidates.add(control));
  const rectangles = [...candidates]
    .map(rectangle).filter((rect): rect is DOMRect => !!rect)
    .map(rect => ({ left: rect.left - bounds.left, top: rect.top - bounds.top, right: rect.right - bounds.left, bottom: rect.bottom - bounds.top }))
    .sort((a, b) => (b.right - b.left) * (b.bottom - b.top) - (a.right - a.left) * (a.bottom - a.top));
  const solid: PetRect[] = [];
  for (const rect of rectangles) {
    // A button or metric inside a white bar must not split its walking surface.
    if (!solid.some(parent => rect.left >= parent.left && rect.right <= parent.right && rect.top >= parent.top && rect.bottom <= parent.bottom)) solid.push(rect);
  }
  return solid;
}
