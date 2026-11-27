// The result object against the Figma results frames (section "4 Results states").
// Figures below are copied from the frames as rendered on 26 November 2026.
const test = require('node:test');
const assert = require('node:assert/strict');
const { toView } = require('../engine/view.js');

test('Band B frame (465:6985, 681:4161): every figure', () => {
  const v = toView({ salary: 128000, contributions: [{ method: 'relief_at_source', amount: 8000 }] });
  assert.deepEqual(v.variants, { resultsHeadlineBlock: 'B', whyBody: 'B' });
  assert.deepEqual(v.headline, { amount: 18000, costsYou: 7200 });
  assert.deepEqual(v.howItWorks, { youPayInExtra: 14400, providerAdds: 3600, youClaim: 7200 });
  assert.equal(v.why.penceInThePound, 60);
  const b = v.breakdown.before;
  assert.deepEqual([b.adjustedNetIncome, b.personalAllowance, b.personalAllowanceLost, b.incomeTax, b.nationalInsurance,
    b.incomeAfterTaxAndNI, b.incomeAfterTaxAndNIMonthly, b.intoYourPension, b.youPayIn, b.providerAdds,
    b.taxRelief, b.reliefGoesIntoPension, b.reliefToClaim, b.claimCallout, b.leftInYourPocket],
  [118000, 3570, 9000, 40232, 4571, 83197, 6933, 10000, 8000, 2000, 5571, 2000, 3571, 3571, 75197]);
  const f = v.breakdown.after;
  assert.deepEqual([f.adjustedNetIncome, f.personalAllowance, f.incomeTax, f.nationalInsurance, f.incomeAfterTaxAndNI,
    f.incomeAfterTaxAndNIMonthly, f.intoYourPension, f.youPayIn, f.providerAdds, f.taxRelief, f.claimCallout, f.leftInYourPocket],
  [100000, 12570, 33032, 4571, 90397, 7533, 28000, 22400, 5600, 16371, 10771, 67997]);
});

test('Band D standard frame (673:2361)', () => {
  const v = toView({ salary: 190000 });
  assert.deepEqual(v.variants, { resultsHeadlineBlock: 'D', whyBody: 'D' });
  assert.deepEqual(v.headline, { amount: 60000, costsYou: 33000 });
  assert.equal(v.why.escapeFigure, 90000);
  assert.deepEqual(v.howItWorks, { youPayInExtra: 48000, providerAdds: 12000, youClaim: 15000 });
  assert.equal(v.limitLine, true);
});

test('Band D reduced headroom frame (673:2422): £45,000 existing including employer', () => {
  const v = toView({ salary: 230000, contributions: [{ method: 'sacrifice', amount: 35000 }], employer: { amount: 10000 } });
  assert.deepEqual(v.variants, { resultsHeadlineBlock: 'D reduced headroom', whyBody: 'D reduced headroom' });
  assert.deepEqual(v.headline, { amount: 15000, costsYou: 8250 });
  assert.equal(v.why.existingContributions, 45000);
  assert.equal(v.why.allowanceLeft, 15000);
  assert.equal(v.why.penceInThePound, 45);
  assert.deepEqual(v.howItWorks, { youPayInExtra: 12000, providerAdds: 3000, youClaim: 3750 });
});

test('Band D zero headroom frame (673:2483): no top-up, How it works hidden', () => {
  const v = toView({ salary: 250000, contributions: [{ method: 'sacrifice', amount: 52000 }], employer: { amount: 10000 } });
  assert.deepEqual(v.variants, { resultsHeadlineBlock: 'D zero headroom', whyBody: 'D zero headroom' });
  assert.equal(v.why.existingContributions, 62000);
  assert.equal(v.headline, null);
  assert.equal(v.howItWorks, null);
  assert.equal(v.breakdown.after, null);
  assert.equal(v.toggle, 'disabled');
});

test('Already escaped: driver variant follows what was entered', () => {
  const sac = { method: 'sacrifice', amount: 15000 };
  assert.equal(toView({ salary: 110000, contributions: [sac] }).variants.whyBody, 'Already-escaped pension only');
  assert.equal(toView({ salary: 110000, giftAid: 8000 }).variants.whyBody, 'Already-escaped donations only');
  assert.equal(toView({ salary: 112000, giftAid: 1600, contributions: [sac] }).variants.whyBody, 'Already-escaped (both)');
  assert.equal(toView({ salary: 110000, giftAid: 8000 }).variants.resultsHeadlineBlock, 'Already-escaped');
});

test('Claim callout only when relief-at-source money exists', () => {
  const v = toView({ salary: 110000, contributions: [{ method: 'sacrifice', amount: 15000 }] });
  assert.equal(v.breakdown.before.claimCallout, null);
  assert.equal(v.breakdown.before.reliefMethod, 'payroll');
});

