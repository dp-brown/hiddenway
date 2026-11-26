// The A–D acceptance matrix (hand-worked 8 July 2026, "HiddenWay — Acceptance Test Matrix (2026/27)").
// Its "take-home" is gross income − contributions paid − tax − NI, which is the
// engine's "left in your pocket" under the corrected §6 rule.
const test = require('node:test');
const assert = require('node:assert/strict');
const { analyse, reconcile } = require('../engine/analyse.js');
const { getPA } = require('../engine/engine.js');
const { RATES_2026_27_ENWNI: R } = require('../engine/rates.js');

const allReconcile = a => [a.before, a.after].filter(Boolean)
  .forEach(c => Object.entries(reconcile(c)).forEach(([k, ok]) => assert.ok(ok, k)));

test('Matrix A — employed, relief at source', () => {
  const a = analyse({ salary: 110000, contributions: [{ method: 'relief_at_source', amount: 8000 }] });
  const b = a.before;
  assert.equal(b.ani, 100000);
  assert.equal(b.personalAllowance, 12570);
  assert.equal(b.incomeTax, 29432);
  assert.equal(b.relief.toClaim, 4000);
  assert.equal(b.relief.addedToPot, 2000);
  assert.equal(b.relief.total, 6000);
  assert.equal(b.ni, 4211);
  assert.equal(b.leftInPocket, 68357);
  assert.equal(a.state, 'escaped');
  allReconcile(a);
});

test('Matrix B — employed, salary sacrifice', () => {
  const a = analyse({ salary: 105000, contributions: [{ method: 'sacrifice', amount: 5000 }] });
  const b = a.before;
  assert.equal(b.personalAllowance, 12570);
  assert.equal(b.incomeTax, 27432);
  assert.equal(b.relief.sacrificeNI, 100);
  assert.equal(b.relief.payroll, 3100);
  assert.equal(b.relief.total, 3100);
  assert.equal(b.ni, 4011);
  assert.equal(b.leftInPocket, 68557);
  allReconcile(a);
});

test('Matrix C — employed with dividends, net pay', () => {
  const a = analyse({ salary: 95000, dividends: 15000, contributions: [{ method: 'net_pay', amount: 10000 }] });
  const b = a.before;
  assert.equal(b.ani, 100000);
  assert.equal(b.personalAllowance, 12570);
  assert.equal(b.taxDetail.nonSavings, 21432);
  assert.equal(b.taxDetail.dividends, 5184);       // £5,183.75
  assert.equal(b.relief.payroll, 6000);
  assert.equal(b.ni, 3911);
  assert.equal(b.leftInPocket, 69473);              // £69,473.65 before rounding
  // The trap is judged on ANI, not salary: without the contribution this person is in Band B.
  assert.equal(analyse({ salary: 95000, dividends: 15000 }).state, 'B');
  allReconcile(a);
});

test('Matrix D — self-employed with rental, relief at source', () => {
  const a = analyse({ earningType: 'self', salary: 112000, rental: 6000,
    contributions: [{ method: 'relief_at_source', amount: 14400 }] });
  const b = a.before;
  assert.equal(b.contributionsGross.reliefAtSource, 18000);
  assert.equal(b.ani, 100000);
  assert.equal(b.personalAllowance, 12570);
  assert.equal(b.incomeTax, 31032);
  assert.equal(b.relief.toClaim, 7200);
  assert.equal(b.relief.addedToPot, 3600);
  assert.equal(b.relief.total, 10800);
  assert.equal(b.ni, 3497);                         // Class 4 on profit only, unreduced
  assert.equal(b.leftInPocket, 69071);
  allReconcile(a);
});

test('Matrix boundaries — personal allowance taper', () => {
  const cases = [[99999, 12570], [100000, 12570], [100001, 12570], [100002, 12569], [125140, 0], [125141, 0]];
  for (const [ani, pa] of cases) assert.equal(getPA(ani, R), pa, `ANI ${ani}`);
  // £125,141 is taxed at 45% above the threshold.
  const E = require('../engine/engine.js');
  const t = s => E.taxPosition({ salary: s, dividends: 0, savings: 0, rental: 0, earningType: 'paye' }, {}, R).incomeTax;
  assert.ok(Math.abs((t(125141) - t(125140)) - 0.45) < 1e-9);
});
