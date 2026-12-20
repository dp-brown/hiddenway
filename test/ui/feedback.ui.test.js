// Feedback module and footer. Submissions are intercepted: these tests never reach Formspree.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers.js');

const base = { earningType: 'paye', dividends: 0, savings: 0, rental: 0, employer: { amount: 0, unit: 'gbp' }, giftAid: 0, contributions: [], salary: 128000 };

async function posted(p, n) {
  for (let i = 0; i < 40 && p.posts.length < n; i++) await new Promise(r => setTimeout(r, 50));
}

async function withCapture(browser, opts) {
  const p = await H.open(browser, opts);
  p.posts = [];
  await p.route('https://formspree.io/**', route => {
    p.posts.push(route.request().postData() || '');
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });
  return p;
}

test('UI feedback and footer', { skip: H.unavailable || false }, async t => {
  const browser = await H.launch();
  t.after(() => browser.close());

  await t.test('footer: name, three links, rates note, on the first screen', async () => {
    const p = await H.open(browser);
    assert.ok(await H.vis(p, '.site-footer'));
    assert.equal(await p.locator('.footer-name').textContent(), 'HiddenWay');
    assert.deepEqual(await p.locator('.footer-links a').allInnerTexts(), ['Privacy', 'Method', 'Who built this']);
    assert.equal(await p.getAttribute('.footer-links a[href="methodology.html"]', 'aria-label'), 'Methodology');
    const d = await H.open(browser, { width: 1440, height: 900 });
    assert.deepEqual(await d.locator('.footer-links a').allInnerTexts(), ['Privacy', 'Methodology', 'Who built this']);
    await d.close();
    assert.deepEqual(await p.locator('.footer-links a').evaluateAll(a => a.map(x => x.getAttribute('href'))), ['privacy.html', 'methodology.html', 'about.html']);
    assert.equal(await p.locator('.footer-note').textContent(), '©2026 HiddenWay. Not financial advice. Based on 2026/27 HMRC rates for England, Wales & Northern Ireland. Figures not checked by an adviser.');
    assert.equal(await p.getAttribute('.footer-links', 'aria-label'), 'Footer');
    for (const h of await p.locator('.footer-links a').evaluateAll(a => a.map(x => x.getBoundingClientRect().height))) assert.ok(h >= 44, `link tap height ${h}`);
  });

  await t.test('feedback stays away until there are results', async () => {
    const p = await H.open(browser);
    assert.ok(!await H.vis(p, '[data-feedback]'));
    await H.renderWith(p, base);
    await H.show(p, '[data-feedback]');
    assert.ok(await H.vis(p, '[data-panel="ask"]'));
    assert.ok(!await H.vis(p, '[data-panel="comment"]'));
    assert.equal(await p.locator('[data-panel="ask"] p').textContent(), 'Did you find this calculator useful?');
    assert.equal(await p.locator('.thumb').count(), 2);
  });

  await t.test('thumbs up: asks what worked, Send posts the answer and comment, then Thanks', async () => {
    const p = await withCapture(browser);
    await H.renderWith(p, base); await H.show(p, '[data-feedback]');
    await p.click('.thumb[data-answer="yes"]');
    await H.show(p, '[data-panel="comment"]');
    assert.equal(await p.textContent('[data-feedback-question]'), 'Glad it helped. What worked well?');
    assert.equal(await p.evaluate(() => document.activeElement.id), 'feedback-comment');
    assert.equal(await p.getAttribute('#feedback-comment', 'placeholder'), 'Optional');
    await p.fill('#feedback-comment', 'Clear and quick');
    await p.click('.feedback-send');
    await H.show(p, '[data-panel="thanks"]');
    assert.equal(await p.textContent('[data-panel="thanks"] p'), 'Thank you. That helps us improve it.');
    assert.equal(await p.evaluate(() => document.activeElement.dataset.panel), 'thanks');
    assert.ok(!await H.vis(p, '[data-panel="comment"]'));
    await posted(p, 1);
    assert.equal(p.posts.length, 1);
    assert.match(p.posts[0], /name="answer"\r?\n\r?\nyes/);
    assert.match(p.posts[0], /name="comment"\r?\n\r?\nClear and quick/);
    assert.deepEqual(p.errors, []);
  });

  await t.test('thumbs down: different question, Skip sends the answer without a comment', async () => {
    const p = await withCapture(browser);
    await H.renderWith(p, base); await H.show(p, '[data-feedback]');
    await p.click('.thumb[data-answer="no"]');
    await H.show(p, '[data-panel="comment"]');
    assert.equal(await p.textContent('[data-feedback-question]'), 'Sorry it didn’t help. What got in the way?');
    await p.click('.feedback-skip');
    await H.show(p, '[data-panel="thanks"]');
    await posted(p, 1);
    assert.equal(p.posts.length, 1);
    assert.match(p.posts[0], /name="answer"\r?\n\r?\nno/);
    assert.ok(!/name="comment"/.test(p.posts[0]), 'no comment field when skipped');
  });

  await t.test('nothing about the calculation is sent', async () => {
    const p = await withCapture(browser);
    await H.renderWith(p, base); await H.show(p, '[data-feedback]');
    await p.click('.thumb[data-answer="yes"]'); await H.show(p, '[data-panel="comment"]');
    await p.press('#feedback-comment', 'Enter');
    await H.show(p, '[data-panel="thanks"]');
    await posted(p, 1);
    const names = [...p.posts[0].matchAll(/name="([^"]+)"/g)].map(m => m[1]).sort();
    assert.deepEqual(names, ['_gotcha', 'answer']);
    assert.ok(!/128000|128,000/.test(p.posts[0]));
  });

  await t.test('a failed submission does not get in the way', async () => {
    const p = await H.open(browser);
    await p.route('https://formspree.io/**', route => route.abort());
    await H.renderWith(p, base); await H.show(p, '[data-feedback]');
    await p.click('.thumb[data-answer="yes"]'); await H.show(p, '[data-panel="comment"]');
    await p.click('.feedback-skip');
    await H.show(p, '[data-panel="thanks"]');
    assert.deepEqual(p.errors.filter(e => !/net::ERR_FAILED|Failed to load/.test(e)), []);
  });

  await t.test('changing an answer takes the results and the feedback away together', async () => {
    const p = await H.open(browser);
    await H.toCharity(p);
    await p.click('[data-step="charity"] [data-value="no"]');
    await p.click('[data-step="charity"] [data-action="results"]');
    await H.show(p, '[data-feedback]');
    await p.fill('#salary', '90000');
    await H.gone(p, '[data-feedback]');
    await H.gone(p, '#step-results');
  });

  await t.test('keyboard: the thumbs are buttons with names and the module has a visible focus ring', async () => {
    const p = await H.open(browser);
    await H.renderWith(p, base); await H.show(p, '[data-feedback]');
    const names = await p.locator('.thumb').evaluateAll(b => b.map(x => x.getAttribute('aria-label')));
    assert.deepEqual(names, ['No, it was not useful', 'Yes, it was useful']);
    await p.focus('.thumb[data-answer="yes"]');
    await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab');
    const o = await p.evaluate(() => { const s = getComputedStyle(document.activeElement); return [s.outlineStyle, s.outlineWidth, s.outlineColor]; });
    assert.equal(o[0], 'solid'); assert.equal(o[1], '2px');
    assert.equal(o[2], 'rgb(255, 255, 255)', 'white ring on the dark block');
  });

  await t.test('layout: with results shown the footer follows the feedback, no blank scroll room between', async () => {
    const p = await H.open(browser);
    await H.renderWith(p, base); await H.show(p, '[data-feedback]');
    const gap = await p.evaluate(() => document.querySelector('.site-footer').getBoundingClientRect().top - document.querySelector('.feedback').getBoundingClientRect().bottom);
    assert.ok(gap >= 60 && gap <= 70, `gap ${gap}`);
  });
});
