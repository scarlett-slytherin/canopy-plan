import { describeFit, solvePlan } from './planner.js';

export function withReopenedBays(project, bayIds) {
  const selected = new Set(bayIds);
  return {
    ...project,
    bays: project.bays.map(bay => bay.closed && selected.has(bay.id) ? { ...bay, closed: false } : bay),
  };
}

function compareOptions(first, second) {
  const byEffect = second.stats.placed - first.stats.placed ||
    second.stats.priorityPlaced - first.stats.priorityPlaced ||
    first.stats.moved - second.stats.moved ||
    second.stats.preferred - first.stats.preferred;
  if (byEffect) return byEffect;
  const firstKey = first.bayIds.join(',');
  const secondKey = second.bayIds.join(',');
  return firstKey < secondKey ? -1 : Number(firstKey > secondKey);
}

function outcome(project, baseline, bayIds) {
  const stats = solvePlan(withReopenedBays(project, bayIds)).stats;
  return {
    bayIds,
    stats,
    delta: {
      placed: stats.placed - baseline.placed,
      waiting: stats.waiting - baseline.waiting,
      moved: stats.moved - baseline.moved,
      priorityPlaced: stats.priorityPlaced - baseline.priorityPlaced,
      preferred: stats.preferred - baseline.preferred,
    },
  };
}

function selectPairs(eligible, byId) {
  if (eligible.length <= 9) {
    return eligible.flatMap((first, index) => eligible.slice(index + 1).map(second => [first, second]));
  }

  const groups = new Map();
  for (const id of eligible) {
    const bay = byId.get(id);
    const key = [bay.power, bay.stepFree, bay.wide].map(Number).join('');
    const group = groups.get(key) || [];
    if (group.length < 2) group.push(id);
    groups.set(key, group);
  }

  // Bays with the same capabilities have the same compatible vendors. Evaluate each
  // distinct pair of capability sets to preserve the best possible placement count.
  const candidates = [...groups.values()];
  return candidates.flatMap((group, index) => {
    const crossGroup = candidates.slice(index + 1).map(other => [group[0], other[0]]);
    return group.length === 2 ? [group, ...crossGroup] : crossGroup;
  });
}

function explainNoRecovery(project, closed) {
  if (!closed.length) return 'There are no closed bays to compare. Add a compatible bay or review vendor requirements.';
  const someVendorFits = closed.some(bay => project.vendors.some(vendor =>
    describeFit(vendor, { ...bay, closed: false }).length === 0));
  if (!someVendorFits) return 'The closed bays do not meet any vendor’s requirements. Add a bay with the missing capabilities.';
  return 'The closed bays can serve vendors who already fit. Add a bay that meets the requirements on the waiting list.';
}

export function compareRecovery(project, baseline = solvePlan(project), { pairs = true } = {}) {
  const empty = { singles: [], bestPair: null, recommended: null, reason: '', pairSearchLimited: false };
  if (baseline.stats.waiting === 0) return { ...empty, reason: 'Every vendor already has a bay.' };

  const closed = project.bays.filter(bay => bay.closed);
  const byId = new Map(closed.map(bay => [bay.id, bay]));
  const singles = closed.map(bay => outcome(project, baseline.stats, [bay.id])).sort(compareOptions);
  const bestSingle = singles[0];
  if (!bestSingle || bestSingle.delta.placed === 0) {
    return { ...empty, singles, reason: explainNoRecovery(project, closed) };
  }
  if (!pairs || bestSingle.stats.waiting === 0) return { ...empty, singles, recommended: bestSingle };

  // Maximum matching size has diminishing returns. A bay that cannot add a place
  // alone cannot contribute an extra place once another bay has reopened.
  const eligible = singles.filter(option => option.delta.placed > 0).map(option => option.bayIds[0]);
  const candidates = selectPairs(eligible, byId);
  let bestPair = null;
  for (const bayIds of candidates) {
    const option = outcome(project, baseline.stats, [...bayIds].sort());
    if (option.stats.placed <= bestSingle.stats.placed) continue;
    if (!bestPair || compareOptions(option, bestPair) < 0) bestPair = option;
  }
  const pairSearchLimited = candidates.length < (eligible.length * (eligible.length - 1)) / 2;
  return { ...empty, singles, bestPair, recommended: bestPair || bestSingle, pairSearchLimited };
}
