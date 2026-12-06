// The five-step form: validation, the "errors only after a tap" rule, the pension step's branches, results hand-off.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers.js');

test('UI flow', { skip: H.unavailable || false }, async t => {
  const browser = await H.launch();
  t.after(() => browser.close());
  const fresh = async opts => H.open(browser, opts);

  await t.test('opens on the intro, with only the first step available', async () => {
    const p = await fresh();
    assert.ok(await H.vis(p, '#intro-title'));
    assert.ok(!await H.vis(p, '#step-income'));
    assert.ok(!await H.vis(p, '#step-results'));
    assert.deepEqual(p.errors, []);
  });

  await t.test('earning type: Next with nothing chosen shows the error, choosing clears it', async () => {
    const p = await fresh();
    await p.click('[data-action="start"]');
    await H.next(p, 'earn');
    assert.ok(await H.vis(p, '#earningType-error'));
    assert.ok(!await H.vis(p, '#step-income'));
    await p.click('[data-value="paye"]');
    assert.ok(!await H.vis(p, '#earningType-error'));
    await H.next(p, 'earn');
    await H.show(p, '#salary');
  });

  await t.test('salary: empty and non-numeric are errors, a valid figure moves on', async () => {
    const p = await fresh();
    await p.click('[data-action="start"]'); await p.click('[data-value="paye"]'); await H.next(p, 'earn');
    await H.show(p, '#salary');
    await H.next(p, 'income');
    assert.ok(await H.vis(p, '#salary-error'), 'empty salary');
    await p.fill('#salary', 'abc'); await H.next(p, 'income');
    assert.ok(await H.vis(p, '#salary-error'), 'letters');
    await p.fill('#salary', '60,000');
    assert.ok(!await H.vis(p, '#salary-error'), 'error clears when valid');
    await H.next(p, 'income');
    await H.show(p, '#step-other');
  });

  await t.test('other income: optional fields accept blank and reject letters after a tap', async () => {
    const p = await fresh();
    await p.click('[data-action="start"]'); await p.click('[data-value="paye"]'); await H.next(p, 'earn');
    await H.show(p, '#salary'); await p.fill('#salary', '60000'); await H.next(p, 'income');
    await H.show(p, '#step-other');
    await p.fill('#dividends', 'abc'); await H.next(p, 'other');
    assert.ok(await H.vis(p, '#dividends-error'));
    assert.ok(!await H.vis(p, '#step-pension'));
    await p.fill('#dividends', '');
    await H.next(p, 'other');
    await H.show(p, '#step-pension');
  });

  await t.test('pension: Next with nothing chosen errors; choosing "none" moves on', async () => {
    const p = await fresh();
    await H.toPension(p);
    await H.next(p, 'pension');
    assert.ok(await H.vis(p, '#pensionChoice-error'));
    await p.click('[data-row=none]');
    await H.next(p, 'pension');
    await H.show(p, '#step-charity');
  });

  await t.test('pension: employed people see three method cards and an add action', async () => {
    const p = await fresh();
    await H.toPension(p, { type: 'paye' });
    await p.click('[data-row=mine]');
    await H.show(p, '.contribution-card');
    assert.equal(await p.locator('.contribution-card [data-card-method] [role=radio]').count(), 3);
    assert.ok(await H.vis(p, '[data-action=add-contribution]'));
  });

  await t.test('pension: self-employed get the amount field directly, no card chrome', async () => {
    const p = await fresh();
    await H.toPension(p, { type: 'self', salary: '60000' });
    await p.click('[data-row=mine]');
    await H.show(p, '[data-card-amount]');
    assert.equal(await p.locator('.contribution-card [role=radio]').count(), 0, 'no method options');
    assert.ok(!await H.vis(p, '.contribution-card .card-header'), 'no "Contribution 1" header');
    assert.ok(!await H.vis(p, '[data-action=add-contribution]'), 'no add action');
    await H.next(p, 'pension');
    assert.ok(await H.vis(p, '[data-card-amount] .error-message'), 'empty amount is an error');
    await p.fill('#card-1-amount', '4000'); await H.next(p, 'pension');
    await H.show(p, '#step-charity');
    const contribs = await p.evaluate(() => window.HiddenWayApp.engineInput().contributions);
    assert.equal(contribs.length, 1);
    assert.equal(contribs[0].method, 'relief_at_source');
    assert.equal(contribs[0].amount, 4000);
  });

  await t.test('pension: a new field stays quiet until the next tap (employer after an error)', async () => {
    const p = await fresh();
    await H.toPension(p);
    await p.click('[data-row=mine]'); await H.show(p, '.contribution-card');
    await H.next(p, 'pension');
    assert.ok(await H.vis(p, '.contribution-card [data-card-method] .error-message'), 'method error shows');
    await p.click('[data-row=employer]'); await H.show(p, '#employer-panel');
    assert.ok(!await H.vis(p, '#employer-error'), 'employer error must not show before it is tapped');
    await H.next(p, 'pension');
    assert.ok(await H.vis(p, '#employer-error'), 'it shows after the next tap');
  });

  await t.test('pension: engine input follows what was entered (salary sacrifice, percent)', async () => {
    const p = await fresh();
    await H.toPension(p, { salary: '80000' });
    await p.click('[data-row=mine]'); await H.show(p, '.contribution-card');
    await p.click('.contribution-card [data-value="sacrifice"]');
    await H.show(p, '[data-card-amount]');
    await p.fill('#card-1-amount', '10');
    const c = await p.evaluate(() => window.HiddenWayApp.engineInput().contributions);
    assert.equal(c[0].method, 'sacrifice');
    assert.equal(c[0].amount, 10);
    assert.equal(c[0].unit, 'pct', 'percent is the default for salary sacrifice');
  });

  await t.test('charity: choice is required, Yes needs an amount, No clears it', async () => {
    const p = await fresh();
    await H.toCharity(p);
    await p.click('[data-step="charity"] [data-action="results"]');
    assert.ok(await H.vis(p, '#giftAidChoice-error'));
    assert.ok(!await H.vis(p, '#step-results'));
    await p.click('[data-step="charity"] [data-value="yes"]');
    await H.show(p, '#donation-amount');
    assert.ok(!await H.vis(p, '#giftAid-error'), 'amount error is quiet until the next tap');
    await p.click('[data-step="charity"] [data-action="results"]');
    assert.ok(await H.vis(p, '#giftAid-error'));
    await p.fill('#giftAid', 'abc'); await p.click('[data-step="charity"] [data-action="results"]');
    assert.ok(await H.vis(p, '#giftAid-error'));
    await p.fill('#giftAid', '1,200');
    assert.ok(!await H.vis(p, '#giftAid-error'));
    await p.click('[data-step="charity"] [data-value="no"]');
    await H.gone(p, '#donation-amount');
    assert.equal(await p.inputValue('#giftAid'), '');
  });

  await t.test('results: full journey, headline shown, focus lands on the results heading', async () => {
    const p = await fresh();
    await H.toPension(p, { salary: '128000' });
    await p.click('[data-row=mine]'); await H.show(p, '.contribution-card');
    await p.click('.contribution-card [data-value="relief_at_source"]');
    await H.show(p, '[data-card-amount]'); await p.fill('#card-1-amount', '8000');
    await H.next(p, 'pension'); await H.show(p, '#step-charity');
    await p.click('[data-step="charity"] [data-value="no"]');
    await p.click('[data-step="charity"] [data-action="results"]');
    await H.show(p, '#step-results .headline-block');
    assert.match(await p.textContent('.headline-block .t-h2'), /^Putting £18,000 more into your pension would cost you £7,200$/);
    assert.equal(await p.evaluate(() => document.activeElement.id), 'results-title');
    assert.deepEqual(p.errors, []);
  });

  await t.test('results: an earlier invalid answer blocks results and flags that step', async () => {
    const p = await fresh();
    await H.toCharity(p);
    await p.click('[data-step="charity"] [data-value="no"]');
    await p.fill('#salary', '');
    await p.click('[data-step="charity"] [data-action="results"]');
    assert.ok(await H.vis(p, '#salary-error'));
    assert.ok(await H.vis(p, '[data-step="income"] .error-block'));
    assert.ok(!await H.vis(p, '#step-results'));
  });

  await t.test('results: changing any answer clears them, tapping Next above does not', async () => {
    const p = await fresh();
    await H.toCharity(p);
    await p.click('[data-step="charity"] [data-value="no"]');
    await p.click('[data-step="charity"] [data-action="results"]');
    await H.show(p, '#step-results .headline-block');
    await H.next(p, 'income');
    assert.ok(await H.vis(p, '#step-results'), 'Next does not clear');
    await p.fill('#salary', '90000');
    await H.gone(p, '#step-results');
    await p.click('[data-step="charity"] [data-action="results"]');
    await H.show(p, '#step-results .headline-block');
    assert.match(await p.textContent('.headline-block .t-h2'), /not affected/);
  });

  await t.test('breakdown: tabs, arrow keys and the accordion', async () => {
    const p = await fresh();
    await H.toPension(p, { salary: '128000' });
    await p.click('[data-row=none]'); await H.next(p, 'pension'); await H.show(p, '#step-charity');
    await p.click('[data-step="charity"] [data-value="no"]');
    await p.click('[data-step="charity"] [data-action="results"]');
    await H.show(p, '#step-results .headline-block');
    assert.ok(await H.vis(p, '#panel-before'));
    assert.ok(!await H.vis(p, '#panel-after'));
    await p.click('#tab-after');
    assert.ok(await H.vis(p, '#panel-after'));
    assert.ok(!await H.vis(p, '#panel-before'));
    await p.focus('#tab-after'); await p.keyboard.press('ArrowLeft');
    assert.equal(await p.evaluate(() => document.querySelector('.b-tab[aria-selected=true]').dataset.tab), 'before');
    assert.equal(await p.getAttribute('.accordion-toggle', 'aria-expanded'), 'true');
    await p.click('.accordion-toggle');
    await H.gone(p, '#breakdown-body');
    assert.equal(await p.getAttribute('.accordion-toggle', 'aria-expanded'), 'false');
    await p.click('.accordion-toggle');
    await H.show(p, '#breakdown-body');
  });
});

