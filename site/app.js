import { demoProject, rainClosures } from './demo.js';
import { describeFit, solvePlan, validateProject } from './planner.js';
import { decodeFragment, encodeFragment, parsePlan, planCsv, serializePlan } from './snapshot.js';
import { compareRecovery, withReopenedBays } from './recovery.js';
import { createArrivalSlip, encodeArrivalFragment, decodeArrivalFragment, renderArrivalSlip } from './handoff.js';
import { readVendorRoster, vendorCsvTemplate } from './roster.js';

const workbench = document.querySelector('#workbench');
const dialog = document.querySelector('#dialog');
const pageNotice = document.querySelector('#page-notice');
const announcement = document.querySelector('#plan-announcement');
const arrivalView = document.querySelector('#arrival-view');
const organizerView = ['#organizer-header', '#organizer-view', '#organizer-footer'].map(selector => document.querySelector(selector));
const organizerTitle = document.title;
const storageKey = 'canopy-plan:v1';
const sampleState = () => ({ kind: 'demo', project: structuredClone(demoProject) });

let state = sampleState();
let plan;
let evaluatedProject;
let recoverySummary;
let activeTab = 'moves';
let editing = { tab: 'event', selection: '' };
let shared = false;
let dialogOrigin;
let undoClosures = null;
let pendingRoster;

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

const countLabel = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

function showPageNotice(message) {
  pageNotice.hidden = !message;
  pageNotice.textContent = message;
}

function saveLocal() {
  if (shared) return;
  try {
    localStorage.setItem(storageKey, serializePlan(state));
    document.querySelector('#footer-status').textContent = 'Draft saved in this browser';
  } catch {
    document.querySelector('#footer-status').textContent = 'Browser storage unavailable · use Share plan to save a copy';
  }
}

function renderScenario(closedCount) {
  const canSimulate = state.kind === 'demo';
  const sampleIsActive = canSimulate && rainClosures.every(id => state.project.bays.some(bay => bay.id === id && bay.closed));
  const undo = undoClosures ? '<button class="button button-quiet button-small" type="button" data-action="undo-closures">Undo</button>' : '';
  const reopen = closedCount ? '<button class="button button-quiet button-small" type="button" data-action="reopen">Reopen all</button>' : '';
  const simulate = canSimulate && !sampleIsActive
    ? '<button class="button button-secondary button-small" type="button" data-action="simulate"><span class="rain-icon" aria-hidden="true">☂</span> Try rain closure</button>' : '';
  return `<div class="scenario"><span class="scenario-label${closedCount ? ' scenario-label--rain' : ''}"><span></span>${closedCount ? countLabel(closedCount, 'closed bay') : 'All bays open'}</span>
    <div class="scenario-actions">${undo}${reopen}${simulate}</div></div>`;
}

function metric(value, label, detail, alert = false) {
  return `<div class="metric${alert ? ' metric-alert' : ''}"><span class="metric-value">${value}</span><div><span class="metric-label">${label}</span><span class="metric-detail">${detail}</span></div></div>`;
}

function renderBay(bay, vendor) {
  const status = bay.closed ? 'closed' : !vendor ? 'empty' : vendor.originalBay && vendor.originalBay !== bay.id ? 'moved' : 'occupied';
  const name = bay.closed ? 'Unavailable' : vendor?.name || 'Open bay';
  const features = [
    [bay.power, 'ϟ', 'Power'],
    [bay.stepFree, '↔', 'Step-free'],
    [bay.wide, '▭', 'Wide'],
  ];
  const featureHtml = features.filter(([enabled]) => enabled).map(([, symbol, text]) =>
    `<span class="feature"><span aria-hidden="true">${symbol}</span> ${text}</span>`).join('');
  const label = `${bay.label}, ${name}${status === 'moved' ? ', moved here' : ''}. View bay details`;
  return `<button class="bay bay--${status}" style="grid-row:${bay.row};grid-column:${bay.col}" type="button" data-action="bay" data-id="${bay.id}" aria-label="${escapeHtml(label)}">
    <span class="bay-top"><span class="bay-label">${escapeHtml(bay.label)}</span><span class="bay-status" aria-hidden="true">${({ closed: '×', moved: '↗', occupied: '●', empty: '○' })[status]}</span></span>
    <strong class="bay-name">${escapeHtml(name)}</strong><span class="bay-features">${featureHtml}</span>
  </button>`;
}

