import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoProject, rainClosures } from '../site/demo.js';
import { describeFit, solvePlan, validateProject } from '../site/planner.js';

function fixture() {
  return structuredClone(demoProject);
}

test('the initial plan keeps all vendors in their original bays', () => {
  const project = fixture();
  const plan = solvePlan(project);
  assert.deepEqual(plan.stats, { placed: 8, waiting: 0, moved: 0, priorityPlaced: 2, preferred: 8 });
  assert.deepEqual(
    { ...plan.assignments },
    Object.fromEntries(project.vendors.map((vendor) => [vendor.id, vendor.originalBay])),
  );
});

test('the rain scenario reroutes four vendors and explains the power bottleneck', () => {
  const project = fixture();
  project.bays.forEach((bay) => { bay.closed = rainClosures.includes(bay.id); });
  const plan = solvePlan(project);

  assert.deepEqual(plan.stats, { placed: 7, waiting: 1, moved: 4, priorityPlaced: 2, preferred: 5 });
  assert.equal(plan.assignments.coffee, 'B1');
  assert.equal(plan.assignments.tacos, 'A2');
  assert.equal(plan.assignments.loaf, undefined);
  assert.deepEqual(plan.waiting, [{ vendorId: 'loaf', reason: 'All 2 compatible open bays are assigned (A2, B1).' }]);

  const bays = new Map(project.bays.map((bay) => [bay.id, bay]));
  for (const vendor of project.vendors) {
    if (plan.assignments[vendor.id]) {
      assert.deepEqual(describeFit(vendor, bays.get(plan.assignments[vendor.id])), []);
    }
  }
  assert.equal(new Set(Object.values(plan.assignments)).size, plan.stats.placed);
  assert.deepEqual(solvePlan(project), plan);
});

test('an augmenting path moves a flexible vendor to maximize placements', () => {
  const project = fixture();
  const [powered, , plain] = project.bays;
  const [, loaf, flowers] = project.vendors;
  project.bays = [powered, plain];
  project.vendors = [
    { ...flowers, originalBay: powered.id, priority: true },
    { ...loaf, originalBay: '' },
  ];

  const plan = solvePlan(project);
  assert.deepEqual({ ...plan.assignments }, { flowers: plain.id, loaf: powered.id });
  assert.equal(plan.stats.placed, 2);
  assert.equal(plan.stats.moved, 1);
});

test('keeping an original bay outranks a preferred zone, which then breaks ties', () => {
  const project = fixture();
  project.vendors = [
    { ...project.vendors[2], preferredZone: 'hall' },
    { ...project.vendors[4], preferredZone: 'arcade', originalBay: '' },
  ];
  const plan = solvePlan(project);
  assert.equal(plan.assignments.flowers, 'A3');
  assert.match(plan.assignments.books, /^A/);
  assert.equal(plan.stats.preferred, 1);
});

test('waiting explanations distinguish closed and incompatible capacity', () => {
  const project = fixture();
  project.vendors = [{ ...project.vendors[0], originalBay: '' }];
  project.bays = [{ ...project.bays[3], closed: true }];
  assert.equal(solvePlan(project).waiting[0].reason, 'All bays are closed.');
  project.bays[0].closed = false;
  assert.deepEqual(describeFit(project.vendors[0], project.bays[0]), ['Power required', 'Step-free access required']);
  assert.equal(solvePlan(project).waiting[0].reason, 'No open bay has power, step-free access, and a wide footprint.');
});

test('imports reject duplicate positions, unknown references and non-boolean flags', () => {
  const project = fixture();
  project.name = '  Saturday Market ';
  assert.equal(validateProject(project).name, 'Saturday Market');
  assert.equal(project.name, '  Saturday Market ');

  const overlapping = fixture();
  overlapping.bays[1].col = 1;
  assert.throws(() => validateProject(overlapping), /positions within each zone must be unique/);
  const unknown = fixture();
  unknown.vendors[0].originalBay = 'Z99';
  assert.throws(() => validateProject(unknown), /original bay refers to an unknown ID/);
  const unsafeFlag = fixture();
  unsafeFlag.bays[0].closed = 'false';
  assert.throws(() => validateProject(unsafeFlag), /closed must be true or false/);
});

test('bay labels and original bay assignments give each vendor an unambiguous starting point', () => {
  const repeatedLabel = fixture();
  repeatedLabel.bays[5].label = '  ａ１  ';
  assert.throws(() => validateProject(repeatedLabel), /Bay labels must be unique/);

  const sharedOriginal = fixture();
  sharedOriginal.vendors[1].originalBay = sharedOriginal.vendors[0].originalBay;
  assert.throws(() => validateProject(sharedOriginal), /Original bays assigned to vendors must be unique/);

  sharedOriginal.vendors[0].originalBay = '';
  sharedOriginal.vendors[1].originalBay = '';
  assert.equal(validateProject(sharedOriginal).vendors[1].originalBay, '');
});