test('UI percentage fields', { skip: H.unavailable || false }, async t => {
  const browser = await H.launch();
  t.after(() => browser.close());

  async function sacrificeCard(p) {
    await H.toPension(p, { salary: '80000' });
    await p.click('[data-row=mine]'); await H.show(p, '.contribution-card');
    await p.click('.contribution-card [data-value="sacrifice"]');
    await H.show(p, '#card-1-amount');
  }

  await t.test('typing letters in a % field does nothing, digits and one decimal point go through', async () => {
    const p = await H.open(browser);
    await sacrificeCard(p);
    await p.click('#card-1-amount');
    await p.keyboard.type('1a2b.5c');
    assert.equal(await p.inputValue('#card-1-amount'), '12.5');
    await p.keyboard.type('.9');
    assert.equal(await p.inputValue('#card-1-amount'), '12.59', 'a second decimal point is ignored');
    await p.keyboard.type('£%- e');
    assert.equal(await p.inputValue('#card-1-amount'), '12.59', 'symbols, minus, spaces and e are ignored too');
    const c = await p.evaluate(() => window.HiddenWayApp.engineInput().contributions);
    assert.equal(c[0].amount, 12.59);
  });

  await t.test('pasted or autofilled text is cleaned the same way', async () => {
    const p = await H.open(browser);
    await sacrificeCard(p);
    await p.fill('#card-1-amount', 'abc');
    assert.equal(await p.inputValue('#card-1-amount'), '', 'letters only leaves it empty');
    await p.fill('#card-1-amount', '1x5%');
    assert.equal(await p.inputValue('#card-1-amount'), '15');
    await p.fill('#card-1-amount', '1.2.3');
    assert.equal(await p.inputValue('#card-1-amount'), '1.23');
    await p.fill('#card-1-amount', '1,500');
    assert.equal(await p.inputValue('#card-1-amount'), '1500', 'commas are not part of a percentage');
  });

  await t.test('the caret stays where the person is typing when a character is dropped', async () => {
    const p = await H.open(browser);
    await sacrificeCard(p);
    await p.fill('#card-1-amount', '15');
    await p.evaluate(() => { const i = document.getElementById('card-1-amount'); i.setSelectionRange(1, 1); });
    await p.keyboard.type('q');
    await p.keyboard.type('2');
    assert.equal(await p.inputValue('#card-1-amount'), '125');
  });

  await t.test('the employer % field is guarded as well', async () => {
    const p = await H.open(browser);
    await H.toPension(p);
    await p.click('[data-row=employer]'); await H.show(p, '#employer-amount');
    await p.click('#employer-amount');
    await p.keyboard.type('5abc.5');
    assert.equal(await p.inputValue('#employer-amount'), '5.5');
  });

  await t.test('£ fields are unchanged: letters still reach the field and get the error message', async () => {
    const p = await H.open(browser);
    await H.toPension(p, { salary: '80000' });
    await p.click('[data-row=mine]'); await H.show(p, '.contribution-card');
    await p.click('.contribution-card [data-value="relief_at_source"]');
    await H.show(p, '#card-1-amount');
    await p.fill('#card-1-amount', 'abc');
    assert.equal(await p.inputValue('#card-1-amount'), 'abc');
    await H.next(p, 'pension');
    assert.ok(await H.vis(p, '[data-card-amount] .error-message'));
  });

  await t.test('switching % to £ lets the field take what a £ field takes', async () => {
    const p = await H.open(browser);
    await sacrificeCard(p);
    await p.click('.contribution-card .tab[data-unit="gbp"]');
    await p.fill('#card-1-amount', '1,500');
    assert.equal(await p.inputValue('#card-1-amount'), '1,500');
    await p.click('.contribution-card .tab[data-unit="pct"]');
    assert.equal(await p.inputValue('#card-1-amount'), '', 'switching clears it, nothing carries across');
  });
});