function renderMap() {
  const { bays, zones, vendors } = state.project;
  const assignments = new Map(vendors.map(vendor => [plan.assignments[vendor.id], vendor]));
  const zoneHtml = zones.map(zone => {
    const zoneBays = bays.filter(bay => bay.zone === zone.id).sort((first, second) => first.row - second.row || first.col - second.col);
    const columns = Math.max(1, ...zoneBays.map(bay => bay.col));
    const open = zoneBays.filter(bay => !bay.closed).length;
    return `<section class="zone" aria-label="${escapeHtml(zone.name)}"><div class="zone-header"><div><h4>${escapeHtml(zone.name)}</h4>${zone.description ? `<p>${escapeHtml(zone.description)}</p>` : ''}</div><span class="zone-count">${open}/${zoneBays.length} open</span></div>
      ${zoneBays.length ? `<div class="bays" style="--bay-columns:${columns}">${zoneBays.map(bay => renderBay(bay, assignments.get(bay.id))).join('')}</div>` : '<p class="empty-message">Add bays in Edit event to map this zone.</p>'}
    </section>`;
  }).join('');
  return `<section class="map-panel" aria-labelledby="map-title">
    <div class="panel-header"><div><h3 id="map-title">Covered venue</h3><p>Select a bay to close it or see what fits.</p></div><span class="panel-action map-instruction">${countLabel(zones.length, 'zone')} / ${countLabel(bays.length, 'bay')}</span></div>
    <div class="zone-grid">${zoneHtml}</div>
    <div class="legend" aria-label="Bay map legend"><span><i class="legend-dot legend-dot--assigned"></i> Assigned</span><span><i class="legend-dot legend-dot--move"></i> Moved here</span><span><i class="legend-dot legend-dot--closed"></i> Closed</span></div>
  </section>`;
}

function listMoves() {
  const bays = new Map(state.project.bays.map(bay => [bay.id, bay]));
  const zones = new Map(state.project.zones.map(zone => [zone.id, zone.name]));
  const waiting = new Map(plan.waiting.map(item => [item.vendorId, item.reason]));
  return state.project.vendors.map(vendor => {
    const destination = bays.get(plan.assignments[vendor.id]);
    const original = bays.get(vendor.originalBay);
    if (!destination) return { vendor, type: 'waiting', label: 'Wait', line: waiting.get(vendor.id), detail: original ? `Original bay ${original.label}` : '' };
    if (!original || original.id !== destination.id) {
      const line = `${original ? `${original.label} → ` : 'Assign to '}${destination.label} · ${zones.get(destination.zone)}`;
      return { vendor, type: 'moved', label: original ? 'Move' : 'New', line };
    }
    return { vendor, type: 'kept', label: 'Stay', line: `${destination.label} · ${zones.get(destination.zone)}` };
  }).sort((first, second) => ['waiting', 'moved', 'kept'].indexOf(first.type) - ['waiting', 'moved', 'kept'].indexOf(second.type));
}

function renderRecovery() {
  if (!plan.stats.waiting) return '';
  const { project } = state;
  if (!project.bays.some(bay => bay.closed)) return '';
  recoverySummary ??= compareRecovery(project, plan, { pairs: false });
  const { recommended, reason } = recoverySummary;
  const bay = project.bays.find(bay => bay.id === recommended?.bayIds[0]);
  const note = bay ? `If <strong>${escapeHtml(bay.label)}</strong> can reopen, ${recommended.stats.placed}/${project.vendors.length} vendors fit.` : escapeHtml(reason);
  return `<div class="recommendation"><p>${note}</p>
    <button type="button" class="button button-quiet button-small" data-action="compare">Compare options</button></div>`;
}

function renderMoves(rows) {
  const changes = rows.filter(row => row.type !== 'kept');
  const visible = activeTab === 'moves' ? changes : rows;
  const list = visible.map(({ vendor, label, type, line, detail }) => `<article class="move-row move-row--${type}">
    <span class="move-badge">${label}</span><div class="move-body"><h4>${escapeHtml(vendor.name)}</h4><p>${escapeHtml(line)}</p>${detail ? `<small>${escapeHtml(detail)}</small>` : ''}</div>
    <button class="button button-quiet button-small arrival-action" type="button" data-action="arrival" data-id="${vendor.id}" aria-label="Arrival slip for ${escapeHtml(vendor.name)}">Slip</button></article>`).join('');
  const empty = rows.length
    ? '<div class="moves-empty"><span aria-hidden="true">✓</span><h4>Everyone keeps their bay.</h4><p>Close a bay to see who needs a new spot.</p></div>'
    : '<div class="moves-empty"><h4>No vendors yet.</h4><p>Add a vendor in Edit event to make a move sheet.</p></div>';
  return `<aside class="moves-panel" aria-labelledby="moves-title">
    <div class="panel-header"><div><h3 id="moves-title">Vendor move sheet</h3><p>Share a slip with each vendor who needs an update.</p></div></div>
    <div class="moves-tabs" role="group" aria-label="Vendors to show">
      <button type="button" class="tab" data-action="tab" data-id="moves" aria-pressed="${activeTab === 'moves'}">Action needed <span>${changes.length}</span></button>
      <button type="button" class="tab" data-action="tab" data-id="all" aria-pressed="${activeTab === 'all'}">All vendors <span>${rows.length}</span></button>
    </div>
    <div class="moves-list">${list || empty}</div>
    ${renderRecovery()}
    <div class="moves-footer"><button type="button" class="button button-secondary" data-action="download-csv"${rows.length ? '' : ' disabled'}><span aria-hidden="true">↓</span> Export move sheet</button></div>
  </aside>`;
}

function focusAction(action, id) {
  const elements = workbench.querySelectorAll('[data-action]');
  const replacement = Array.from(elements).find(element => element.dataset.action === action && element.dataset.id === id);
  replacement?.focus({ preventScroll: true });
  return Boolean(replacement);
}

