// Categorical ownership colors, shared by the territory API and executive proposals.
export const TERRITORY_PALETTE = Object.freeze([
  '#2563EB', '#E65100', '#00843D', '#D50068', '#6A1B9A', '#00A6B2',
  '#B38A00', '#C62828', '#395321', '#5D4037', '#283593', '#009688',
  '#9E4B00', '#8E0152', '#455A64', '#AC9B00', '#4C9FDE', '#B05CC8',
  '#E68A5C', '#669900',
]);

// OKLab separates hue, lightness and chroma instead of comparing RGB channels.
function lab(hex) {
  const [r, g, b] = [1, 3, 5].map(index => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
    .0259040371 * l + .7827717662 * m - .808675766 * s];
}

export function territoryColorDistance(first, second) {
  const a = lab(first), b = lab(second);
  return Math.hypot(...a.map((value, index) => value - b[index]));
}

const distances = TERRITORY_PALETTE.map(a => TERRITORY_PALETTE.map(b => territoryColorDistance(a, b)));
const validPosition = position => Array.isArray(position) && position.length === 2
  && position.every(Number.isFinite) && Math.abs(position[0]) <= 180 && Math.abs(position[1]) <= 90;

/**
 * Assign against the full authorized structure so filters never change ownership colors.
 * Small scopes receive unique colors; larger scopes prioritize separation between nearby seats.
 * @param {{key: number, position?: number[] | null, group?: string}[]} entries
 */
export function assignTerritoryColors(entries) {
  const nodes = [...new Map(entries.filter(node => Number.isSafeInteger(node.key) && node.key > 0)
    .map(node => [node.key, node])).values()].sort((a, b) => a.key - b.key);
  const neighbors = nodes.map((node, index) => nodes.map((other, at) => {
    let distance = Infinity;
    if (validPosition(node.position) && validPosition(other.position)) {
      const latitude = (node.position[1] + other.position[1]) * Math.PI / 360;
      distance = Math.hypot((node.position[0] - other.position[0]) * Math.cos(latitude), node.position[1] - other.position[1]);
    } else if (node.group && node.group === other.group) distance = 1e6;
    return { at, distance };
  }).filter(other => other.at !== index && Number.isFinite(other.distance))
    .sort((a, b) => a.distance - b.distance || nodes[a.at].key - nodes[b.at].key).slice(0, 6).map(other => other.at));
  // Make proximity symmetric: a small portfolio may neighbor a large one in one direction only.
  const adjacent = neighbors.map(indices => new Set(indices));
  neighbors.forEach((indices, index) => indices.forEach(other => adjacent[other].add(index)));
  const order = nodes.map((_, index) => index).sort((a, b) => adjacent[b].size - adjacent[a].size || nodes[a].key - nodes[b].key);
  const assigned = new Map(), usage = TERRITORY_PALETTE.map(() => 0);
  for (const index of order) {
    const nearby = [...adjacent[index]].flatMap(other => assigned.has(other) ? [assigned.get(other)] : []);
    const unused = usage.some(count => count === 0);
    let best = -1, bestDistance = -1;
    for (let candidate = 0; candidate < usage.length; candidate++) {
      if (unused && usage[candidate] > 0) continue;
      // Early assignments also spread colors across the complete set of visible portfolios.
      const references = nearby.length ? nearby : [...assigned.values()];
      const separation = references.length ? Math.min(...references.map(other => distances[candidate][other])) : 1;
      if (separation > bestDistance + 1e-9 || Math.abs(separation - bestDistance) <= 1e-9 && usage[candidate] < usage[best]) {
        best = candidate; bestDistance = separation;
      }
    }
    assigned.set(index, best); usage[best]++;
  }
  // An early assignment cannot see future neighbors. Revisit it once every seat has a color.
  // Swaps retain the complete palette instead of collapsing large scopes to a few repeated colors.
  for (let pass = 0; pass < 3; pass++) {
    for (const first of order) for (const second of new Map([...assigned].map(([index, color]) => [color, index])).values()) {
      if (assigned.get(first) === assigned.get(second)) continue;
      const edges = [first, second].flatMap(index => [...adjacent[index]].map(other => [index, other]));
      if (!edges.length) continue;
      const before = edges.map(([a, b]) => distances[assigned.get(a)][assigned.get(b)]);
      const colorAt = index => assigned.get(index === first ? second : index === second ? first : index);
      const after = edges.map(([a, b]) => distances[colorAt(a)][colorAt(b)]);
      const penalty = values => values.reduce((sum, distance) => sum + 1 / (distance + .02) ** 2, 0);
      if (Math.min(...after) + 1e-9 >= Math.min(...before) && penalty(after) < penalty(before) - 1e-9) {
        const color = assigned.get(first); assigned.set(first, assigned.get(second)); assigned.set(second, color);
      }
    }
  }
  // Large scopes can trade an almost identical shade for a color reused farther away.
  if (nodes.length > TERRITORY_PALETTE.length) for (let pass = 0; pass < 3; pass++) {
    for (const index of order) {
      const nearby = [...adjacent[index]].map(other => assigned.get(other));
      if (!nearby.length) continue;
      const previous = assigned.get(index);
      if (usage[previous] <= 1) continue;
      let best = previous;
      let separation = Math.min(...nearby.map(other => distances[best][other]));
      for (let candidate = 0; candidate < usage.length; candidate++) {
        const next = Math.min(...nearby.map(other => distances[candidate][other]));
        if (next > separation + 1e-9) { best = candidate; separation = next; }
      }
      usage[previous]--; usage[best]++;
      assigned.set(index, best);
    }
  }
  return new Map(nodes.map((node, index) => [node.key, TERRITORY_PALETTE[assigned.get(index)]]));
}
