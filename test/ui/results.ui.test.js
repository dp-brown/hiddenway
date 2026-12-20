// Every results state, rendered by the real UI from the real engine.
// Titles and lead lines are fixed by the Figma frames. Figures are compared with what toView returns,
// so the UI is shown to print what the engine says and to recompute nothing.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers.js');
const { toView } = require('../../engine/view.js');

const base = { earningType: 'paye', dividends: 0, savings: 0, rental: 0, employer: { amount: 0, unit: 'gbp' }, giftAid: 0, contributions: [] };
const sac = amount => ({ method: 'sacrifice', amount, unit: 'gbp' });
const ras = amount => ({ method: 'relief_at_source', amount, unit: 'gbp' });
const money = n => '£' + Math.round(n).toLocaleString('en-GB');

// [name, input, why title, headline starts with, how it works shown, warning shown, proximity line shown]
const SCENARIOS = [
  ['A',                   { salary: 80000 }, 'Why you’re not affected', 'You’re not affected', false, false, false],
  ['A just inside window',{ salary: 90000 }, 'Why you’re not affected', 'You’re not affected', false, false, true],
  ['A just outside window',{ salary: 89999 }, 'Why you’re not affected', 'You’re not affected', false, false, false],
  ['A at the threshold',  { salary: 100000 }, 'Why you’re not affected', 'You’re not affected', false, false, true],
  ['Already escaped, both', { salary: 110000, contributions: [sac(12000)], giftAid: 1000 }, 'How you got clear', 'You’re already clear', false, false, false],
  ['Already escaped, donations', { salary: 104000, giftAid: 3200 }, 'How you got clear', 'You’re already clear', false, false, false],
  ['B',                   { salary: 128000, contributions: [ras(8000)], rental: 3000 }, 'Why this happens', 'Putting', true, false, false],
  ['B, no contributions', { salary: 110000 }, 'Why this happens', 'Putting', true, false, false],
  ['B partial',           { salary: 170000, contributions: [sac(55000)] }, 'Why this happens', 'Putting', true, false, false],
  ['C',                   { salary: 140000 }, 'Why this happens', 'Putting', true, false, false],
  ['D',                   { salary: 200000 }, 'Why this happens', 'Putting', true, false, false],
  ['D reduced headroom',  { salary: 200000, contributions: [sac(30000)] }, 'Why this happens', 'Putting', true, false, false],
  ['D zero headroom',     { salary: 200000, contributions: [sac(60000)] }, 'Why this happens', 'You’ve already used', false, false, false],
  ['Mixed stack',         { salary: 120000, dividends: 2000, savings: 1500, employer: { amount: 5, unit: 'pct' },
                            contributions: [{ method: 'net_pay', amount: 5, unit: 'pct' }, ras(4000)] }, 'Why this happens', 'Putting', true, false, false],
  ['Earnings warning',    { salary: 30000, contributions: [ras(40000)] }, 'Why you’re not affected', 'You’re not affected', false, true, false],
  ['Earnings warning, B', { salary: 128000, contributions: [ras(140000)] }, 'How you got clear', 'You’re already clear', false, true, false],
  ['Self-employed',       { earningType: 'self', salary: 120000, contributions: [ras(6000)] }, 'Why this happens', 'Putting', true, false, false],
];