function renderBoard(focus, message = '') {
  const { project } = state;
  if (project !== evaluatedProject) {
    plan = solvePlan(project);
    evaluatedProject = project;
    recoverySummary = undefined;
  }
  const rows = listMoves();
  const notices = rows.filter(row => row.type === 'moved').length;
  const closed = project.bays.filter(bay => bay.closed).length;
  const location = [project.venue, shared ? 'Shared plan' : state.kind === 'demo' ? 'Sample event' : 'Your event'].filter(Boolean).map(escapeHtml).join(' / ');
  workbench.innerHTML = `<div class="workbench-header"><div class="event-heading"><p class="event-location">${location}</p><h2>${escapeHtml(project.name)}</h2></div>${renderScenario(closed)}</div>
    <div class="metrics" aria-label="Plan totals">
      ${metric(`${plan.stats.placed}<small>/${project.vendors.length}</small>`, 'Vendors placed', 'Assigned to compatible bays')}
      ${metric(notices, 'Move notices', 'New bay to communicate')}
      ${metric(plan.stats.waiting, 'Awaiting a bay', 'Needs organizer attention', plan.stats.waiting > 0)}
    </div>
    <div class="workspace-grid">${renderMap()}${renderMoves(rows)}</div>`;
  if (focus && !focusAction(focus.action, focus.id) && focus.action === 'simulate') focusAction('reopen');
  if (message) announcement.textContent = `${message} ${countLabel(plan.stats.placed, 'vendor')} placed, ${plan.stats.waiting} waiting.`;
}

function updateProject(project, { custom = false, focus, message } = {}) {
  const validated = validateProject(project);
  if (custom) undoClosures = null;
  state = { kind: custom ? 'custom' : state.kind, project: validated };
  saveLocal();
  renderBoard(focus, message);
}

function changeClosures(bays, options) {
  undoClosures = state.project.bays;
  updateProject({ ...state.project, bays }, options);
}

function showDialog(title, content, wide = false) {
  if (!dialog.open) dialogOrigin = document.activeElement;
  dialog.classList.toggle('dialog--wide', wide);
  dialog.innerHTML = `<div class="dialog-inner"><div class="dialog-header"><h2 id="dialog-title">${escapeHtml(title)}</h2>
      <button type="button" class="dialog-close" data-action="close-dialog" aria-label="Close dialog">×</button></div>${content}</div>`;
  if (!dialog.open) dialog.showModal();
  const focus = dialog.querySelector('[data-initial-focus]') || dialog.querySelector('.dialog-close');
  focus.focus();
}

dialog.addEventListener('close', () => {
  if (dialogOrigin?.isConnected) dialogOrigin.focus({ preventScroll: true });
});

function showBay(id) {
  const { bays, vendors, zones } = state.project;
  const bay = bays.find(item => item.id === id);
  if (!bay) return;
  const zone = zones.find(item => item.id === bay.zone);
  const vendor = vendors.find(item => plan.assignments[item.id] === bay.id);
  const features = [bay.power ? 'Power' : 'No power', bay.stepFree ? 'Step-free access' : 'Steps at access', bay.wide ? 'Wide footprint' : 'Standard footprint'];
  const preview = {
    ...state.project,
    bays: bays.map(item => item.id === bay.id ? { ...item, closed: !item.closed } : item),
  };
  const result = solvePlan(preview);
  const difference = result.stats.placed - plan.stats.placed;
  const previewText = `${result.stats.placed}/${vendors.length} vendors placed${difference ? ` (${difference > 0 ? '+' : ''}${difference})` : ''}`;
  const blocker = vendor ? describeFit(vendor, bay).join(', ') : '';
  showDialog(`Bay ${bay.label}`, `<p class="dialog-caption">${escapeHtml(zone.name)} · ${bay.closed ? 'Closed' : escapeHtml(vendor?.name || 'Available')}</p>
      <div class="bay-features">${features.map(feature => `<span class="feature">${feature}</span>`).join('')}</div>
      ${blocker ? `<p>${escapeHtml(blocker)}</p>` : ''}
      <div class="bay-preview"><strong>${bay.closed ? 'If reopened' : 'If closed'}</strong><p>${previewText} · ${result.stats.waiting} awaiting a bay</p></div>
      <div class="dialog-actions"><button type="button" class="button button-secondary" data-action="close-dialog">Cancel</button>
        <button type="button" class="button button-primary" data-action="toggle-bay" data-id="${bay.id}">${bay.closed ? 'Reopen bay' : 'Close bay'}</button></div>`);
}

