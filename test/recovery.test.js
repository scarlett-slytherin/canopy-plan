import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoProject, rainClosures } from '../site/demo.js';
import { solvePlan } from '../site/planner.js';
import { compareRecovery, withReopenedBays } from '../site/recovery.js';

function rainProject() {
  const project = structuredClone(demoProject);
  for (const bay of project.bays) bay.closed = rainClosures.includes(bay.id);
  return project;
}

test('one reopened bay can restore the demo plan, and all single outcomes remain available', () => {
  const project = rainProject();
  const original = structuredClone(project);
  const recovery = compareRecovery(project);
  assert.deepEqual(recovery.singles.map(({ bayIds, delta }) => [bayIds[0], delta.placed]), [['A1', 1], ['B2', 1], ['A4', 0]]);
  assert.equal(recovery.bestPair, null);
  assert.equal(recovery.pairSearchLimited, false);
  assert.deepEqual(recovery.recommended.bayIds, ['A1']);
  assert.deepEqual(recovery.recommended.delta, { placed: 1, waiting: -1, moved: -1, priorityPlaced: 0, preferred: 3 });
  assert.deepEqual(project, original);
  const updated = withReopenedBays(project, recovery.recommended.bayIds);
  assert.equal(solvePlan(updated).stats.placed, 8);
  assert.equal(project.bays[0].closed, true);
});

test('a pair outranks singles only if it places more vendors', () => {
  const project = rainProject();
  const open = withReopenedBays(project, []);
  open.bays = open.bays.map(bay => bay.id === 'B1' ? { ...bay, closed: true } : bay);
  const baseline = solvePlan(open);
  const singleRecovery = compareRecovery(open, baseline, { pairs: false });
  const recovery = compareRecovery(open, baseline);
  assert.equal(singleRecovery.bestPair, null);
  assert.equal(singleRecovery.recommended.delta.placed, 1);
  assert.equal(recovery.bestPair.delta.placed, 2);
  assert.equal(recovery.bestPair.stats.waiting, 0);
  assert.equal(recovery.recommended, recovery.bestPair);
});

test('two bays that can serve the same waiting vendor add no extra placement together', () => {
  const project = rainProject();
  project.vendors = [
    { ...project.vendors[0], originalBay: '' },
    { ...project.vendors[1], originalBay: '', needsPower: false, needsStepFree: false },
  ];
  project.bays = project.bays.filter(bay => ['A3', 'B3'].includes(bay.id)).map(bay => ({ ...bay, closed: true }));
  const result = compareRecovery(project);
  assert.deepEqual(result.singles.map(option => option.delta.placed), [1, 1]);
  assert.equal(result.bestPair, null);
  assert.equal(result.recommended.stats.waiting, 1);
});

test('the bounded search still checks a rare capability alongside many equivalent bays', () => {
  const project = rainProject();
  project.vendors = [{ ...project.vendors[1], originalBay: '' }, { ...project.vendors[2], originalBay: '' }];
  const sample = project.bays[2];
  project.bays = Array.from({ length: 20 }, (_, index) => ({
    ...sample,
    id: `bay-${index}`,
    label: `Bay ${index}`,
    row: 1 + Math.floor(index / 10),
    col: 1 + (index % 10),
    closed: true,
    power: index === 19,
  }));
  const result = compareRecovery(project);
  assert.equal(result.singles.length, 20);
  assert.equal(result.bestPair.stats.placed, 2);
  assert.ok(result.bestPair.bayIds.includes('bay-19'));
  assert.equal(result.pairSearchLimited, true);
});

test('no-change explanations reflect why reopening cannot improve capacity', () => {
  const project = rainProject();
  assert.equal(compareRecovery(demoProject).singles.length, 0);
  assert.match(compareRecovery(demoProject).reason, /already has a bay/);

  project.vendors = [{ ...project.vendors[0], originalBay: '' }];
  project.bays = project.bays.filter(bay => bay.id === 'A4');
  assert.match(compareRecovery(project).reason, /do not meet any vendor/);
  project.bays = withReopenedBays(project, ['A4']).bays;
  assert.match(compareRecovery(project).reason, /no closed bays/);

  project.vendors.push({ ...demoProject.vendors[2], originalBay: '' });
  project.bays.push({ ...demoProject.bays[2], closed: true });
  const unchanged = compareRecovery(project);
  assert.equal(unchanged.recommended, null);
  assert.match(unchanged.reason, /vendors who already fit/);
});
