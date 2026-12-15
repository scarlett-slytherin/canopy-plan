import { validateProject } from './planner.js';

const fragmentPrefix = '#plan=';
const maxSnapshotBytes = 140_000;
const maxFragmentLength = 190_000;
const encoder = new TextEncoder();

export function serializePlan(state) {
  return JSON.stringify({ version: 1, kind: state.kind, project: state.project });
}

export function parsePlan(text) {
  if (encoder.encode(text).length > maxSnapshotBytes) {
    throw new Error('This plan is too large to open.');
  }
  const data = JSON.parse(text);
  if (data?.version !== 1 || !['demo', 'custom'].includes(data.kind)) {
    throw new Error('Choose a Canopy Plan file or open a Canopy Plan link.');
  }
  return { kind: data.kind, project: validateProject(data.project) };
}

function toBase64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function encodeFragment(state) {
  const bytes = encoder.encode(serializePlan(state));
  if (typeof CompressionStream === 'undefined') return fragmentPrefix + 'u.' + toBase64Url(bytes);
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  return fragmentPrefix + 'g.' + toBase64Url(compressed);
}

export async function decodeFragment(fragment) {
  if (!fragment.startsWith(fragmentPrefix)) return null;
  if (fragment.length > maxFragmentLength) throw new Error('This plan link is too large to open.');
  const match = /^#plan=([gu])\.([\w-]+)$/.exec(fragment);
  if (!match) throw new Error('This plan link is incomplete.');
  const bytes = Uint8Array.from(atob(match[2].replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
  const decoder = new TextDecoder('utf-8', { fatal: true });
  if (match[1] === 'u') return parsePlan(decoder.decode(bytes));

  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.getReader();
  const chunks = [];
  let length = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxSnapshotBytes) {
      await reader.cancel();
      throw new Error('This plan is too large to open.');
    }
    chunks.push(decoder.decode(value, { stream: true }));
  }
  chunks.push(decoder.decode());
  return parsePlan(chunks.join(''));
}

function csvCell(value) {
  let text = String(value ?? '');
  if (/^[\s\uFEFF]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function planCsv(project, plan) {
  const header = ['Vendor', 'Category', 'Status', 'Original bay', 'Covered zone', 'Assigned bay', 'Action'];
  const zones = new Map(project.zones.map(zone => [zone.id, zone]));
  const bays = new Map(project.bays.map(bay => [bay.id, bay]));
  const waitlist = new Map(plan.waiting.map(item => [item.vendorId, item.reason]));
  const rows = project.vendors.map(vendor => {
    const original = bays.get(vendor.originalBay);
    const bay = bays.get(plan.assignments[vendor.id]);
    const moved = bay && original && bay.id !== original.id;
    const status = !bay ? 'Waiting' : moved ? 'Moved' : original ? 'Stays' : 'New placement';
    const action = !bay ? waitlist.get(vendor.id) : moved || !original ? `Notify vendor of bay ${bay.label}.` : 'Keep current bay.';
    return [vendor.name, vendor.category, status, original?.label, zones.get(bay?.zone)?.name, bay?.label, action];
  });
  return [header, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