function showRecovery() {
  const { project } = state;
  const { bestPair, singles, recommended, reason, pairSearchLimited } = compareRecovery(project, plan);
  const options = bestPair ? [...singles.slice(0, 1), bestPair, ...singles.slice(1)] : singles;
  const bays = new Map(project.bays.map(bay => [bay.id, bay.label]));
  const priorityCount = project.vendors.filter(vendor => vendor.priority).length;
  const preferenceCount = project.vendors.filter(vendor => vendor.preferredZone).length;
  const renderOption = option => {
    const labels = option.bayIds.map(id => bays.get(id)).join(' + ');
    const delta = option.delta.placed ? ` <strong>+${option.delta.placed}</strong>` : '';
    const stats = option.stats;
    const ties = [priorityCount && `${stats.priorityPlaced}/${priorityCount} priority vendors placed`,
      preferenceCount && `${stats.preferred}/${preferenceCount} zone preferences met`].filter(Boolean).join(' · ');
    return `<article class="recovery-option${option === recommended ? ' recovery-option--suggested' : ''}">
      <div><h3>Reopen ${escapeHtml(labels)}${option === recommended ? ' <span>Suggested</span>' : ''}</h3>
      <p>${stats.placed}/${project.vendors.length} placed${delta} · ${stats.waiting} waiting · ${countLabel(stats.moved, 'move')} from original layout</p>
      ${ties ? `<p class="recovery-ties">${ties}</p>` : ''}</div>
      ${option.delta.placed ? `<button class="button button-secondary button-small" type="button" data-action="apply-recovery" data-id="${option.bayIds.join(',')}" aria-label="Use reopening option for ${escapeHtml(labels)}">Use in plan</button>` : ''}
    </article>`;
  };
  showDialog('Compare reopening options', `<p class="dialog-caption">Currently ${plan.stats.placed} of ${project.vendors.length} vendors have a bay. Compare what changes if these bays become available.</p>
    ${reason ? `<p class="notice">${escapeHtml(reason)}</p>` : ''}
    <div class="recovery-list">${options.slice(0, 6).map(renderOption).join('')}</div>
    ${options.length > 6 ? `<details class="recovery-details"><summary>Show ${options.length - 6} more options</summary><div class="recovery-list">${options.slice(6).map(renderOption).join('')}</div></details>` : ''}
    ${pairSearchLimited ? '<p class="dialog-caption">The pair comparison groups bays with the same capabilities. Other pairs may place the same number of vendors with a different set of moves.</p>' : ''}`,
  true);
}

function showGuide() {
  showDialog('How Canopy Plan works', `<div class="guide-content"><ol>
    <li><strong>Start with your current layout.</strong> Add covered zones, bay capabilities and each vendor’s original bay.</li>
    <li><strong>Close bays as conditions change.</strong> The plan matches vendors to open bays with the power, access and space they require.</li>
    <li><strong>Send the updates.</strong> Give each vendor an arrival slip, share the whole plan with the crew, or export the move sheet as CSV.</li>
  </ol><p>When several layouts fit the same number of vendors, priority vendors go first, then existing assignments and preferred zones.</p></div>
  <div class="dialog-actions"><button type="button" class="button button-primary" data-action="close-dialog">Back to plan</button></div>`);
}

function showArrival(id) {
  const vendor = state.project.vendors.find(item => item.id === id);
  if (!vendor) return;
  let slip;
  try {
    slip = createArrivalSlip(state.project, plan, id);
  } catch (error) {
    showDialog('Arrival slip unavailable', `<p class="notice notice-error">${escapeHtml(error.message)}</p>`);
    return;
  }
  const link = new URL(location.href);
  link.hash = encodeArrivalFragment(slip);
  showDialog(`Arrival slip for ${vendor.name}`, `<p class="dialog-caption">This link gives ${escapeHtml(vendor.name)} their own assignment or waiting status.</p>
    <label class="form-field">Arrival note <span class="field-optional">Optional</span><textarea id="arrival-note" rows="2" maxlength="180" placeholder="Example: Use the east entrance after 7:30 am."></textarea></label>
    <label class="form-field share-field">Snapshot link<input class="share-input" id="share-url" value="${escapeHtml(link.href)}" readonly></label>
    <p id="share-feedback" role="status" class="dialog-caption" hidden></p>
    <div class="dialog-actions"><a id="arrival-preview" class="button button-secondary" href="${escapeHtml(link.href)}" target="_blank" rel="noopener">Preview slip</a>
      <button type="button" class="button button-primary" data-action="copy-link">Copy vendor link</button></div>`);
  dialog.querySelector('#arrival-note').addEventListener('input', event => {
    const current = createArrivalSlip(state.project, plan, id, event.target.value, { issuedAt: new Date(slip.issuedAt) });
    link.hash = encodeArrivalFragment(current);
    dialog.querySelector('#share-url').value = link.href;
    dialog.querySelector('#arrival-preview').href = link.href;
    dialog.querySelector('#share-feedback').hidden = true;
  });
}

