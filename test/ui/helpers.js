// Shared helpers for the browser tests. They drive the real index.html in headless Chromium.
// Browser lookup: CHROME_PATH, then common install paths, then Playwright's own download.
const fs = require('node:fs');
const path = require('node:path');

function loadPlaywright() {
  for (const m of ['playwright-core', 'playwright', '/opt/node-tools/node_modules/playwright-core']) {
    try { return require(m); } catch (e) { /* try the next */ }
  }
  return null;
}

const pw = loadPlaywright();
const chromePath = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium']
  .find(p => p && fs.existsSync(p));
const URL = 'file://' + path.resolve(__dirname, '../../index.html');

// Why the suite cannot run here, or null.
const unavailable = pw ? null : 'playwright-core is not installed (npm i -D playwright-core)';

async function launch() {
  return pw.chromium.launch({ executablePath: chromePath, args: ['--no-sandbox'] });
}

// Opens a fresh page. Reduced motion makes every transition instant, so tests wait on state, not time.
async function open(browser, { width = 393, height = 852 } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  // The analytics script cannot load from file://. That is the only console error we expect.
  page.on('console', m => { if (m.type() === 'error' && !/ERR_INVALID_URL|goatcounter|Failed to load resource/i.test(m.text())) page.errors.push(m.text()); });
  await page.goto(URL);
  await page.waitForLoadState('load');
  return page;
}

const vis = (p, sel) => p.locator(sel).first().isVisible();
const show = (p, sel) => p.locator(sel).first().waitFor({ state: 'visible' });
const gone = (p, sel) => p.locator(sel).first().waitFor({ state: 'hidden' });
const next = (p, step) => p.click(`[data-step="${step}"] [data-action="next"]`);

// Start → earning type → salary → other income, ending on the pension step.
async function toPension(p, { type = 'paye', salary = '110000' } = {}) {
  await p.click('[data-action="start"]');
  await p.click(`[data-value="${type}"]`); await next(p, 'earn');
  await show(p, '#salary'); await p.fill('#salary', salary); await next(p, 'income');
  await show(p, '#step-other'); await next(p, 'other');
  await show(p, '#step-pension');
}

// Pension step with "I don't pay into a pension", ending on the charity step.
async function toCharity(p, opts) {
  await toPension(p, opts);
  await p.click('[data-row=none]'); await next(p, 'pension');
  await show(p, '#step-charity');
}

// Calls the real results renderer with an engine input of our choosing.
async function renderWith(p, input) {
  await p.evaluate(inp => {
    const App = window.HiddenWayApp;
    App.state.dividends = inp.dividends || 0; App.state.savings = inp.savings || 0; App.state.rental = inp.rental || 0;
    App.engineInput = () => inp;
    App.renderResults();
  }, input);
  await show(p, '#step-results .headline-block');
}

module.exports = { unavailable, launch, open, vis, show, gone, next, toPension, toCharity, renderWith };
