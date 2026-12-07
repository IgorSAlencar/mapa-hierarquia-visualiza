/** Geographic partition search. Existing hierarchy never enters the search. */
export function balancedExecutiveGroups({ distances, seats, states, vectors, stores, count, separationThresholdKm, edges, maximumSpanKm }: {
  distances: number[][]; seats: ([number, number] | null)[]; states: (string | null)[];
  vectors: number[][]; stores: number[]; count: number; separationThresholdKm: number;
  edges: { a: number; b: number; km: number }[]; maximumSpanKm?: number | null;
}) {
  const size = seats.length, target = size / count;
  // A distant leaf must not become an executive portfolio of one when there is enough team.
  const minimum = Math.max(size >= 2 * count ? 2 : 1, Math.floor(target * .5));
  const maximum = Math.min(size, Math.ceil(target * 1.5));
  const diameter = Math.max(1, ...distances.map(row => Math.max(...row)));
  const dimensions = vectors[0]?.length ?? 0;
  const totals = Array.from({ length: dimensions }, (_, d) => vectors.reduce((sum, row) => sum + row[d], 0) / count);
  const scales = totals.map((_, d) => vectors.reduce((sum, row) => sum + Math.abs(row[d]), 0) / count);
  const useful = scales.flatMap((scale, d) => scale > 1e-9 ? [d] : []);
  const storeTarget = stores.reduce((a, b) => a + b, 0) / count;
  const located = seats.flatMap((seat, index) => seat ? [index] : []);
  const unknown = seats.flatMap((seat, index) => seat ? [] : [index]);
  const adjacency = seats.map(() => new Set<number>());
  const tree = seats.map(() => new Set<number>());
  const cluster = seats.map(() => -1);
  const connect = (a: number, b: number) => { adjacency[a].add(b); adjacency[b].add(a); };
  edges.forEach(edge => { connect(edge.a, edge.b); tree[edge.a].add(edge.b); tree[edge.b].add(edge.a); });
  let clusters = 0;
  for (const first of located) if (cluster[first] === -1) {
    const queue = [first]; cluster[first] = clusters++;
    for (let at = 0; at < queue.length; at++) for (const next of tree[queue[at]])
      if (cluster[next] === -1 && distances[queue[at]][next] <= separationThresholdKm) { cluster[next] = cluster[first]; queue.push(next); }
  }
  for (const a of located) {
    const nearest = located.filter(b => b !== a).sort((b, c) => distances[a][b] - distances[a][c] || b - c);
    nearest.forEach((b, rank) => { if (rank < 4 || distances[a][b] <= separationThresholdKm) connect(a, b); });
  }
  const connected = (group: number[]) => {
    const mapped = group.filter(index => seats[index]);
    if (mapped.length < 2) return true;
    const allowed = new Set(mapped), seen = new Set([mapped[0]]), queue = [mapped[0]];
    for (let at = 0; at < queue.length; at++) for (const next of adjacency[queue[at]])
      if (allowed.has(next) && !seen.has(next)) { seen.add(next); queue.push(next); }
    return seen.size === mapped.length;
  };
  const cache = new Map<string, number>();
  const cost = (group: number[]) => {
    if (group.length < minimum || group.length > maximum) return Infinity;
    const key = [...group].sort((a, b) => a - b).join(',');
    const saved = cache.get(key); if (saved !== undefined) return saved;
    let pairs = 0, pairCount = 0, span = 0;
    const ufCounts = new Map<string, number>();
    let knownStates = 0;
    for (let a = 0; a < group.length; a++) {
      const index = group[a], uf = states[index];
      if (uf) { ufCounts.set(uf, (ufCounts.get(uf) ?? 0) + 1); knownStates++; }
      if (!seats[index]) continue;
      for (let b = a + 1; b < group.length; b++) if (seats[group[b]]) {
        const km = distances[index][group[b]]; pairs += km ** 2; pairCount++; span = Math.max(span, km);
      }
    }
    if ((maximumSpanKm != null && span > maximumSpanKm + 1e-7) || !connected(group)) { cache.set(key, Infinity); return Infinity; }
    const ratio = group.length / target;
    const team = .55 * (ratio - 1) ** 2 + 2 * (Math.max(0, .65 - ratio, ratio - 1.5)) ** 2;
    const load = useful.reduce((sum, d) => sum + ((group.reduce((n, index) => n + vectors[index][d], 0) - totals[d]) / scales[d]) ** 2, 0) / Math.max(1, useful.length);
    const shops = storeTarget > 0 ? (group.reduce((sum, index) => sum + stores[index], 0) / storeTarget - 1) ** 2 : 0;
    const geography = .9 * pairs / Math.max(1, pairCount) / diameter ** 2 + .6 * (span / diameter) ** 2;
    const mapped = group.filter(index => seats[index]);
    const gaps = Math.max(0, new Set(mapped.map(index => cluster[index])).size - 1);
    // Prefer contiguous pieces of the short-edge tree. The richer neighbour graph
    // still permits balanced partitions in branching territories and coincident seats.
    const remaining = new Set(mapped);
    let pieces = 0;
    while (remaining.size) {
      const first = remaining.values().next().value!, queue = [first]; remaining.delete(first); pieces++;
      for (let at = 0; at < queue.length; at++) for (const next of tree[queue[at]]) if (remaining.delete(next)) queue.push(next);
    }
    // Keeping an entire UF is useful, but a large UF can be split to balance workload.
    const stateMix = knownStates ? .65 * (1 - Math.max(...ufCounts.values()) / knownStates) + .12 * (ufCounts.size - 1) : 0;
    const score = team + .65 * load + .6 * shops + geography + stateMix + 4 * gaps + .5 * Math.max(0, pieces - 1);
    cache.set(key, score); return score;
  };
  // Search several spatial orders, including orders that keep UFs together. Dynamic
  // programming chooses all K boundaries jointly, so early cuts cannot freeze a tiny group.
  const orders: number[][] = [], signatures = new Set<string>();
  const addOrder = (order: number[]) => { const key = order.join(','); if (!signatures.has(key)) { signatures.add(key); orders.push(order); } };
  const ufCenters = new Map<string, [number, number]>();
  for (const uf of new Set(states.filter((uf): uf is string => !!uf))) {
    const members = located.filter(index => states[index] === uf);
    if (members.length) ufCenters.set(uf, [0, 1].map(axis => members.reduce((sum, index) => sum + seats[index]![axis], 0) / members.length) as [number, number]);
  }
  for (let direction = 0; direction < 8; direction++) {
    const angle = direction * Math.PI / 8, project = (seat: [number, number]) => seat[0] * Math.cos(angle) + seat[1] * Math.sin(angle);
    const spatial = [...located].sort((a, b) => project(seats[a]!) - project(seats[b]!) || a - b);
    addOrder([...spatial, ...unknown]);
    const byState = [...spatial].sort((a, b) => {
      const ua = states[a], ub = states[b];
      if (ua === ub) return project(seats[a]!) - project(seats[b]!) || a - b;
      const ca = ua ? ufCenters.get(ua)! : seats[a]!, cb = ub ? ufCenters.get(ub)! : seats[b]!;
      return project(ca) - project(cb) || (ua ?? '').localeCompare(ub ?? '') || a - b;
    });
    addOrder([...byState, ...unknown]);
  }
  // Nearest-neighbour paths also cover curved corridors that projections can interleave.
  for (const first of [located[0], located.at(-1)]) if (first != null) {
    const remaining = new Set(located), order = [first]; remaining.delete(first);
    while (remaining.size) {
      const last = order.at(-1)!;
      const next = [...remaining].sort((a, b) => distances[last][a] - distances[last][b] || a - b)[0];
      order.push(next); remaining.delete(next);
    }
    addOrder([...order, ...unknown]);
  }
  let best: number[][] | null = null, bestCost = Infinity;
  for (const order of orders) {
    const scores = Array.from({ length: count + 1 }, () => Array(size + 1).fill(Infinity) as number[]);
    const boundary = Array.from({ length: count + 1 }, () => Array(size + 1).fill(-1) as number[]);
    scores[0][0] = 0;
    for (let k = 1; k <= count; k++) for (let end = k * minimum; end <= size - (count - k) * minimum; end++) {
      for (let start = Math.max((k - 1) * minimum, end - maximum); start <= end - minimum; start++) {
        if (!Number.isFinite(scores[k - 1][start])) continue;
        const score = scores[k - 1][start] + cost(order.slice(start, end));
        if (score < scores[k][end] - 1e-10) { scores[k][end] = score; boundary[k][end] = start; }
      }
    }
    if (scores[count][size] < bestCost - 1e-10) {
      bestCost = scores[count][size]; best = [];
      let end = size;
      for (let k = count; k > 0; k--) { const start = boundary[k][end]; best.unshift(order.slice(start, end)); end = start; }
    }
  }
  if (!best) throw new Error(maximumSpanKm != null
    ? 'A busca não encontrou carteiras com equipe coerente dentro da distância máxima entre sedes. Aumente o número de carteiras ou revise o limite; os gerentes não serão divididos.'
    : 'A busca não encontrou carteiras com equipe coerente e vizinhança geográfica. Revise a quantidade de carteiras.');
  let groups = best;
  // Improve neighbouring boundaries with moves AND exchanges. Exchanges can escape
  // a local minimum without temporarily breaking the minimum management team.
  for (let pass = 0; pass < 12; pass++) {
    let improvement: { a: number; b: number; left: number[]; right: number[] } | null = null, gain = 1e-9;
    for (let a = 0; a < count; a++) for (let b = a + 1; b < count; b++) {
      const left = groups[a], right = groups[b], previous = cost(left) + cost(right);
      const neighbours = (index: number, group: number[]) => !seats[index] || group.some(other => adjacency[index].has(other));
      const consider = (nextLeft: number[], nextRight: number[]) => {
        const delta = previous - cost(nextLeft) - cost(nextRight);
        if (delta > gain) { gain = delta; improvement = { a, b, left: nextLeft, right: nextRight }; }
      };
      for (const index of left) if (neighbours(index, right)) consider(left.filter(value => value !== index), [...right, index]);
      for (const index of right) if (neighbours(index, left)) consider([...left, index], right.filter(value => value !== index));
      for (const i of left) if (neighbours(i, right)) for (const j of right) if (neighbours(j, left))
        consider(left.map(value => value === i ? j : value), right.map(value => value === j ? i : value));
    }
    if (!improvement) break;
    const next: { a: number; b: number; left: number[]; right: number[] } = improvement;
    groups = groups.map((group, index) => index === next.a ? next.left : index === next.b ? next.right : group);
  }
  return { groups, minimum, maximum, cluster };
}