async function showShare() {
  const snapshot = state;
  showDialog('Share rain plan', `<p class="dialog-caption">Preparing a snapshot of this plan…</p>`);
  const currentContent = dialog.firstElementChild;
  try {
    const link = new URL(location.href);
    link.hash = await encodeFragment(snapshot);
    if (!dialog.open || dialog.firstElementChild !== currentContent) return;
    showDialog('Share rain plan', `<p class="dialog-caption">Anyone with the link can open this snapshot. It includes the vendor names shown here.</p>
      <label class="form-field">Snapshot link<input class="share-input" id="share-url" value="${escapeHtml(link.href)}" readonly data-initial-focus></label>
      <p id="share-feedback" role="status" class="dialog-caption" hidden></p>
      <div class="dialog-actions"><button type="button" class="button button-secondary" data-action="download-json">Download plan file</button>
      <button type="button" class="button button-primary" data-action="copy-link">Copy link</button></div>`);
  } catch {
    if (!dialog.open || dialog.firstElementChild !== currentContent) return;
    showDialog('Share rain plan', `<p class="notice notice-error">This browser could not create a link. Use a plan file to share the snapshot.</p>
      <div class="dialog-actions"><button type="button" class="button button-primary" data-action="download-json">Download plan file</button></div>`);
  }
}

const field = (label, name, value, attrs = '') => `<label class="form-field">${label}<input name="${name}" value="${escapeHtml(value)}" ${attrs}></label>`;

function selection(label, name, value, choices, allowEmpty = false) {
  const options = allowEmpty ? [['', 'None'], ...choices] : choices;
  return `<label class="form-field">${label}<select name="${name}">${options.map(([id, title]) =>
    `<option value="${escapeHtml(id)}"${id === value ? ' selected' : ''}>${escapeHtml(title)}</option>`).join('')}</select></label>`;
}

const check = (label, name, checked) => `<label class="check-field"><input type="checkbox" name="${name}"${checked ? ' checked' : ''}> ${label}</label>`;

const editorTabs = [['event', 'Event'], ['vendors', 'Vendors'], ['bays', 'Bays'], ['zones', 'Zones']];
const tabTitle = { vendors: 'vendor', bays: 'bay', zones: 'zone' };

function showEditor(tab = 'event', selected = '') {
  editing = { tab, selection: selected };
  const { project } = state;
  const tabs = `<div class="editor-tabs" role="group" aria-label="Event editor sections">${editorTabs.map(([id, label]) =>
    `<button class="tab" type="button" data-action="editor-tab" data-id="${id}" aria-pressed="${tab === id}">${label}</button>`).join('')}</div>`;
  let content;
  if (tab === 'event') {
    content = `<form id="editor-form"><div class="form-grid">${field('Event name', 'name', project.name, 'required maxlength="80" data-initial-focus')}
      ${field('Venue', 'venue', project.venue, 'maxlength="100"')}</div><p class="notice notice-error" data-editor-error role="alert" hidden></p>
      <div class="dialog-actions"><button type="submit" class="button button-primary">Save event</button></div></form>
      <div class="editor-tools"><button type="button" class="button button-quiet button-small" data-action="import-plan">Import plan file</button>
       <input type="file" id="plan-file" accept=".json,application/json" hidden><button type="button" class="button button-quiet button-small" data-action="replace-plan" data-id="blank">Start blank plan</button>
       <button type="button" class="button button-quiet button-small" data-action="replace-plan" data-id="sample">Load sample event</button></div>`;
  } else {
    const item = project[tab].find(entry => entry.id === selected);
    const title = tabTitle[tab];
    const labelOf = entry => entry.name || entry.label;
    const list = project[tab].map(entry => `<button class="editor-row" type="button" data-action="editor-select" data-id="${entry.id}" aria-pressed="${selected === entry.id}">${escapeHtml(labelOf(entry))}</button>`).join('');
    const importButton = tab === 'vendors' ? '<button class="button button-secondary button-small roster-button" type="button" data-action="roster">Import vendor CSV</button>' : '';
    content = `${importButton}<div class="editor-list" aria-label="Existing ${tab}">${list || `<p class="empty-message">No ${tab} yet.</p>`}
      <button class="editor-row" type="button" data-action="editor-select" data-id=":new" aria-pressed="${selected === ':new'}">+ Add ${title}</button></div>
      ${selected ? `<form id="editor-form"><div class="form-grid">${editorFields(tab, item, project)}</div>
        <p class="notice notice-error" data-editor-error role="alert" hidden></p>
        <div class="dialog-actions">${item ? `<button class="button button-quiet" type="button" data-action="confirm-remove" data-id="${item.id}">Remove ${title}</button>` : ''}
        <button type="submit" class="button button-primary">${item ? 'Save' : 'Add'} ${title}</button></div></form>` : ''}`;
  }
  showDialog('Edit event', tabs + content, true);
  if (tab !== 'event' && !selected) dialog.querySelector(`[data-action="editor-tab"][data-id="${tab}"]`).focus();
}

function showRoster() {
  pendingRoster = undefined;
  showDialog('Import vendor CSV', `<p class="dialog-caption">Add vendors from a spreadsheet. Only the Vendor column is required. Use existing bay labels and zone names for optional assignments.</p>
    <p class="notice notice-error" data-editor-error role="alert" hidden></p>
    <div class="dialog-actions"><button type="button" class="button button-quiet" data-action="editor-tab" data-id="vendors">Back to vendors</button>
      <button type="button" class="button button-secondary" data-action="roster-template">Download template</button>
      <button type="button" class="button button-primary" data-action="roster-choose">Choose CSV</button>
      <input type="file" id="vendor-file" accept=".csv,text/csv" hidden></div>`);
}

