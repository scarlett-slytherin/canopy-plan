import { validateProject } from './planner.js';

const columns = ['Vendor', 'Category', 'Original bay', 'Preferred zone', 'Footprint', 'Needs power', 'Needs step-free access', 'Priority'];
export const vendorCsvTemplate = columns.join(',') + '\r\n';

function readCsv(csv) {
  const records = [];
  let row = [];
  let value = '';
  let quoted = false;
  let afterQuote = false;
  let line = 1;
  let rowStart = 1;

  const pushField = () => {
    row.push(value.trim());
    value = '';
    afterQuote = false;
  };
  const pushRow = () => {
    pushField();
    if (row.some(Boolean)) records.push({ line: rowStart, row });
    row = [];
    rowStart = line + 1;
  };

  const text = csv.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          value += char;
          index += 1;
        } else {
          quoted = false;
          afterQuote = true;
        }
      } else {
        value += char;
      }
    } else if (char === ',') {
      pushField();
    } else if (char === '\n') {
      pushRow();
    } else if (char === '"' && !value.trim() && !afterQuote) {
      value = '';
      quoted = true;
    } else if ((afterQuote && char.trim()) || char === '"') {
      throw new Error(`Row ${line} has a quote in an unexpected place. Export a fresh CSV from your spreadsheet.`);
    } else {
      value += char;
    }
    if (char === '\n') line += 1;
  }
  if (quoted) throw new Error(`Row ${rowStart} has a quoted field without a closing quote.`);
  pushRow();
  return records;
}

const normalize = text => text.toLowerCase();

function lookup(label, entries, key, line) {
  if (!label) return '';
  const exact = entries.filter(entry => entry[key] === label);
  const matches = exact.length ? exact : entries.filter(entry => normalize(entry[key]) === normalize(label));
  if (matches.length !== 1) throw new Error(`Row ${line}: “${label}” must match one ${key === 'label' ? 'bay label' : 'zone name'} in this event.`);
  return matches[0].id;
}

function yesNo(value, label, line) {
  if (['yes', 'true', '1'].includes(normalize(value))) return true;
  if (['', 'no', 'false', '0'].includes(normalize(value))) return false;
  throw new Error(`Row ${line}: use Yes or No for ${label}.`);
}

export function readVendorRoster(csv, project) {
  const [header, ...entries] = readCsv(csv);
  const headings = header?.row.map(normalize) ?? [];
  const allowed = columns.map(normalize);
  if (!headings.includes('vendor')) throw new Error('The CSV must have a Vendor column. Download the template for the supported columns.');
  const unknown = headings.find(heading => !allowed.includes(heading));
  if (unknown !== undefined) throw new Error(`The CSV has an unsupported column: “${unknown || '(empty)'}”. Use the template headings.`);
  if (new Set(headings).size !== headings.length) throw new Error('Use each CSV heading only once.');
  if (!entries.length) throw new Error('Add at least one vendor below the CSV headings.');
  if (entries.length + project.vendors.length > 80) throw new Error('An event can have up to 80 vendors.');

  const occupied = new Set(project.vendors.map(vendor => vendor.originalBay).filter(Boolean));
  const names = new Set(project.vendors.map(vendor => normalize(vendor.name)));
  const ids = new Set(project.vendors.map(vendor => vendor.id));
  let nextId = 1;

  const vendors = entries.map(({ line, row }) => {
    if (row.length > headings.length) throw new Error(`Row ${line} has more values than there are headings. Quote any value with a comma.`);
    const read = heading => row[headings.indexOf(heading)] ?? '';
    const name = read('vendor');
    const category = read('category');
    if (!name || name.length > 80) throw new Error(`Row ${line}: Vendor must be 1–80 characters.`);
    if (category.length > 40) throw new Error(`Row ${line}: Category must be at most 40 characters.`);
    if (names.has(normalize(name))) throw new Error(`Row ${line}: a vendor named “${name}” already exists.`);
    names.add(normalize(name));
    const originalBay = lookup(read('original bay'), project.bays, 'label', line);
    if (occupied.has(originalBay)) throw new Error(`Row ${line}: bay “${read('original bay')}” already has an original assignment.`);
    if (originalBay) occupied.add(originalBay);
    const preferredZone = lookup(read('preferred zone'), project.zones, 'name', line);
    const footprint = normalize(read('footprint')) || 'standard';
    if (!['standard', 'wide'].includes(footprint)) throw new Error(`Row ${line}: Footprint must be Standard or Wide.`);
    while (ids.has(`imported-${nextId}`)) nextId += 1;
    const id = `imported-${nextId}`;
    nextId += 1;
    return { id, name, category, originalBay, preferredZone, footprint,
      needsPower: yesNo(read('needs power'), 'Needs power', line),
      needsStepFree: yesNo(read('needs step-free access'), 'Needs step-free access', line),
      priority: yesNo(read('priority'), 'Priority', line) };
  });

  return validateProject({ ...project, vendors: [...project.vendors, ...vendors] });
}