test('Gift Aid relief is inside the claim figure, and the rows still add up', () => {
  const g = toView({ salary: 110000, giftAid: 8000 }).breakdown.before;
  assert.equal(g.reliefToClaim, 4000);
  assert.equal(g.claimCallout, 4000);
  assert.equal(g.reliefGoesIntoPension, null);
  assert.equal(g.taxRelief, 4000);
  const m = toView({ salary: 140000, giftAid: 4000, contributions: [{ method: 'relief_at_source', amount: 8000 }] });
  const b = m.breakdown.before;
  assert.equal(b.taxRelief, b.providerAdds + b.reliefToClaim);
  assert.equal(b.reliefToClaim,
    require('../engine/analyse.js').analyse({ salary: 140000, giftAid: 4000,
      contributions: [{ method: 'relief_at_source', amount: 8000 }] }).before.relief.toClaim +
    require('../engine/analyse.js').analyse({ salary: 140000, giftAid: 4000,
      contributions: [{ method: 'relief_at_source', amount: 8000 }] }).before.relief.giftAidToClaim);
});

test('Partial B: £170,000 salary, £55,000 sacrifice', () => {
  const v = toView({ salary: 170000, contributions: [{ method: 'sacrifice', amount: 55000 }] });
  assert.deepEqual(v.variants, { resultsHeadlineBlock: 'B partial', whyBody: 'B partial' });
  assert.equal(v.limitLine, true);
  assert.deepEqual(v.headline, { amount: 5000, costsYou: 2000 });
  assert.equal(v.why.existingContributions, 55000);
  assert.equal(v.why.allowanceLeft, 5000);
  assert.equal(v.why.penceInThePound, 60);
  assert.equal(v.why.allowanceBack, 2500);
  assert.equal(v.why.escapeLeft, 10000);
  assert.equal(v.why.rateIsMixed, false);
});

test('Partial C, some allowance back: £180,000 salary, £50,000 sacrifice', () => {
  const v = toView({ salary: 180000, contributions: [{ method: 'sacrifice', amount: 50000 }] });
  assert.deepEqual(v.variants, { resultsHeadlineBlock: 'C partial', whyBody: 'C partial' });
  assert.deepEqual(v.headline, { amount: 10000, costsYou: 4729 });
  assert.equal(v.why.allowanceComesBack, true);
  assert.equal(v.why.allowanceBack, 2570);
  assert.equal(v.why.penceInThePound, 53);
  assert.equal(v.why.rateIsMixed, true);
  assert.equal(v.why.escapeLeft, 20000);
});

test('Partial C, none back: £200,000 salary, £45,000 sacrifice', () => {
  const v = toView({ salary: 200000, contributions: [{ method: 'sacrifice', amount: 45000 }] });
  assert.deepEqual(v.variants, { resultsHeadlineBlock: 'C partial', whyBody: 'C partial none back' });
  assert.equal(v.limitLine, true);
  assert.deepEqual(v.headline, { amount: 15000, costsYou: 8250 });
  assert.equal(v.why.allowanceComesBack, false);
  assert.equal(v.why.allowanceBack, 0);
  assert.equal(v.why.penceInThePound, 45);
  assert.equal(v.why.rateIsMixed, false);
  assert.equal(v.why.escapeLeft, 40000);
});

test('Zero headroom in Band B uses the zero-headroom wording', () => {
  const v = toView({ salary: 175000, contributions: [{ method: 'sacrifice', amount: 60000 }] });
  assert.equal(v.state, 'B');
  assert.deepEqual(v.variants, { resultsHeadlineBlock: 'D zero headroom', whyBody: 'D zero headroom' });
});

test('Full B and C are unchanged', () => {
  assert.equal(toView({ salary: 118000 }).variants.whyBody, 'B');
  assert.equal(toView({ salary: 118000 }).limitLine, false);
  assert.equal(toView({ salary: 150000 }).variants.whyBody, 'C');
});

test('Band A', () => {
  const v = toView({ salary: 92000 });
  assert.deepEqual(v.variants, { resultsHeadlineBlock: 'A', whyBody: 'A' });
  assert.deepEqual(v.why.proximity, { distance: 8000 });
  assert.equal(v.toggle, 'off');
});

test('Band D cost is the tax difference: partly in the taper it is below the flat 55%', () => {
  const v = toView({ salary: 165000 });
  assert.equal(v.variants.resultsHeadlineBlock, 'D');
  assert.equal(v.headline.costsYou, 29979);
  assert.ok(v.headline.costsYou < 60000 * 0.55);
  assert.equal(v.why.penceInThePound, 50);
});
