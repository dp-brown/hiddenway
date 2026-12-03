// Step 3 gates.
// 1. A single-method stack reproduces the legacy engine's tax position.
// 2. Relief is the tax difference of full positions, never a flat rate.
// 3. Layers telescope: no double-counting across a mixed stack.
const test = require('node:test');
const assert = require('node:assert/strict');
const legacy = require('./legacy/legacy-engine.js');
const E = require('../engine/engine.js');
const { RATES_2026_27_ENWNI: R } = require('../engine/rates.js');

const near = (a, b, msg) => assert.ok(Math.abs(a - b) <= 0.5, `${msg}: ${a} vs ${b}`);

function single(earningType, method, salary, gross, extra) {
  const c = method === 'relief_at_source'
    ? { method, amount: gross * (1 - R.reliefAtSourceRate) }       // entered net
    : { method, amount: gross };
  return { earningType, salary, contributions: gross ? [c] : [], ...extra };
}

const legacyMethod = { relief_at_source: 'ras', net_pay: 'net_pay', sacrifice: 'sacrifice' };

test('single-method stacks reproduce the legacy tax position', () => {
  let n = 0;
  for (const [et, methods] of [['paye', ['relief_at_source', 'net_pay', 'sacrifice']], ['self', ['relief_at_source']]])
  for (const method of methods)
  for (const salary of [30000, 60000, 100000, 110000, 125140, 128000, 150000, 190000, 250000])
  for (const g of [0, 1000, 10000, 18000, 28000, 45000, 60000])
  for (const dividends of [0, 3000, 20000]) for (const savings of [0, 800, 5000]) for (const rental of [0, 12000]) {
    if (g > salary) continue;   // legacy caps relief at relevant earnings; outside the overlap by design
    const L = legacy({ earningType: et, contribMethod: legacyMethod[method] })
      .runEngine({ salary, empContrib: g, employerPct: 0, dividends, savings, rental });
    const N = E.normalise(single(et, method, salary, g, { dividends, savings, rental }), R);
    const { position: P, relief } = E.computeStack(N, R);
    const tag = JSON.stringify({ et, method, salary, g, dividends, savings, rental });
    assert.equal(Math.round(P.ani), L.ani, 'ani ' + tag);
    assert.equal(Math.round(P.pa), L.pa, 'pa ' + tag);
    assert.equal(Math.round(P.nonSavingsTax), L.itax, 'itax ' + tag);
    assert.equal(Math.round(P.savingsTax), L.st, 'st ' + tag);
    assert.equal(Math.round(P.dividendTax), L.dt, 'dt ' + tag);
    assert.equal(Math.round(P.ni), L.ni, 'ni ' + tag);
    near(P.total, L.totalTax, 'total ' + tag);
    if (!dividends && !savings) {
      // Legacy relief only matches where it had no savings or dividends to mis-rate.
      near(relief.pensionTotal, L.relief, 'relief ' + tag);
      near(relief.rasClaim, L.saRelief, 'saRelief ' + tag);
      near(relief.sacrificeNI, L.niSaved, 'niSaved ' + tag);
    }
    n++;
  }
  assert.ok(n > 1500, `ran ${n}`);
});

test('relief equals the full-position tax difference, savings and dividends included', () => {
  const N = E.normalise({ salary: 118000, dividends: 20000, savings: 5000,
    contributions: [{ method: 'relief_at_source', amount: 8000 }] }, R);
  const { position, baseline, relief } = E.computeStack(N, R);
  near(relief.rasClaim, baseline.total - position.total, 'claim');
});

test('mixed stack: layers telescope to one position, no double count', () => {
  const N = E.normalise({ salary: 160000, dividends: 4000, savings: 2000, giftAid: 1600, contributions: [
    { method: 'relief_at_source', amount: 4000 },
    { method: 'sacrifice', amount: 10, unit: 'pct' },
    { method: 'net_pay', amount: 5000 },
    { method: 'relief_at_source', amount: 2400 },
  ] }, R);
  assert.equal(N.layers.sacrifice, 16000);
  near(N.layers.ras, 8000, 'ras gross');
  near(N.layers.giftAid, 2000, 'gift aid gross');
  const { position, baseline, relief } = E.computeStack(N, R);
  near(relief.payroll + relief.rasClaim + relief.giftAidClaim, baseline.total - position.total, 'telescopes');
  near(position.ani, 166000 - 16000 - 5000 - 8000 - 2000, 'ani');

});

test('summing per-contribution reliefs double-counts the taper restoration; the stack does not', () => {
  // £120,000 salary. £20,000 sacrifice alone restores the whole allowance; so does £16,000 gross RAS
  // alone, nearly. Summed separately, both claim the restoration. In one stack it happens once.
  const contribs = [{ method: 'sacrifice', amount: 20000 }, { method: 'relief_at_source', amount: 12800 }];
  const alone = m => { const s = E.computeStack(E.normalise({ salary: 120000, contributions: [m] }, R), R).relief;
    return s.payroll + s.rasClaim; };
  const summed = alone(contribs[0]) + alone(contribs[1]);
  const { relief, baseline, position } = E.computeStack(E.normalise({ salary: 120000, contributions: contribs }, R), R);
  const stacked = relief.payroll + relief.rasClaim;
  near(stacked, baseline.total - position.total, 'stack is one position');
  assert.ok(summed - stacked > 3000, `summed ${summed} should exceed stacked ${stacked}`);
});

test('input units', () => {
  const N = E.normalise({ salary: 80000, employer: { amount: 5, unit: 'pct' }, giftAid: 800,
    contributions: [{ method: 'net_pay', amount: 6, unit: 'pct' }, { method: 'relief_at_source', amount: 800 }] }, R);
  assert.equal(N.layers.netPay, 4800);
  assert.equal(N.employer, 4000);
  assert.equal(N.layers.ras, 1000);
  assert.equal(N.layers.giftAid, 1000);
  assert.throws(() => E.normalise({ salary: 80000, contributions: [{ method: 'relief_at_source', amount: 5, unit: 'pct' }] }, R));
  assert.throws(() => E.normalise({ earningType: 'self', salary: 80000, contributions: [{ method: 'sacrifice', amount: 5000 }] }, R));
  assert.throws(() => E.normalise({ salary: 20000, contributions: [{ method: 'sacrifice', amount: 25000 }] }, R));
});

test('employer contributions never reduce ANI or create relief', () => {
  const a = E.computeStack(E.normalise({ salary: 120000 }, R), R);
  const b = E.computeStack(E.normalise({ salary: 120000, employer: { amount: 20000 } }, R), R);
  assert.equal(a.position.ani, b.position.ani);
  assert.equal(b.relief.taxAndNISaved, 0);
});

test('A percentage above 100 is rejected as a likely pound amount', () => {
  const { analyse } = require('../engine/analyse.js');
  assert.throws(() => analyse({ salary: 120000, contributions: [{ method: 'sacrifice', amount: 5000, unit: 'pct' }] }), /above 100/);
  assert.throws(() => analyse({ salary: 120000, contributions: [{ method: 'net_pay', amount: 101, unit: 'pct' }] }), /above 100/);
  assert.throws(() => analyse({ salary: 120000, employer: { amount: 5000, unit: 'pct' } }), /above 100/);
  assert.doesNotThrow(() => analyse({ salary: 120000, contributions: [{ method: 'sacrifice', amount: 100, unit: 'pct' }] }));
});
