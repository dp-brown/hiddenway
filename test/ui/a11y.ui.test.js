// Accessibility basics that must not regress: names, unique ids, labelled fields, visible focus, keyboard.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers.js');

test('UI accessibility', { skip: H.unavailable || false }, async t => {
  const browser = await H.launch();
  t.after(() => browser.close());

  async function toResults(p) {
    await H.toPension(p, { salary: '128000' });
    await p.click('[data-row=mine]'); await H.show(p, '.contribution-card');
    await p.click('.contribution-card [data-value="relief_at_source"]');
    await H.show(p, '[data-card-amount]'); await p.fill('#card-1-amount', '8000');
    await H.next(p, 'pension'); await H.show(p, '#step-charity');
    await p.click('[data-step="charity"] [data-value="yes"]'); await H.show(p, '#donation-amount');
    await p.fill('#giftAid', '500');
  }

  await t.test('ids are unique, every visible control has an accessible name, every field has a label', async () => {
    const p = await H.open(browser);
    await toResults(p);
    await p.click('[data-step="charity"] [data-action="results"]');
    await H.show(p, '#step-results .headline-block');
    const r = await p.evaluate(() => {
      const ids = [...document.querySelectorAll('[id]')].map(e => e.id);
      const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
      const shown = e => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length);
      const nameOf = e => (e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') && e.getAttribute('aria-labelledby').split(' ').map(i => document.getElementById(i)?.textContent || '').join(' ') || e.textContent || '').trim();
      const unnamed = [...document.querySelectorAll('button, [role=radio], [role=tab], [role=checkbox], a')].filter(shown).filter(e => !nameOf(e)).map(e => e.outerHTML.slice(0, 80));
      const unlabelled = [...document.querySelectorAll('input:not([type=hidden])')].filter(shown).filter(e => !(e.labels && e.labels.length) && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby')).map(e => e.id || e.name);
      return { dup, unnamed, unlabelled };
    });
    assert.deepEqual(r.dup, [], 'duplicate ids');
    assert.deepEqual(r.unnamed, [], 'controls with no name');
    assert.deepEqual(r.unlabelled, [], 'inputs with no label');
  });

  await t.test('errors are announced: error messages are tied to their field', async () => {
    const p = await H.open(browser);
    await p.click('[data-action="start"]'); await p.click('[data-value="paye"]'); await H.next(p, 'earn');
    await H.show(p, '#salary'); await H.next(p, 'income');
    await H.show(p, '#salary-error');
    const d = await p.getAttribute('#salary', 'aria-describedby');
    assert.ok(d && d.split(' ').includes('salary-error'), `salary aria-describedby is "${d}"`);
    assert.equal(await p.getAttribute('#salary', 'aria-invalid'), 'true');
  });

  await t.test('keyboard: Tab reaches the start button and a card shows a visible focus ring', async () => {
    const p = await H.open(browser);
    await p.click('[data-action="start"]'); await H.show(p, '[data-value="paye"]');
    for (let i = 0; i < 30 && !await p.evaluate(() => document.activeElement.matches('[data-value]')); i++) await p.keyboard.press('Tab');
    assert.ok(await p.evaluate(() => document.activeElement.matches('[data-value]')), 'Tab reaches an option');
    const o = await p.evaluate(() => { const s = getComputedStyle(document.activeElement); return { w: s.outlineWidth, style: s.outlineStyle }; });
    assert.notEqual(o.style, 'none');
    assert.equal(o.w, '2px');
  });

  await t.test('keyboard: inputs keep a single outline (no double ring)', async () => {
    const p = await H.open(browser);
    await p.click('[data-action="start"]'); await p.click('[data-value="paye"]'); await H.next(p, 'earn');
    await H.show(p, '#salary'); await p.focus('#salary');
    const o = await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
    assert.equal(o, 'none');
  });

  await t.test('keyboard: moving to results puts focus on the results heading', async () => {
    const p = await H.open(browser);
    await H.toCharity(p);
    await p.click('[data-step="charity"] [data-value="no"]');
    await p.click('[data-step="charity"] [data-action="results"]');
    await H.show(p, '#step-results .headline-block');
    assert.equal(await p.evaluate(() => document.activeElement.id), 'results-title');
  });

  await t.test('motion: with reduced motion nothing is left animating on the pension step', async () => {
    const p = await H.open(browser);
    await H.toPension(p);
    await p.click('[data-row=mine]'); await p.click('[data-row=employer]');
    await H.show(p, '#employer-panel');
    assert.equal(await p.evaluate(() => document.getAnimations().length), 0);
  });
});