function previewRoster(project) {
  pendingRoster = project;
  const vendors = project.vendors.slice(state.project.vendors.length);
  const names = vendors.slice(0, 10).map(vendor => `<li>${escapeHtml(vendor.name)}</li>`).join('');
  const remaining = vendors.length - Math.min(vendors.length, 10);
  showDialog(`Add ${countLabel(vendors.length, 'vendor')}?`, `<p class="dialog-caption">These vendors will join the ${state.project.vendors.length} already in this event. The move sheet will recalculate after import.</p>
    <ul class="roster-preview">${names}${remaining ? `<li>Plus ${remaining} more</li>` : ''}</ul>
    <div class="dialog-actions"><button type="button" class="button button-secondary" data-action="roster">Choose another CSV</button>
      <button type="button" class="button button-primary" data-action="roster-accept">Add ${countLabel(vendors.length, 'vendor')}</button></div>`);
}

function editorFields(tab, item, project) {
  const zones = project.zones.map(zone => [zone.id, zone.name]);
  if (tab === 'vendors') {
    const taken = new Set(project.vendors.filter(vendor => vendor.id !== item?.id).map(vendor => vendor.originalBay));
    const bays = project.bays.filter(bay => !taken.has(bay.id)).map(bay => [bay.id, bay.label]);
    return field('Vendor name', 'name', item?.name, 'required maxlength="80" data-initial-focus') +
      field('Category', 'category', item?.category, 'maxlength="40"') +
      selection('Original bay', 'originalBay', item?.originalBay || '', bays, true) +
      selection('Preferred zone', 'preferredZone', item?.preferredZone || '', zones, true) +
      selection('Footprint', 'footprint', item?.footprint || 'standard', [['standard', 'Standard'], ['wide', 'Wide']]) +
      `<div class="check-group">${check('Needs power', 'needsPower', item?.needsPower)}${check('Needs step-free access', 'needsStepFree', item?.needsStepFree)}${check('Priority placement', 'priority', item?.priority)}</div>`;
  }
  if (tab === 'bays') {
    const freeCell = nextBayCell(project, project.zones[0].id);
    return field('Bay label', 'label', item?.label, 'required maxlength="24" data-initial-focus') +
      selection('Zone', 'zone', item?.zone || project.zones[0].id, zones) +
      field('Map row', 'row', item?.row ?? freeCell.row, 'type="number" min="1" max="12" required') +
      field('Map column', 'col', item?.col ?? freeCell.col, 'type="number" min="1" max="12" required') +
      `<div class="check-group">${check('Power available', 'power', item?.power)}${check('Step-free access', 'stepFree', item?.stepFree)}${check('Wide footprint', 'wide', item?.wide)}${check('Closed', 'closed', item?.closed)}</div>`;
  }
  return field('Zone name', 'name', item?.name, 'required maxlength="60" data-initial-focus') +
    field('Description', 'description', item?.description, 'maxlength="140"');
}

function nextBayCell(project, zoneId) {
  const occupied = new Set(project.bays.filter(bay => bay.zone === zoneId).map(bay => `${bay.row},${bay.col}`));
  for (let row = 1; row <= 12; row++) {
    for (let col = 1; col <= 3; col++) {
      if (!occupied.has(`${row},${col}`)) return { row, col };
    }
  }
  return { row: 1, col: 4 };
}

function saveEditor(form) {
  const { tab, selection: selected } = editing;
  const project = structuredClone(state.project);
  const data = new FormData(form);
  const value = name => String(data.get(name) ?? '');
  const checked = name => data.has(name);
  if (tab === 'event') {
    updateProject({ ...project, name: value('name'), venue: value('venue') }, { custom: true, message: 'Event saved.' });
    dialog.close();
    return;
  }

  const id = selected === ':new' ? `${tab[0]}-${crypto.randomUUID().slice(0, 13)}` : selected;
  let entry;
  if (tab === 'vendors') {
    entry = { id, name: value('name'), category: value('category'), originalBay: value('originalBay'),
      preferredZone: value('preferredZone'), footprint: value('footprint'), needsPower: checked('needsPower'),
      needsStepFree: checked('needsStepFree'), priority: checked('priority') };
  } else if (tab === 'bays') {
    entry = { id, label: value('label'), zone: value('zone'), row: Number(value('row')), col: Number(value('col')),
      power: checked('power'), stepFree: checked('stepFree'), wide: checked('wide'), closed: checked('closed') };
  } else {
    entry = { id, name: value('name'), description: value('description') };
  }
  const existing = project[tab].findIndex(item => item.id === id);
  if (existing < 0) project[tab].push(entry);
  else project[tab][existing] = entry;
  updateProject(project, { custom: true, message: `${tabTitle[tab]} saved.` });
  showEditor(tab, id);
  const status = document.createElement('p');
  status.className = 'dialog-caption';
  status.setAttribute('role', 'status');
  status.textContent = `${entry.name || entry.label} saved.`;
  dialog.querySelector('#editor-form .dialog-actions').before(status);
}

