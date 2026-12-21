// Methodology and Privacy pages: structure, copy that must not drift, footer, links, accessibility basics.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const H = require('./helpers.js');

const PAGES = {
  methodology: { eyebrow: 'METHODOLOGY', h1: 'How the numbers work', sections: ['What this does', 'The 60% trap', 'Adjusted net income', 'Pension contributions', 'The After figures', 'Dividends, savings and rental', 'National Insurance', 'What it does not cover', 'Where the rates come from'] },
  about: { eyebrow: 'ABOUT', h1: 'Who built this', sections: ['Who I am', 'Why I built this', 'What HiddenWay is', 'Before you act', 'Get in touch'] },
  privacy: { eyebrow: 'PRIVACY', h1: 'Privacy', sections: ['The short version', 'Who we are', 'How we count visits', 'Feedback', 'What we don’t collect', 'Your rights', 'Changes'] },
};
const url = name => 'file://' + path.resolve(__dirname, `../../${name}.html`);

test('UI document pages', { skip: H.unavailable || false }, async t => {
  const browser = await H.launch();
  t.after(() => browser.close());
  const open = async (name, size = { width: 393, height: 852 }) => {
    const p = await browser.newPage({ viewport: size, reducedMotion: 'reduce' });
    p.errors = []; p.on('pageerror', e => p.errors.push(e.message));
    await p.goto(url(name));
    return p;
  };

  for (const [name, spec] of Object.entries(PAGES)) {
    await t.test(`${name}: title block, sections in order, one h1`, async () => {
      const p = await open(name);
      assert.equal(await p.locator('h1').count(), 1);
      assert.equal(await p.locator('h1').textContent(), spec.h1);
      assert.equal(await p.locator('.doc-title .t-mono-label').textContent(), spec.eyebrow);
      assert.match(await p.locator('.doc-title .t-small').textContent(), /^Last updated \d{1,2} [A-Z][a-z]+ 2026$/);
      assert.deepEqual(await p.locator('.doc-section h2').allTextContents(), spec.sections);
      assert.deepEqual(p.errors, []);
    });

    await t.test(`${name}: each section is labelled by its heading, ids unique`, async () => {
      const p = await open(name);
      const r = await p.evaluate(() => {
        const ids = [...document.querySelectorAll('[id]')].map(e => e.id);
        return {
          dup: ids.filter((x, i) => ids.indexOf(x) !== i),
          unlabelled: [...document.querySelectorAll('.doc-section')].filter(s => { const h = document.getElementById(s.getAttribute('aria-labelledby')); return !h || h.tagName !== 'H2'; }).length,
        };
      });
      assert.deepEqual(r.dup, []); assert.equal(r.unlabelled, 0);
    });

    await t.test(`${name}: footer matches the calculator, links reach the other pages and home`, async () => {
      const p = await open(name);
      assert.deepEqual(await p.locator('.footer-links a').evaluateAll(a => a.map(x => x.getAttribute('href'))), ['privacy.html', 'methodology.html', 'about.html']);
      assert.equal(await p.locator('.footer-note').textContent(), '©2026 HiddenWay. Not financial advice. Based on 2026/27 HMRC rates for England, Wales & Northern Ireland. Figures not checked by an adviser.');
      assert.equal(await p.getAttribute('.logo', 'href'), 'index.html');
    });

    await t.test(`${name}: no horizontal scroll at 320px, and the reading column is 600px wide on desktop`, async () => {
      const narrow = await open(name, { width: 320, height: 700 });
      assert.ok(await narrow.evaluate(() => document.documentElement.scrollWidth <= 320), 'no overflow at 320');
      const wide = await open(name, { width: 1440, height: 900 });
      const col = await wide.evaluate(() => { const r = document.querySelector('.doc').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width)]; });
      assert.deepEqual(col, [360, 600], 'rail 200 + gap 40 + page margin 120');
    });
  }

  await t.test('about: caveat is plain text; methodology keeps the shared disclaimer in the info callout', async () => {
    const core = 'This is not financial advice. The figures are illustrative. Check your own position with a regulated financial adviser or HMRC before you act.';
    const a = await open('about');
    assert.equal(await a.locator('.callout').count(), 0);
    assert.ok((await a.locator('.doc-section', { hasText: 'Before you act' }).textContent()).includes('This is not financial advice.'));
    const m = await open('methodology');
    assert.ok((await m.locator('.callout--info .t-body-regular').allTextContents()).includes(core));
  });

  await t.test('methodology: lists, callout and the copy decisions', async () => {
    const p = await open('methodology');
    const lists = await p.locator('.doc-section', { hasText: 'Pension contributions' }).locator('li').count();
    assert.equal(lists, 3);
    assert.equal(await p.locator('.doc-section', { hasText: 'What it does not cover' }).locator('li').count(), 9);
    assert.ok((await p.locator('.doc-section', { hasText: 'What it does not cover' }).locator('li').allTextContents()).includes('The annual allowance charge for paying in over the limit'));
    assert.equal(await p.locator('.callout--info .t-body-trust').textContent(), 'Check before you act');
    const text = await p.locator('article').textContent();
    assert.ok(text.includes('If your employer offers salary sacrifice, paying that way also saves National Insurance.'), 'same wording as the results note');
    assert.ok(!/would usually be better/.test(text), 'no advice-style wording');
    assert.ok(text.includes('Class 4 on their profit instead: 6% on the same band and 2% above it.'));
    assert.ok(!/\[To confirm/.test(text), 'no unresolved brackets');
  });

  await t.test('methodology: the rates quoted match the engine', async () => {
    const R = require('../../engine/rates.js').RATES_2026_27_ENWNI;
    const p = await open('methodology');
    const text = await p.locator('article').textContent();
    const money = n => '£' + n.toLocaleString('en-GB');
    for (const n of [R.taperThreshold, R.additionalRateThreshold, R.personalAllowance, R.annualAllowance]) assert.ok(text.includes(money(n)), `page mentions ${money(n)}`);
    const pc = x => `${Math.round(x * 100)}%`;
    const ni = R.ni;
    assert.ok(text.includes(`Employees pay ${pc(ni.main)} on pay between ${money(ni.primaryThreshold)} and ${money(ni.upperEarningsLimit)}, and ${pc(ni.upper)} above that.`), 'employee NI sentence');
    assert.ok(text.includes(`Class 4 on their profit instead: ${pc(ni.class4Main)} on the same band and ${pc(ni.class4UpperRate)} above it.`), 'Class 4 sentence');
    assert.equal(ni.class4Lower, ni.primaryThreshold, 'the page says "the same band"');
    assert.equal(ni.class4Upper, ni.upperEarningsLimit, 'the page says "the same band"');
  });

  await t.test('privacy: says what the build does (no figures sent) and gives the contact address as a link', async () => {
    const p = await open('privacy');
    const text = await p.locator('article').textContent();
    assert.ok(text.includes('We don’t send any of your figures.'));
    assert.ok(!/\[[^\]]*to confirm[^\]]*\]/.test(text), 'no unresolved brackets left');
    const link = p.locator('.doc-section', { hasText: 'Who we are' }).locator('a');
    assert.equal(await link.getAttribute('href'), 'mailto:hiddenwayapp@gmail.com');
    assert.equal(await link.textContent(), 'hiddenwayapp@gmail.com');
  });
});

test('soft release: every page asks search engines to stay away', { skip: H.unavailable || false }, async t => {
  const browser = await H.launch();
  t.after(() => browser.close());
  for (const name of ['index', 'methodology', 'privacy', 'about']) {
    const p = await browser.newPage();
    await p.goto(url(name));
    assert.equal(await p.getAttribute('meta[name="robots"]', 'content'), 'noindex', name);
    await p.close();
  }
  const fs = require('node:fs');
  for (const f of ['sitemap.xml', 'robots.txt']) assert.ok(!fs.existsSync(path.resolve(__dirname, '../../', f)), `${f} must not exist until promotion (a robots.txt block would hide the noindex from crawlers)`);
});
