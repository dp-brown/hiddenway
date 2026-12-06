// The two advisory signals the results screen reads: Band A proximity and the relevant-earnings warning.
const test = require('node:test');
const assert = require('node:assert/strict');
const { analyse } = require('../engine/analyse.js');
const { toView } = require('../engine/view.js');

const base = { earningType: 'paye', dividends: 0, savings: 0, rental: 0, employer: { amount: 0, unit: 'gbp' }, giftAid: 0, contributions: [] };
const ras = amount => ({ method: 'relief_at_source', amount, unit: 'gbp' });
const sac = amount => ({ method: 'sacrifice', amount, unit: 'gbp' });
const warns = input => analyse({ ...base, ...input }).warnings;

test('proximity: only in Band A, only within £10,000 of £100,000 gross income', () => {
  assert.equal(analyse({ ...base, salary: 89999 }).proximity, null);
  assert.deepEqual(analyse({ ...base, salary: 90000 }).proximity, { distance: 10000 });
  assert.deepEqual(analyse({ ...base, salary: 95000 }).proximity, { distance: 5000 });
  assert.deepEqual(analyse({ ...base, salary: 100000 }).proximity, { distance: 0 });
  assert.equal(analyse({ ...base, salary: 100001 }).proximity, null, 'over the threshold is not Band A');
  assert.equal(analyse({ ...base, salary: 128000 }).proximity, null);
});

test('proximity reaches the view and does not change the Band A variant', () => {
  const near = toView({ ...base, salary: 95000 });
  const far = toView({ ...base, salary: 60000 });
  assert.equal(near.variants.whyBody, 'A');
  assert.equal(far.variants.whyBody, 'A');
  assert.deepEqual(near.why.proximity, { distance: 5000 });
  assert.equal(far.why.proximity, null);
});

test('earnings warning: fires when personal payments are more than earnings', () => {
  assert.ok(warns({ salary: 30000, contributions: [ras(40000)] }).includes('contributionsExceedRelevantEarnings'));
  assert.ok(warns({ salary: 128000, contributions: [ras(140000)] }).includes('contributionsExceedRelevantEarnings'));
});

test('earnings warning: quiet for ordinary contributions and for employer payments', () => {
  assert.ok(!warns({ salary: 30000, contributions: [ras(4000)] }).includes('contributionsExceedRelevantEarnings'));
  assert.ok(!warns({ salary: 30000, employer: { amount: 50000, unit: 'gbp' } }).includes('contributionsExceedRelevantEarnings'), 'employer money is not the person’s own');
});

test('earnings warning: £3,600 floor means a low earner can still pay in a small amount', () => {
  assert.ok(!warns({ salary: 1000, contributions: [ras(2000)] }).includes('contributionsExceedRelevantEarnings'));
  assert.ok(warns({ salary: 1000, contributions: [ras(5000)] }).includes('contributionsExceedRelevantEarnings'));
});

test('earnings warning: salary sacrifice does not count towards it', () => {
  assert.ok(!warns({ salary: 50000, contributions: [sac(20000)] }).includes('contributionsExceedRelevantEarnings'));
});

test('the engine does not cap relief at relevant earnings (the warning copy depends on this)', () => {
  const a = analyse({ ...base, salary: 30000, contributions: [ras(40000)] });
  const small = analyse({ ...base, salary: 30000, contributions: [ras(4000)] });
  // Relief added to the pot is 25% of the net payment, whatever the earnings.
  assert.equal(Math.round(a.before.relief.addedToPot), 10000);
  assert.equal(Math.round(small.before.relief.addedToPot), 1000);
});

test('over the annual allowance: only strictly above £60,000, and employer money counts', () => {
  const over = input => analyse({ ...base, ...input }).warnings.includes('overAnnualAllowance');
  assert.ok(!over({ salary: 200000, contributions: [sac(60000)] }), 'exactly at the limit');
  assert.ok(over({ salary: 200000, contributions: [sac(60001)] }));
  assert.ok(over({ salary: 200000, contributions: [sac(30000)], employer: { amount: 30001, unit: 'gbp' } }));
  assert.ok(!over({ salary: 200000, contributions: [sac(30000)], employer: { amount: 30000, unit: 'gbp' } }));
});
