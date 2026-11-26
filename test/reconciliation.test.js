// Step 5 gate: the worked cases in spec §7, to the pound, and the reconciliation rules.
// Figures asserted here are the ones the spec states. Every column must reconcile.
const test = require('node:test');
const assert = require('node:assert/strict');
const { analyse, reconcile } = require('../engine/analyse.js');

function assertReconciles(a, label) {
  for (const [name, col] of [['before', a.before], ['after', a.after]]) {
    if (!col) continue;
    const rec = reconcile(col);
    for (const [row, ok] of Object.entries(rec)) assert.ok(ok, `${label} ${name}: ${row} does not add up`);
  }
}

const RAS = net => ({ method: 'relief_at_source', amount: net });
const SAC = gbp => ({ method: 'sacrifice', amount: gbp });

test('Case 1 — Band B, relief at source stack', () => {
  const a = analyse({ salary: 128000, contributions: [RAS(8000)] });
  assert.equal(a.state, 'B');
  assert.equal(a.toggle, 'on');
  assert.equal(a.before.contributionsGross.reliefAtSource, 10000);
  assert.equal(a.before.ani, 118000);
  assert.equal(a.before.personalAllowance, 3570);
  assert.equal(a.escapeFigure, 18000);
  assert.equal(a.topUp.gross, 18000);
  assert.equal(a.topUp.net, 14400);
  assert.equal(a.after.ani, 100000);
  assert.equal(a.after.personalAllowance, 12570);
  assert.equal(a.before.incomeAfterTaxAndNI, 83197);
  assert.equal(a.after.incomeAfterTaxAndNI, 90397);
  assert.equal(a.before.taxAndNI - a.after.taxAndNI, 7200);
  assert.equal(a.before.leftInPocket, 75197);
  assert.equal(a.after.leftInPocket, 67997);
  assert.equal(a.topUp.reallyCosts, 7200);
  assertReconciles(a, 'Case 1');
});

test('Case 2 — mixed stack, already escaped', () => {
  const a = analyse({ salary: 128000, contributions: [SAC(20000), RAS(6400)] });   // £8,000 gross RAS
  assert.equal(a.state, 'escaped');
  assert.equal(a.toggle, 'off');
  assert.equal(a.before.ani, 100000);
  assert.equal(a.clearBy, 0);
  assert.equal(a.before.reliefMethod, 'mixed');
  assert.equal(a.before.relief.addedToPot, 1600);
  assert.ok(a.before.relief.toClaim > 0, 'claim exists on the RAS portion');
  assert.equal(a.before.relief.total,
    a.before.relief.payroll + a.before.relief.addedToPot + a.before.relief.toClaim);
  assert.equal(a.after, null);
  assertReconciles(a, 'Case 2');
});

test('Case 3 — Band D, no contributions', () => {
  const a = analyse({ salary: 190000 });
  assert.equal(a.state, 'D');
  assert.equal(a.subState, 'partial');
  assert.equal(a.escapeFigure, 90000);
  assert.equal(a.headroom, 60000);
  assert.equal(a.topUp.gross, 60000);
  assert.equal(a.after.ani, 130000);
  assert.equal(a.after.personalAllowance, 0);
  assert.equal(a.afterPersonalAllowanceRestored, false);
  assertReconciles(a, 'Case 3');
});

test('Case 5 — Band D, reduced headroom', () => {
  const a = analyse({ salary: 230000, contributions: [SAC(45000)] });
  assert.equal(a.before.ani, 185000);
  assert.equal(a.state, 'D');
  assert.equal(a.headroom, 15000);
  assert.equal(a.topUp.gross, 15000);
  assert.equal(a.after.ani, 170000);
  assert.equal(a.after.personalAllowance, 0);
  assertReconciles(a, 'Case 5');
});

test('Case 6 — Band D, zero headroom', () => {
  const a = analyse({ salary: 250000, contributions: [SAC(62000)] });
  assert.equal(a.before.ani, 188000);
  assert.equal(a.state, 'D');
  assert.equal(a.subState, 'zeroHeadroom');
  assert.equal(a.toggle, 'disabled');
  assert.equal(a.headroom, 0);
  assert.equal(a.topUp, null);
  assert.equal(a.after, null);
  assert.ok(a.warnings.includes('overAnnualAllowance'));
  assertReconciles(a, 'Case 6');
});

test('Case 7 — payroll only', () => {
  const a = analyse({ salary: 110000, contributions: [SAC(15000)] });
  assert.equal(a.before.ani, 95000);
  assert.equal(a.state, 'escaped');
  assert.equal(a.clearBy, 5000);
  assert.equal(a.before.reliefMethod, 'payroll');
  assert.equal(a.before.relief.toClaim, 0);
  // Corrected rule (26 Nov): sacrifice never reaches pay, so it comes off the pocket.
  assert.equal(a.before.incomeAfterTaxAndNI, 80657);
  assert.equal(a.before.leftInPocket, 65657);
  assertReconciles(a, 'Case 7');
});

test('Band D headroom subtracts employer contributions', () => {
  const a = analyse({ salary: 230000, contributions: [SAC(45000)], employer: { amount: 10000 } });
  assert.equal(a.headroom, 5000);
  const z = analyse({ salary: 230000, contributions: [SAC(45000)], employer: { amount: 10, unit: 'pct' } });
  assert.equal(z.headroom, 0);
  assert.equal(z.subState, 'zeroHeadroom');
});

test('Band C top-up is capped at headroom and labelled partial', () => {
  const a = analyse({ salary: 200000, contributions: [SAC(45000)] });
  assert.equal(a.state, 'C');
  assert.equal(a.escapeFigure, 55000);
  assert.equal(a.topUp.gross, 15000);
  assert.equal(a.subState, 'partial');
  assertReconciles(a, 'Band C capped');
});

test('Band C headline comes from the tax difference, not a reused 60%', () => {
  const a = analyse({ salary: 150000 });
  assert.equal(a.state, 'C');
  assert.equal(a.topUp.gross, 50000);
  // 24,860 above £125,140 at 45%; 25,140 in the taper at 60%.
  // The 45% and 60% rates include the 20% the provider adds to the pot.
  assert.equal(a.topUp.taxSaved + a.topUp.addedToPot, Math.round(24860 * 0.45 + 25140 * 0.6));
  assert.equal(a.topUp.reallyCosts, a.topUp.gross - Math.round(24860 * 0.45 + 25140 * 0.6));
  assert.ok(a.topUp.reliefRate < 0.6);
});

test('Gift Aid reduces ANI and extends the bands', () => {
  const a = analyse({ salary: 110000, giftAid: 8000 });
  assert.equal(a.before.giftAidGross, 10000);
  assert.equal(a.before.ani, 100000);
  assert.equal(a.state, 'escaped');
  assert.ok(a.before.relief.giftAidToClaim > 0);
  assert.equal(a.before.paid.giftAid, 8000);
  assertReconciles(a, 'Gift Aid');
});
