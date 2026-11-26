// Figures from an independent calculation made from the spec alone, without sight
// of the engine (26 November 2026, indep-check/calc.py). Whole pounds.
const test = require('node:test');
const assert = require('node:assert/strict');
const { analyse, reconcile } = require('../engine/analyse.js');

const S = g => ({ method: 'sacrifice', amount: g });
const N = n => ({ method: 'relief_at_source', amount: n });

// [label, input, state, headroom, before row, after row | null, top-up | null]
// row: [ani, pa, incomeTax, ni, incomeAfterTaxAndNI, leftInPocket]
// before relief: [payroll, addedToPot, toClaim, giftAidToClaim]
// top-up: [gross, net, taxSaved, addedToPot]
const CASES = [
  ['Case 1', { salary: 128000, contributions: [N(8000)] }, 'B', 50000,
    [118000, 3570, 40232, 4571, 83197, 75197], [0, 2000, 3571, 0], [100000, 12570, 33032, 4571, 90397, 67997], [18000, 14400, 7200, 3600]],
  ['Case 2', { salary: 128000, contributions: [S(20000), N(6400)] }, 'escaped', 32000,
    [100000, 12570, 29032, 4171, 94797, 68397], [11971, 1600, 3200, 0], null, null],
  ['Case 3', { salary: 190000 }, 'D', 60000,
    [190000, 0, 71703, 5811, 112486, 112486], [0, 0, 0, 0], [130000, 0, 56703, 5811, 127486, 79486], [60000, 48000, 15000, 12000]],
  ['Case 5 sacrifice', { salary: 230000, contributions: [S(45000)] }, 'D', 15000,
    [185000, 0, 69453, 5711, 154836, 109836], [21150, 0, 0, 0], [170000, 0, 65703, 5711, 158586, 101586], [15000, 12000, 3750, 3000]],
  ['Case 5 RAS', { salary: 230000, contributions: [N(36000)] }, 'D', 15000,
    [185000, 0, 78453, 6611, 144936, 108936], [0, 9000, 11250, 0], [170000, 0, 74703, 6611, 148686, 100686], [15000, 12000, 3750, 3000]],
  ['Case 6 sacrifice', { salary: 250000, contributions: [S(62000)] }, 'D', 0,
    [188000, 0, 70803, 5771, 173426, 111426], [29140, 0, 0, 0], null, null],
  ['Case 6 RAS', { salary: 250000, contributions: [N(49600)] }, 'D', 0,
    [188000, 0, 83203, 7011, 159786, 110186], [0, 12400, 15500, 0], null, null],
  ['Case 7', { salary: 110000, contributions: [S(15000)] }, 'escaped', 45000,
    [95000, 12570, 25432, 3911, 80657, 65657], [8300, 0, 0, 0], null, null],
  ['X1 Band C', { salary: 150000 }, 'C', 60000,
    [150000, 0, 53703, 5011, 91286, 91286], [0, 0, 0, 0], [100000, 12570, 37432, 5011, 107557, 67557], [50000, 40000, 16271, 10000]],
  ['X2 Band C capped', { salary: 200000, contributions: [S(45000)] }, 'C', 15000,
    [155000, 0, 55953, 5111, 138936, 93936], [21150, 0, 0, 0], [140000, 0, 52203, 5111, 142686, 85686], [15000, 12000, 3750, 3000]],
  ['X3 employer', { salary: 230000, contributions: [S(45000)], employer: { amount: 10000 } }, 'D', 5000,
    [185000, 0, 69453, 5711, 154836, 109836], [21150, 0, 0, 0], [180000, 0, 68203, 5711, 156086, 107086], [5000, 4000, 1250, 1000]],
  ['X4 Gift Aid', { salary: 110000, giftAid: 8000 }, 'escaped', 60000,
    [100000, 12570, 29432, 4211, 76357, 68357], [0, 0, 0, 4000], null, null],
];

const row = c => [c.ani, c.personalAllowance, c.incomeTax, c.ni, c.incomeAfterTaxAndNI, c.leftInPocket];

for (const [label, input, state, headroom, before, relief, after, topUp] of CASES) {
  test(`independent: ${label}`, () => {
    const a = analyse(input);
    assert.equal(a.state, state);
    assert.equal(a.headroom, headroom);
    assert.deepEqual(row(a.before), before);
    const r = a.before.relief;
    assert.deepEqual([r.payroll, r.addedToPot, r.toClaim, r.giftAidToClaim], relief);
    assert.deepEqual(a.after && row(a.after), after);
    assert.deepEqual(a.topUp && [a.topUp.gross, a.topUp.net, a.topUp.taxSaved, a.topUp.addedToPot], topUp);
    for (const col of [a.before, a.after].filter(Boolean))
      for (const [k, ok] of Object.entries(reconcile(col))) assert.ok(ok, `${label}: ${k}`);
  });
}
