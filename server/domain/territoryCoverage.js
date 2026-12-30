import { municipalityRings, municipalityTopology, territoryLeader } from '../../shared/territoryGeometry.js';

const graphs = new WeakMap();

// TopoJSON uses ~index for reversed arcs. A vertex alone is not a boundary.
function graphFor(mesh) {
  if (graphs.has(mesh)) return graphs.get(mesh);
  const graph = new Map();
  const topo = municipalityTopology(mesh);
  const owners = new Map();
  for (const [code, geometry] of Object.entries(topo.objects)) {
    const neighbours = new Map();
    graph.set(code, { neighbours, exterior: false });
    for (const arc of geometry.arcs.flat(2)) {
      const index = arc < 0 ? ~arc : arc;
      const other = owners.get(index);
      if (!other) { owners.set(index, code); continue; }
      owners.delete(index);
      if (other === code) continue;
      let length = neighbours.get(other) ?? 0;
      const points = topo.arcs[index];
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        length += Math.hypot((a[0] - b[0]) * Math.cos((a[1] + b[1]) * Math.PI / 360), a[1] - b[1]);
      }
      if (length > 0) {
        neighbours.set(other, length);
        graph.get(other).neighbours.set(code, length);
      }
    }
  }
  for (const code of owners.values()) graph.get(code).exterior = true;
  graphs.set(mesh, graph);
  return graph;
}

// A partner can share cities with another partner. Only fill a missing component
// when its entire land boundary belongs to that partner and no other links exist.
export function enclosedMunicipalities(linked, mesh) {
  const graph = graphFor(mesh);
  const seen = new Set(linked.keys());
  const enclosed = new Map();
  for (const start of graph.keys()) {
    if (seen.has(start)) continue;
    const component = new Set([start]);
    const owners = new Set();
    let exterior = false;
    for (const code of component) {
      seen.add(code);
      const node = graph.get(code);
      exterior ||= node.exterior;
      for (const adjacent of node.neighbours.keys()) {
        if (linked.has(adjacent)) for (const key of linked.get(adjacent)) owners.add(key);
        else if (!seen.has(adjacent)) component.add(adjacent);
      }
    }
    if (!exterior && owners.size === 1) for (const code of component) enclosed.set(code, owners.values().next().value);
  }
  return enclosed;
}

function inheritNeighbours(decisions, mesh) {
  if (!decisions.size || decisions.size === mesh.size) return;
  const graph = graphFor(mesh);
  const missing = new Set([...mesh.keys()].filter(code => !decisions.has(code)));
  // Work in simultaneous waves so row order cannot change the boundary.
  while (missing.size) {
    const next = new Map();
    for (const code of missing) {
      let best, longest = 0;
      for (const [other, length] of graph.get(code).neighbours) {
        const candidate = decisions.get(other);
        if (!candidate) continue;
        if (length > longest || length === longest && (candidate.key < best.key
          || candidate.key === best.key && candidate.source < best.source)) {
          best = candidate;
          longest = length;
        }
      }
      if (best) next.set(code, { ...best, method: 'boundary' });
    }
    if (!next.size) break;
    for (const [code, decision] of next) { decisions.set(code, decision); missing.delete(code); }
  }
  // Ocean islands (e.g. Fernando de Noronha) have no land border.
  for (const code of missing) {
    if (graph.get(code).neighbours.size) continue;
    const points = municipalityRings(mesh.get(code).geometry).flat();
    let nearest, distance = Infinity;
    for (const [other, decision] of decisions) {
      if (other.slice(0, 2) !== code.slice(0, 2) || decision.method === 'island') continue;
      for (const [lng, lat] of municipalityRings(mesh.get(other).geometry).flat()) {
        for (const [x, y] of points) {
          const d = Math.hypot((x - lng) * Math.cos(y * Math.PI / 180), y - lat);
          if (d < distance || d === distance && decision.key < nearest.key) { nearest = decision; distance = d; }
        }
      }
    }
    if (nearest) decisions.set(code, { ...nearest, method: 'island' });
  }
}

export function territoryCoverage(rows, mesh, managers, normalizeCode) {
  const byCode = new Map();
  for (const row of rows) {
    const code = normalizeCode(row.cdMunic);
    if (!mesh.has(code)) continue;
    if (!byCode.has(code)) byCode.set(code, []);
    byCode.get(code).push(row);
  }
  const decisions = new Map();
  for (const [code, group] of byCode) {
    const active = group.some(row => row.activeCount > 0);
    const votes = group.map(row => ({ key: Number(row.chaveSupervisao), agency: row.codAg,
      count: active ? row.activeCount : row.historyCount })).filter(vote => vote.count > 0);
    const key = territoryLeader(votes);
    if (!key) continue;
    const visible = votes.filter(vote => managers.get(vote.key)?.agencies.has(String(vote.agency)));
    decisions.set(code, { key, source: code, method: active ? 'active' : 'history', votes: visible });
  }
  inheritNeighbours(decisions, mesh);
  // Neither hidden winners nor their agency keys are returned to the client.
  for (const [code, decision] of decisions) {
    if (!decision.votes.some(vote => vote.key === decision.key)) decisions.delete(code);
  }
  return decisions;
}
