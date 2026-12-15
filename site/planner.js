function record(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  return value;
}

function list(value, label, min, max) {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    const range = min === 0 ? `up to ${max}` : `${min}–${max}`;
    throw new Error(`${label} must contain ${range} entries.`);
  }
  return value;
}

function text(value, label, max, optional = false) {
  const result = typeof value === 'string' ? value.trim() : '';
  if ((typeof value !== 'string' && !(optional && value === undefined)) ||
      (!optional && !result) || result.length > max) {
    const range = optional ? `up to ${max}` : `1–${max}`;
    throw new Error(`${label} must be text with ${range} characters.`);
  }
  return result;
}

function id(value, label) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,31}$/.test(value)) {
    throw new Error(`${label} needs an ID of 1–32 letters, digits, underscores or hyphens.`);
  }
  return value;
}

function flag(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(`${label} must be true or false.`);
  }
  return value;
}

function coordinate(value, label) {
  if (!Number.isInteger(value) || value < 1 || value > 12) {
    throw new Error(`${label} must be a whole number from 1 to 12.`);
  }
  return value;
}

function reference(value, label, validIds, optional = false) {
  if (optional && (value === '' || value === undefined)) return '';
  if (!validIds.has(value)) throw new Error(`${label} refers to an unknown ID.`);
  return value;
}

function getIds(entries, label, key = (entry) => entry.id) {
  const ids = new Set(entries.map(key));
  if (ids.size !== entries.length) throw new Error(`${label} must be unique.`);
  return ids;
}

export function validateProject(input) {
  const project = record(input, 'Project');
  const name = text(project.name, 'Market name', 80);
  const venue = text(project.venue, 'Venue', 100, true);

  const zones = list(project.zones, 'Zones', 1, 8).map((inputZone, index) => {
    const label = `Zone ${index + 1}`;
    const zone = record(inputZone, label);
    return {
      id: id(zone.id, label),
      name: text(zone.name, `${label} name`, 60),
      description: text(zone.description, `${label} description`, 140, true),
    };
  });
  const zoneIds = getIds(zones, 'Zone IDs');

  const bays = list(project.bays, 'Bays', 0, 80).map((inputBay, index) => {
    const label = `Bay ${index + 1}`;
    const bay = record(inputBay, label);
    return {
      id: id(bay.id, label),
      label: text(bay.label, `${label} label`, 24),
      zone: reference(bay.zone, `${label} zone`, zoneIds),
      row: coordinate(bay.row, `${label} row`),
      col: coordinate(bay.col, `${label} column`),
      power: flag(bay.power, `${label} power`),
      stepFree: flag(bay.stepFree, `${label} step-free access`),
      wide: flag(bay.wide, `${label} wide footprint`),
      closed: flag(bay.closed, `${label} closed`),
    };
  });
  const bayIds = getIds(bays, 'Bay IDs');
  getIds(bays, 'Bay positions within each zone', (bay) => `${bay.zone}/${bay.row}/${bay.col}`);
  getIds(bays, 'Bay labels', (bay) => bay.label.normalize('NFKC').toLowerCase());

  const vendors = list(project.vendors, 'Vendors', 0, 80).map((inputVendor, index) => {
    const label = `Vendor ${index + 1}`;
    const vendor = record(inputVendor, label);
    if (!['standard', 'wide'].includes(vendor.footprint)) {
      throw new Error(`${label} footprint must be standard or wide.`);
    }
    return {
      id: id(vendor.id, label),
      name: text(vendor.name, `${label} name`, 80),
      category: text(vendor.category, `${label} category`, 40, true),
      needsPower: flag(vendor.needsPower, `${label} needs power`),
      needsStepFree: flag(vendor.needsStepFree, `${label} needs step-free access`),
      footprint: vendor.footprint,
      priority: flag(vendor.priority, `${label} priority`),
      preferredZone: reference(vendor.preferredZone, `${label} preferred zone`, zoneIds, true),
      originalBay: reference(vendor.originalBay, `${label} original bay`, bayIds, true),
    };
  });
  getIds(vendors, 'Vendor IDs');
  getIds(vendors.filter((vendor) => vendor.originalBay), 'Original bays assigned to vendors', (vendor) => vendor.originalBay);
  return { name, venue, zones, vendors, bays };
}

export function describeFit(vendor, bay) {
  const failures = [];
  if (bay.closed) failures.push('Bay is closed');
  if (vendor.needsPower && !bay.power) failures.push('Power required');
  if (vendor.needsStepFree && !bay.stepFree) failures.push('Step-free access required');
  if (vendor.footprint === 'wide' && !bay.wide) failures.push('Wide footprint required');
  return failures;
}

