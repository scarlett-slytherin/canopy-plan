import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoProject, rainClosures } from '../site/demo.js';
import { solvePlan } from '../site/planner.js';
import { decodeFragment, encodeFragment, parsePlan, planCsv, serializePlan } from '../site/snapshot.js';

function rainProject() {
  const project = structuredClone(demoProject);
  project.bays.forEach((bay) => { bay.closed = rainClosures.includes(bay.id); });
  return project;
}

test('the plan file and share link preserve Unicode names and the closure scenario', async () => {
  const project = rainProject();
  project.name = '夜市 – Saturday Makers Market ☔';
  project.vendors[0].name = 'Café 藝墟';
  const snapshot = { kind: 'custom', project };
  const file = serializePlan(snapshot);

  assert.deepEqual(parsePlan(file), snapshot);
  assert.deepEqual(await decodeFragment(await encodeFragment(snapshot)), snapshot);
  const uncompressed = `#plan=u.${Buffer.from(file, 'utf8').toString('base64url')}`;
  assert.deepEqual(await decodeFragment(uncompressed), snapshot);
});

test('malformed snapshot links fail without a plan', async () => {
  assert.equal(await decodeFragment('#workbench'), null);
  await assert.rejects(decodeFragment('#plan=g.invalid!'), /plan link is incomplete/);
  const invalidVersion = Buffer.from('{"version":2}', 'utf8').toString('base64url');
  await assert.rejects(decodeFragment(`#plan=u.${invalidVersion}`), /Choose a Canopy Plan file/);
});

test('the move sheet records assignments and waiting reasons, and quotes spreadsheet cells', () => {
  const project = rainProject();
  project.vendors[0].name = '=1+1';
  project.vendors[0].category = 'Café, "to go"';
  const csv = planCsv(project, solvePlan(project));

  assert.ok(csv.startsWith('"Vendor","Category","Status","Original bay","Covered zone","Assigned bay","Action"\r\n'));
  assert.ok(csv.includes(`"'=1+1","Café, ""to go""","Moved","A1","Tram Hall","B1","Notify vendor of bay B1."\r\n`));
  assert.ok(csv.includes('"Loaf & Lark","Bakery","Waiting","A2","","","All 2 compatible open bays are assigned (A2, B1)."\r\n'));
});