function editorError(message) {
  const element = dialog.querySelector('[data-editor-error]');
  if (element) {
    element.hidden = false;
    element.textContent = message;
    return;
  }
  showPageNotice(message);
}

function confirmRemoval(id) {
  const { tab } = editing;
  const { project } = state;
  const entry = project[tab].find(item => item.id === id);
  if (!entry) return;
  if (tab === 'zones' && (project.zones.length === 1 || project.bays.some(bay => bay.zone === id))) {
    editorError(project.zones.length === 1 ? 'Keep at least one covered zone.' : 'Move or remove the bays in this zone first.');
    return;
  }
  const title = tabTitle[tab];
  showDialog(`Remove ${entry.name || entry.label}?`, `<p class="dialog-caption">The move sheet will update when you remove this ${title}.</p>
    <div class="dialog-actions"><button type="button" class="button button-secondary" data-action="cancel-remove">Keep ${title}</button>
    <button type="button" class="button button-primary" data-action="remove-entry" data-id="${id}">Remove ${title}</button></div>`);
}

function removeEntry(id) {
  const { tab } = editing;
  const project = structuredClone(state.project);
  project[tab] = project[tab].filter(item => item.id !== id);
  if (tab === 'zones' || tab === 'bays') {
    const key = tab === 'zones' ? 'preferredZone' : 'originalBay';
    for (const vendor of project.vendors) {
      if (vendor[key] === id) vendor[key] = '';
    }
  }
  updateProject(project, { custom: true, message: `${tabTitle[tab]} removed.` });
  showEditor(tab);
}

function blankState() {
  return { kind: 'custom', project: { name: 'New market', venue: '', zones: [
    { id: 'covered', name: 'Covered area', description: '' },
  ], vendors: [], bays: [] } };
}

let replacement;
function confirmReplace(nextState, name) {
  replacement = nextState;
  showDialog(name, `<p class="dialog-caption">This replaces the plan you are working on. Download a plan file first if you want to keep a copy.</p>
    <div class="dialog-actions"><button type="button" class="button button-secondary" data-action="edit">Keep current plan</button>
    <button type="button" class="button button-primary" data-action="accept-replacement">Open plan</button></div>`);
}

