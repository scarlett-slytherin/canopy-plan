import assert from 'node:assert/strict';
import test from 'node:test';
import { demoProject, rainClosures } from '../site/demo.js';
import { createArrivalSlip, decodeArrivalFragment, encodeArrivalFragment, renderArrivalSlip } from '../site/handoff.js';
import { solvePlan } from '../site/planner.js';

const issuedAt = new Date('2026-12-10T05:16:00.000Z');
const rainPlan = {
  ...demoProject,
  bays: demoProject.bays.map(bay => ({ ...bay, closed: rainClosures.includes(bay.id) })),
};

test('a vendor slip carries one assignment and preserves Unicode through the URL', () => {
  const project = { ...rainPlan, name: '週末市集', venue: '港口廣場' };
  const slip = createArrivalSlip(project, solvePlan(project), 'coffee', '請於九點前由東門到場。', { issuedAt });
  const fragment = encodeArrivalFragment(slip);
  assert.match(fragment, /^#arrival=[A-Za-z0-9_-]+$/);
  assert.ok(fragment.length < 550);
  assert.deepEqual(decodeArrivalFragment(new URL(`https://example.test/${fragment}`).hash), {
    version: 1,
    status: 'moved',
    eventName: '週末市集',
    venue: '港口廣場',
    vendorName: 'Coffee Counter',
    originalBay: 'A1',
    bay: 'B1',
    zone: 'Tram Hall',
    directions: 'East side, by the tram stop',
    arrivalNote: '請於九點前由東門到場。',
    issuedAt: issuedAt.toISOString(),
  });
  const packet = Buffer.from(fragment.slice('#arrival='.length), 'base64url').toString('utf8');
  assert.doesNotMatch(packet, /Little Ember Tacos|Loaf & Lark|priority|preferredZone/);
});

test('waiting, staying and newly placed vendors receive the appropriate status', () => {
  const waiting = createArrivalSlip(rainPlan, solvePlan(rainPlan), 'loaf', '', { issuedAt });
  assert.deepEqual([waiting.status, waiting.originalBay, waiting.bay, waiting.zone], ['waiting', 'A2', '', '']);
  const stays = createArrivalSlip(demoProject, solvePlan(demoProject), 'coffee', '', { issuedAt });
  assert.deepEqual([stays.status, stays.originalBay, stays.bay], ['stays', 'A1', 'A1']);
  const newVendor = { ...demoProject.vendors[0], id: 'music', name: 'Street Music', originalBay: '' };
  const newProject = { ...demoProject, vendors: [newVendor] };
  const assigned = createArrivalSlip(newProject, solvePlan(newProject), 'music', '', { issuedAt });
  assert.deepEqual([assigned.status, assigned.originalBay, assigned.bay], ['assigned', '', 'A1']);
});

test('invalid slip fragments and unsupported fields are rejected', () => {
  assert.equal(decodeArrivalFragment('#plan=other'), null);
  assert.throws(() => decodeArrivalFragment('#arrival='), /incomplete/);
  assert.throws(() => decodeArrivalFragment('#arrival=&&'), /incomplete/);
  assert.throws(() => decodeArrivalFragment('#arrival=A'), /could not be read/);
  assert.throws(() => decodeArrivalFragment('#arrival=' + 'A'.repeat(6400)), /too large/);
  const version2 = [2, 'waiting', 'Event', '', 'Vendor', '', '', '', '', '', issuedAt.toISOString()];
  const unsupported = '#arrival=' + Buffer.from(JSON.stringify(version2)).toString('base64url');
  assert.throws(() => decodeArrivalFragment(unsupported), /unsupported format/);
  const slip = createArrivalSlip(rainPlan, solvePlan(rainPlan), 'loaf', '', { issuedAt });
  assert.throws(() => encodeArrivalFragment({ ...slip, bay: 'B2' }), /inconsistent bay details/);
});

test('the arrival view escapes organizer text and keeps the return link on the application origin', () => {
  let printCount = 0;
  let onPrint;
  const element = {
    ownerDocument: { baseURI: 'https://example.test/market/#arrival=old', defaultView: { print: () => printCount++ } },
    setAttribute(name, value) { assert.deepEqual([name, value], ['aria-labelledby', 'arrival-title']); },
    querySelector(selector) {
      assert.equal(selector, '.arrival-print');
      return { addEventListener(event, callback) { assert.equal(event, 'click'); onPrint = callback; } };
    },
  };
  const slip = createArrivalSlip(demoProject, solvePlan(demoProject), 'coffee', 'West gate < South gate', { issuedAt });
  renderArrivalSlip(element, { ...slip, eventName: '<img src=x onerror=alert(1)>' }, { organizerHref: 'https://external.test/' });
  assert.match(element.innerHTML, /href="\.\/"/);
  assert.match(element.innerHTML, /West gate &lt; South gate/);
  assert.match(element.innerHTML, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(element.innerHTML, /<img|https:\/\/external\.test/);
  onPrint();
  assert.equal(printCount, 1);
});
