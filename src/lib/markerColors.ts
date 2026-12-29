import type { PartnerPoint } from './mapDataApi';

export function hslToHex(h: number, s: number, l: number): string {
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const hh = ((h % 360) + 360) % 360 / 60;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh >= 0 && hh < 1) [r, g, b] = [c, x, 0];
  else if (hh < 2) [r, g, b] = [x, c, 0];
  else if (hh < 3) [r, g, b] = [0, c, x];
  else if (hh < 4) [r, g, b] = [0, x, c];
  else if (hh < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = light - c / 2;
  const toHex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// A chave da sede mantém a cor estável entre filtros, inclusive com a camada M oculta.
export function multiplierColors(points: Pick<PartnerPoint, 'kind' | 'codMult'>[]) {
  const colors = new Map<number, string>();
  for (const { kind, codMult } of points) {
    if (kind !== 'multiplicador' || codMult == null) continue;
    const hue = (codMult * 29) % 360;
    // Amarelos e verdes precisam de um fundo mais escuro para a letra branca.
    const lightness = hue >= 38 && hue <= 190 ? 30 : 42;
    colors.set(codMult, hslToHex(hue, 76, lightness + (codMult % 3) * 2));
  }
  return colors;
}