function download(content, filename, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.download = filename;
  anchor.href = url;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyLink() {
  const input = dialog.querySelector('#share-url');
  const feedback = dialog.querySelector('#share-feedback');
  if (!input || !feedback) return;
  feedback.hidden = false;
  try {
    await navigator.clipboard.writeText(input.value);
    feedback.textContent = 'Snapshot link copied.';
  } catch {
    input.focus();
    input.select();
    feedback.textContent = 'The link is selected. Copy it with your browser or keyboard.';
  }
}

document.addEventListener('click', ({ target }) => {
  const button = target.closest('button[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  switch (action) {
    case 'guide': showGuide(); break;
    case 'share': void showShare(); break;
    case 'bay': showBay(id); break;
    case 'arrival': showArrival(id); break;
    case 'compare': showRecovery(); break;
    case 'edit': showEditor(); break;
    case 'close-dialog': dialog.close(); break;
    case 'copy-link': void copyLink(); break;
    case 'download-json': download(serializePlan(state), 'canopy-plan.json', 'application/json'); break;
    case 'download-csv': download('\uFEFF' + planCsv(state.project, plan), 'canopy-move-sheet.csv', 'text/csv;charset=utf-8'); break;
    case 'tab':
      activeTab = id;
      renderBoard({ action, id });
      break;
    case 'simulate':
    case 'reopen': {
      const closureSet = new Set(action === 'simulate' ? rainClosures : []);
      const bays = state.project.bays.map(bay => ({ ...bay, closed: closureSet.has(bay.id) || (action === 'simulate' && bay.closed) }));
      changeClosures(bays, { focus: { action, id }, message: action === 'simulate' ? 'Sample rain closures applied.' : 'All bays reopened.' });
      if (action === 'reopen') focusAction('undo-closures');
      break;
    }
    case 'undo-closures': {
      const bays = undoClosures;
      undoClosures = null;
      updateProject({ ...state.project, bays }, { message: 'Previous bay closures restored.' });
      if (!focusAction('simulate') && !focusAction('reopen')) workbench.querySelector('.bay')?.focus();
      break;
    }
    case 'toggle-bay': {
      const bay = state.project.bays.find(item => item.id === id);
      const bays = state.project.bays.map(item => item === bay ? { ...item, closed: !item.closed } : item);
      dialog.close();
      changeClosures(bays, { focus: { action: 'bay', id }, message: `${bay.label} ${bay.closed ? 'reopened' : 'closed'}.` });
      break;
    }
    case 'apply-recovery': {
      const ids = id.split(',');
      const reopened = withReopenedBays(state.project, ids);
      dialog.close();
      changeClosures(reopened.bays, { focus: { action: 'bay', id: ids[0] }, message: `${countLabel(ids.length, 'bay')} reopened.` });
      break;
    }
    case 'editor-tab': showEditor(id); break;
    case 'editor-select': showEditor(editing.tab, id); break;
    case 'confirm-remove': confirmRemoval(id); break;
    case 'cancel-remove': showEditor(editing.tab, editing.selection); break;
    case 'remove-entry': removeEntry(id); break;
    case 'roster': showRoster(); break;
    case 'roster-template': download('\uFEFF' + vendorCsvTemplate, 'canopy-vendor-template.csv', 'text/csv;charset=utf-8'); break;
    case 'roster-choose': dialog.querySelector('#vendor-file').click(); break;
    case 'roster-accept': {
      const count = pendingRoster.vendors.length - state.project.vendors.length;
      updateProject(pendingRoster, { custom: true, message: `${countLabel(count, 'vendor')} added.` });
      pendingRoster = undefined;
      showEditor('vendors');
      break;
    }
    case 'import-plan': dialog.querySelector('#plan-file').click(); break;
    case 'replace-plan': confirmReplace(id === 'sample' ? sampleState() : blankState(), id === 'sample' ? 'Load sample event?' : 'Start a blank plan?'); break;
    case 'accept-replacement':
      state = replacement;
      replacement = undefined;
      shared = false;
      undoClosures = null;
      history.replaceState(null, '', location.pathname + location.search);
      showPageNotice('');
      activeTab = 'moves';
      saveLocal();
      renderBoard(undefined, 'Plan opened.');
      dialog.close();
      break;
  }
});

dialog.addEventListener('submit', event => {
  if (event.target.id !== 'editor-form') return;
  event.preventDefault();
  try {
    saveEditor(event.target);
  } catch (error) {
    editorError(error.message);
  }
});

dialog.addEventListener('change', async event => {
  if (editing.tab === 'bays' && editing.selection === ':new' && event.target.name === 'zone') {
    const cell = nextBayCell(state.project, event.target.value);
    event.target.form.elements.row.value = cell.row;
    event.target.form.elements.col.value = cell.col;
  }
  if (!['plan-file', 'vendor-file'].includes(event.target.id)) return;
  const file = event.target.files[0];
  if (!file) return;
  const isRoster = event.target.id === 'vendor-file';
  event.target.value = '';
  try {
    if (file.size > 140_000) throw new Error('This file is too large.');
    const text = await file.text();
    if (isRoster) {
      const imported = readVendorRoster(text, state.project);
      if (dialog.open && event.target.isConnected) previewRoster(imported);
      return;
    }
    const imported = parsePlan(text);
    if (dialog.open && event.target.isConnected) confirmReplace(imported, `Open ${imported.project.name}?`);
  } catch (error) {
    if (dialog.open && event.target.isConnected) editorError(`Couldn’t import ${isRoster ? 'the vendor CSV' : 'the plan'}. ${error.message}`);
  }
});

function openLocalDraft() {
  shared = false;
  state = sampleState();
  activeTab = 'moves';
  showPageNotice('');
  const footer = document.querySelector('#footer-status');
  footer.textContent = 'Edits save in this browser';
  try {
    const local = localStorage.getItem(storageKey);
    if (local) {
      state = parsePlan(local);
      footer.textContent = 'Draft saved in this browser';
    }
  } catch {
    showPageNotice('The saved draft could not be opened. You can start with the sample or import a plan file.');
  }
}

async function openLocation() {
  const hash = location.hash;
  if (dialog.open) dialog.close();
  undoClosures = null;
  try {
    const arrival = decodeArrivalFragment(hash);
    if (arrival) {
      organizerView.forEach(element => { element.hidden = true; });
      arrivalView.hidden = false;
      renderArrivalSlip(arrivalView, arrival);
      document.title = `${arrival.vendorName} · Arrival slip · Canopy Plan`;
      arrivalView.querySelector('#arrival-title')?.focus();
      return;
    }
  } catch {
    organizerView.forEach(element => { element.hidden = true; });
    arrivalView.hidden = false;
    document.title = 'Arrival slip unavailable · Canopy Plan';
    arrivalView.innerHTML = `<div class="arrival-unavailable"><h1>Arrival slip unavailable</h1><p>Ask the market organizer for a fresh link.</p><a class="button button-secondary" href="./">Open Canopy Plan</a></div>`;
    return;
  }
  arrivalView.hidden = true;
  arrivalView.replaceChildren();
  organizerView.forEach(element => { element.hidden = false; });
  document.title = organizerTitle;
  try {
    const incoming = await decodeFragment(hash);
    if (hash !== location.hash) return;
    if (incoming) {
      shared = true;
      state = incoming;
      activeTab = 'moves';
      showPageNotice('You opened a shared snapshot. Edits stay in this tab.');
      document.querySelector('#footer-status').textContent = 'Shared snapshot · edits stay in this tab';
    } else {
      openLocalDraft();
    }
  } catch {
    if (hash !== location.hash) return;
    openLocalDraft();
    showPageNotice('This snapshot link could not be opened. Ask for a fresh link or a plan file.');
  }
  renderBoard();
}

window.addEventListener('hashchange', openLocation);
await openLocation();

if (document.querySelector('meta[name="canopy-offline"]') && navigator.serviceWorker) {
  navigator.serviceWorker.register('./worker.js').catch(error => {
    console.warn('Offline files could not be prepared.', error);
  });
}
