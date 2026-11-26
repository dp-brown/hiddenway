// Step 2 gate: the parameterised legacy engine must match the verbatim copy
// on every output field, across a grid of inputs.
const test = require('node:test');
const assert = require('node:assert/strict');
const legacy = require('./legacy/legacy-engine.js');
const core = require('../engine/legacy-core.js');
const { RATES_2026_27_ENWNI: R } = require('../engine/rates.js');

const salaries = [0, 12000, 30000, 50270, 60000, 99000, 100000, 110000, 125140, 128000, 150000, 190000, 250000];
const contribs = [0, 1000, 8000, 10000, 18000, 28000, 45000, 60000, 75000];
const divs = [0, 400, 3000, 20000];
const savs = [0, 800, 5000];
const rents = [0, 12000];
const empPcts = [0, 5];
const modes = [
  { earningType: 'paye', method: 'ras' },
  { earningType: 'paye', method: 'net_pay' },
  { earningType: 'paye', method: 'sacrifice' },
  { earningType: 'self', method: null },
];

test('parameterised legacy engine matches verbatim legacy on every field', () => {
  let n = 0;
  for (const m of modes) {
    const L = legacy({ earningType: m.earningType, contribMethod: m.method });
    for (const salary of salaries) for (const empContrib of contribs) for (const dividends of divs)
    for (const savings of savs) for (const rental of rents) for (const employerPct of empPcts) {
      const input = { salary, empContrib, employerPct, dividends, savings, rental };
      assert.deepEqual(core.runEngine(input, m, R), L.runEngine(input), JSON.stringify({ m, input }));
      n++;
    }
    assert.equal(
      core.projectPot({ salary: 80000, empContrib: 9000, employerPct: 5, existing: 40000, years: 20 }),
      L.projectPot({ salary: 80000, empContrib: 9000, employerPct: 5, existing: 40000, years: 20 }));
  }
  assert.ok(n > 20000);
});

test('rates table matches the legacy TAX constants', () => {
  const T = legacy({}).TAX;
  assert.equal(R.personalAllowance, T.pa);
  assert.equal(R.basicRateLimit, T.basicLimit);
  assert.equal(R.additionalRateThreshold, T.higherLimit);
  assert.equal(R.dividendAllowance, T.divAllowance);
  assert.equal(R.dividends.basic, T.divBasic);
  assert.equal(R.dividends.higher, T.divHigher);
  assert.equal(R.annualAllowance, T.annualAllowance);
});

test('engine refuses a table with rental at its own rates until implemented', () => {
  const future = { ...R, property: { taxedWith: 'own', rates: { basic: 0.22, higher: 0.42, additional: 0.47 } } };
  assert.throws(() => core.runEngine({ salary: 50000, empContrib: 0 }, { earningType: 'paye', method: 'ras' }, future));
});