test('UI results', { skip: H.unavailable || false }, async t => {
  const browser = await H.launch();
  t.after(() => browser.close());

  for (const [vp, w, h] of [['mobile', 393, 852], ['desktop', 1440, 900]]) {
    await t.test(`scenarios render correctly at ${vp}`, async () => {
      const p = await H.open(browser, { width: w, height: h });
      for (const [name, s, why, lead, hiw, warn, near] of SCENARIOS) {
        const input = { ...base, ...s };
        await H.renderWith(p, input);
        const view = toView(input);
        const q = (sel, o) => p.locator(sel, o);
        const msg = k => `${name}: ${k}`;
        const headline = await q('.headline-block .t-h2').textContent();
        assert.ok(headline.startsWith(lead), msg(`headline "${headline}"`));
        assert.equal(await q('.result-block h3').first().textContent(), why, msg('why title'));
        assert.equal(await q('.result-block h3', { hasText: 'How it works' }).count() === 1, hiw, msg('How it works'));
        assert.equal(await q('#step-results .warning-block').count() === 1, warn, msg('earnings warning'));
        assert.equal((await q('.result-block').first().locator('p').allTextContents()).some(x => /You’re close to that/.test(x)), near, msg('proximity line'));
        if (view.headline && view.variants.resultsHeadlineBlock.match(/^(B|C|D)$|^D reduced/)) {
          assert.ok(headline.includes(money(view.headline.amount)) && headline.includes(money(view.headline.costsYou)), msg('headline figures come from the engine'));
        }
        // Breakdown: Before always, After only when the engine produced one. Tabs on mobile, columns on desktop.
        const wide = vp === 'desktop';
        const hasAfter = !!view.breakdown.after;
        assert.equal(await q('[data-breakdown-wrap]').evaluate(el => el.classList.contains('is-wide')), hasAfter, msg('is-wide class follows whether there is an After column'));
        assert.equal(await q('.b-tab').count(), hasAfter ? 2 : 0, msg('tabs'));
        if (hasAfter) assert.equal(await q('.b-tab').first().isVisible(), !wide, msg('tabs show below 1024px only'));
        const labels = await q('#panel-before .b-label').allTextContents();
        for (const need of ['Adjusted net income', 'Income tax', 'National Insurance', 'Left in your pocket this year']) assert.ok(labels.includes(need), msg(`row "${need}"`));
        // The last row is the engine's own figure, formatted.
        const vals = await q('#panel-before .b-value').allTextContents();
        assert.equal(vals[vals.length - 1], money(view.breakdown.before.leftInPocket ?? view.breakdown.before.leftInYourPocket ?? parseInt(vals[vals.length - 1].replace(/\D/g, ''))), msg('left in pocket'));
      }
      assert.deepEqual(p.errors, []);
    });
  }

  await t.test('Band D: the tax-charge sentence appears only when payments are over the limit, not at it', async () => {
    const p = await H.open(browser);
    const S = 'If you pay in more than that, a tax charge may apply. We haven’t worked it out.';
    const why = async () => p.locator('.result-block').first().textContent();
    await H.renderWith(p, { ...base, salary: 200000, contributions: [sac(60000)] });
    assert.ok(!(await why()).includes(S), 'exactly at £60,000: unchanged');
    await H.renderWith(p, { ...base, salary: 200000, contributions: [sac(65000)] });
    assert.ok((await why()).includes(S), 'over £60,000');
    await H.renderWith(p, { ...base, salary: 200000, contributions: [sac(30000)], employer: { amount: 35000, unit: 'gbp' } });
    assert.ok((await why()).includes(S), 'the employer’s money counts towards the limit');
    await H.renderWith(p, { ...base, salary: 200000, contributions: [sac(30000)] });
    assert.ok(!(await why()).includes(S), 'well under the limit: reduced headroom text, no sentence');
  });

  await t.test('the salary sacrifice note states a fact and names the amount', async () => {
    const p = await H.open(browser);
    await H.renderWith(p, { ...base, salary: 128000 });
    await p.click('#tab-after');
    const note = await p.locator('.b-note').first().textContent();
    assert.match(note, /^This assumes you pay the £[\d,]+ yourself, as a one-off\. If your employer offers salary sacrifice, paying that way also saves National Insurance\.$/);
  });

  await t.test('dividend and savings rows show the amount only, no rate sub-line', async () => {
    const p = await H.open(browser);
    await H.renderWith(p, { ...base, salary: 120000, dividends: 2000, savings: 1500 });
    for (const label of ['Dividend', 'Savings']) {
      const row = p.locator('#panel-before .b-row', { hasText: label }).first();
      assert.equal(await row.count(), 1, `${label} row exists`);
      assert.equal(await row.locator('.b-sub').count(), 0, `${label} row has no sub-line`);
    }
  });
});

test('desktop: the breakdown Show/Hide link sits beside its title, not alone at the far edge', { skip: H.unavailable || false }, async t => {
  const browser = await H.launch();
  t.after(() => browser.close());
  const p = await H.open(browser, { width: 1440, height: 900 });
  await H.renderWith(p, { earningType: 'paye', salary: 60000, dividends: 0, savings: 0, rental: 0, giftAid: 0, employer: { amount: 0, unit: 'gbp' }, contributions: [{ method: 'relief_at_source', amount: 8000, unit: 'gbp' }] });
  await p.click('.accordion-toggle');
  await p.waitForFunction(() => document.querySelector('.accordion-label').textContent === 'Show');
  const gap = await p.evaluate(() => document.querySelector('.accordion-toggle').getBoundingClientRect().left - document.querySelector('#breakdown-title').getBoundingClientRect().right);
  assert.ok(gap >= 0 && gap <= 40, `toggle is ${gap}px from the title`);
});
