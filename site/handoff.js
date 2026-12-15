const arrivalPrefix = '#arrival=';
const maxFragmentLength = 6400;
const statusLabels = {
  waiting: 'Awaiting a bay',
  moved: 'Bay changed',
  stays: 'Same bay',
  assigned: 'Bay assigned',
};

function plainText(value, label, maxLength, required = false) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (typeof value !== 'string' || (required && !text) || text.length > maxLength) {
    throw new Error(`${label} must be ${required ? '1 to ' : 'at most '}${maxLength} characters.`);
  }
  return text;
}

function validateArrivalSlip(slip) {
  if (slip?.version !== 1 || typeof slip.status !== 'string' || !Object.hasOwn(statusLabels, slip.status)) {
    throw new Error('This arrival slip uses an unsupported format.');
  }
  const assigned = slip.status !== 'waiting';
  const bay = plainText(slip.bay, 'Assigned bay', 24, assigned);
  const originalBay = plainText(slip.originalBay, 'Original bay', 24);
  const zone = plainText(slip.zone, 'Covered zone', 60, assigned);
  const directions = plainText(slip.directions, 'Wayfinding', 140);
  if ((!assigned && (bay || zone || directions)) ||
      (slip.status === 'moved' && (!originalBay || originalBay === bay)) ||
      (slip.status === 'stays' && originalBay !== bay) ||
      (slip.status === 'assigned' && originalBay)) {
    throw new Error('This slip contains inconsistent bay details.');
  }
  const issuedAt = new Date(slip.issuedAt);
  if (Number.isNaN(issuedAt.valueOf()) || issuedAt.toISOString() !== slip.issuedAt) {
    throw new Error('This arrival slip is missing its creation time.');
  }

  return {
    version: 1,
    status: slip.status,
    eventName: plainText(slip.eventName, 'Event name', 80, true),
    venue: plainText(slip.venue, 'Venue', 100),
    vendorName: plainText(slip.vendorName, 'Vendor name', 80, true),
    originalBay,
    bay,
    zone,
    directions,
    arrivalNote: plainText(slip.arrivalNote, 'Arrival note', 180),
    issuedAt: slip.issuedAt,
  };
}

export function createArrivalSlip(project, plan, vendorId, arrivalNote = '', { issuedAt = new Date() } = {}) {
  const vendor = project.vendors.find(item => item.id === vendorId);
  if (!vendor) throw new Error('This vendor is not on the plan.');

  const original = project.bays.find(item => item.id === vendor.originalBay);
  const destination = project.bays.find(item => item.id === plan.assignments[vendorId]);
  const zone = project.zones.find(item => item.id === destination?.zone);
  let status = 'assigned';
  if (!destination) status = 'waiting';
  else if (original) status = original.id === destination.id ? 'stays' : 'moved';

  return validateArrivalSlip({
    version: 1,
    status,
    eventName: project.name,
    venue: project.venue || '',
    vendorName: vendor.name,
    originalBay: original?.label || '',
    bay: destination?.label || '',
    zone: zone?.name || '',
    directions: zone?.description || '',
    arrivalNote,
    issuedAt: issuedAt.toISOString(),
  });
}

export function encodeArrivalFragment(slip) {
  const data = validateArrivalSlip(slip);
  const packet = JSON.stringify([
    data.version, data.status, data.eventName, data.venue, data.vendorName,
    data.originalBay, data.bay, data.zone, data.directions, data.arrivalNote, data.issuedAt,
  ]);
  const bytes = new TextEncoder().encode(packet);
  const binary = Array.from(bytes, byte => String.fromCharCode(byte)).join('');
  const encoded = btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  return arrivalPrefix + encoded;
}

export function decodeArrivalFragment(hash) {
  if (!hash.startsWith(arrivalPrefix)) return null;
  if (hash.length > maxFragmentLength) throw new Error('This arrival link is too large.');
  const payload = hash.slice(arrivalPrefix.length);
  if (!/^[A-Za-z0-9_-]+$/.test(payload)) throw new Error('This arrival link is incomplete.');

  let packet;
  try {
    const bytes = Uint8Array.from(atob(payload.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
    packet = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error('This arrival link could not be read.');
  }
  if (!Array.isArray(packet) || packet.length !== 11) throw new Error('This arrival link is incomplete.');
  const [version, status, eventName, venue, vendorName, originalBay, bay, zone, directions, arrivalNote, issuedAt] = packet;
  return validateArrivalSlip({ version, status, eventName, venue, vendorName, originalBay, bay, zone, directions, arrivalNote, issuedAt });
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

export function renderArrivalSlip(element, slip, { organizerHref = './' } = {}) {
  const data = validateArrivalSlip(slip);
  const { eventName, venue, vendorName, status, bay, zone, directions, originalBay, arrivalNote, issuedAt } = data;
  const document = element.ownerDocument;
  const organizerUrl = new URL(organizerHref, document.baseURI);
  const sameOrigin = organizerUrl.origin === new URL(document.baseURI).origin;
  organizerUrl.hash = '';
  const organizerTarget = sameOrigin && /^https?:$/.test(organizerUrl.protocol) ? organizerUrl.href : './';
  const createdDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(issuedAt));
  const placement = status === 'waiting'
    ? `<div class="arrival-wait"><h2>Wait for a confirmed bay</h2>
      <p>Ask your organizer where to go before setting up.</p>${originalBay ? `<p class="arrival-previous">Original bay ${escapeHtml(originalBay)}</p>` : ''}</div>`
    : `<div class="arrival-here"><span>Bay</span><strong>${escapeHtml(bay)}</strong></div>
      <div class="arrival-wayfinding"><h2>${escapeHtml(zone)}</h2>
        ${directions ? `<p>${escapeHtml(directions)}</p>` : ''}
        ${status === 'moved' ? `<p class="arrival-previous">Previously bay ${escapeHtml(originalBay)}</p>` : ''}
      </div>`;

  element.setAttribute('aria-labelledby', 'arrival-title');
  element.innerHTML = `<div class="arrival-shell">
    <div class="arrival-topline">
      <span class="brand"><span class="brand-mark" aria-hidden="true"></span>Canopy Plan</span>
      <a href="${escapeHtml(organizerTarget)}" class="arrival-back">Open planner</a>
    </div>
    <article class="arrival-pass" data-status="${status}">
      <header class="arrival-heading">
        <p class="arrival-purpose">Vendor arrival slip</p>
        <h1 id="arrival-title" tabindex="-1">${escapeHtml(eventName)}</h1>
        ${venue ? `<p class="arrival-venue">${escapeHtml(venue)}</p>` : ''}
      </header>
      <div class="arrival-vendor"><strong>${escapeHtml(vendorName)}</strong><span class="arrival-status">${statusLabels[status]}</span></div>
      <div class="arrival-destination">${placement}</div>
      ${arrivalNote ? `<section class="arrival-note"><h2>Organizer note</h2><p>${escapeHtml(arrivalNote)}</p></section>` : ''}
      <footer class="arrival-footer">
        <p>Snapshot from <time datetime="${escapeHtml(issuedAt)}">${escapeHtml(createdDate)}</time></p>
        <button type="button" class="button button-secondary arrival-print">Print slip</button>
      </footer>
    </article>
  </div>`;
  element.querySelector('.arrival-print').addEventListener('click', () => document.defaultView?.print());
}