function addEdge(graph, from, to, cost) {
  const edge = { to, cost, capacity: 1, reverse: graph[to].length };
  graph[to].push({ to: from, cost: -cost, capacity: 0, reverse: graph[from].length });
  graph[from].push(edge);
  return edge;
}

function sendUnit(graph, source, sink) {
  const distance = Array(graph.length).fill(Infinity);
  const previous = Array(graph.length);
  const queue = [source];
  const queued = new Set(queue);
  distance[source] = 0;

  // An augmenting path may undo earlier matches, so reverse edges can have negative cost.
  for (let head = 0; head < queue.length; head += 1) {
    const node = queue[head];
    queued.delete(node);

    for (const edge of graph[node]) {
      const cost = distance[node] + edge.cost;
      if (edge.capacity === 0 || cost >= distance[edge.to]) continue;
      distance[edge.to] = cost;
      previous[edge.to] = { node, edge };
      if (!queued.has(edge.to)) {
        queue.push(edge.to);
        queued.add(edge.to);
      }
    }
  }

  if (!previous[sink]) return false;
  for (let at = sink; at !== source;) {
    const { node, edge } = previous[at];
    edge.capacity = 0;
    graph[at][edge.reverse].capacity = 1;
    at = node;
  }
  return true;
}

function explainWaiting(vendor, bays) {
  const compatible = bays.filter((bay) => describeFit(vendor, bay).length === 0);
  if (compatible.length) {
    const labels = compatible.slice(0, 3).map((bay) => bay.label);
    if (compatible.length === 1) return `The only compatible open bay (${labels[0]}) is assigned.`;
    const listed = labels.join(', ') + (compatible.length > 3 ? `, +${compatible.length - 3} more` : '');
    return `All ${compatible.length} compatible open bays are assigned (${listed}).`;
  }
  if (bays.every((bay) => bay.closed)) {
    return bays.length ? 'All bays are closed.' : 'No bays have been added.';
  }

  const requirements = [];
  if (vendor.needsPower) requirements.push('power');
  if (vendor.needsStepFree) requirements.push('step-free access');
  if (vendor.footprint === 'wide') requirements.push('a wide footprint');
  const formatter = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' });
  return `No open bay has ${formatter.format(requirements)}.`;
}

export function solvePlan(input) {
  const { vendors, bays } = validateProject(input);
  const source = 0;
  const firstVendor = 1;
  const firstBay = firstVendor + vendors.length;
  const sink = firstBay + bays.length;
  const graph = Array.from({ length: sink + 1 }, () => []);

  // Each level is worth more than the maximum combined gain at all lower levels.
  const base = vendors.length + 1;
  const priorityWeight = base * base;
  const maxScore = priorityWeight + base + 1;
  const choices = vendors.map((vendor, index) => {
    const node = firstVendor + index;
    addEdge(graph, source, node, 0);
    return bays.flatMap((bay, bayIndex) => {
      if (describeFit(vendor, bay).length) return [];
      const score = (vendor.priority ? priorityWeight : 0)
        + (vendor.originalBay === bay.id ? base : 0)
        + (vendor.preferredZone === bay.zone ? 1 : 0);
      const edge = addEdge(graph, node, firstBay + bayIndex, maxScore - score);
      return [{ bay, edge }];
    });
  });
  bays.forEach((bay, index) => addEdge(graph, firstBay + index, sink, 0));

  // Keep augmenting to maximize placements before taking the edge costs into account.
  let placed = 0;
  while (sendUnit(graph, source, sink)) placed += 1;

  const assignments = Object.create(null);
  const waiting = [];
  const stats = { placed, waiting: vendors.length - placed, moved: 0, priorityPlaced: 0, preferred: 0 };
  vendors.forEach((vendor, index) => {
    const occupied = choices[index].find(({ edge }) => edge.capacity === 0);
    if (!occupied) {
      waiting.push({ vendorId: vendor.id, reason: explainWaiting(vendor, bays) });
      return;
    }
    const { bay } = occupied;
    assignments[vendor.id] = bay.id;
    if (vendor.originalBay && vendor.originalBay !== bay.id) stats.moved += 1;
    if (vendor.priority) stats.priorityPlaced += 1;
    if (vendor.preferredZone === bay.zone) stats.preferred += 1;
  });
  return { assignments, waiting, stats };
}
