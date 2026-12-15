import test from 'node:test';
import assert from 'node:assert/strict';
import { demoProject } from '../site/demo.js';
import { readVendorRoster, vendorCsvTemplate } from '../site/roster.js';

test('imports a quoted multilingual spreadsheet roster without changing existing assignments', () => {
  const csv = '\uFEFF' + vendorCsvTemplate + '"山口, Coffee","Beans ""to go""",A5,Brick Arcade,Wide,Yes,True,1\r\n';
  const result = readVendorRoster(csv, demoProject);
  assert.equal(result.vendors.length, 9);
  assert.deepEqual(result.vendors.slice(0, 8), demoProject.vendors);
  assert.deepEqual(result.vendors.at(-1), {
    id: 'imported-1', name: '山口, Coffee', category: 'Beans "to go"', originalBay: 'A5', preferredZone: 'arcade',
    footprint: 'wide', needsPower: true, needsStepFree: true, priority: true,
  });
});

test('allows a name-only roster and rejects mixed values with actionable row numbers', () => {
  assert.equal(readVendorRoster('Vendor\nNew seller\n', demoProject).vendors.at(-1).name, 'New seller');
  assert.throws(() => readVendorRoster('Vendor,Original bay\nNew seller,A1', demoProject), /Row 2.*original assignment/);
  assert.throws(() => readVendorRoster('Vendor,Needs power\nNew seller,maybe', demoProject), /Row 2.*Yes or No/);
  assert.throws(() => readVendorRoster('Vendor\ncoffee counter', demoProject), /Row 2.*already exists/);
  assert.throws(() => readVendorRoster('Vendor\n"line one\nline two', demoProject), /Row 2.*closing quote/);
});
