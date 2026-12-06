// HiddenWay calculator: results.
// Reads the engine (window.HiddenWay) and renders the Figma results components:
// ResultsHeadlineBlock, WhyBody, ResultsSubBlock, AccordionRow and Breakdown.
// Copy follows the Figma variants. Every figure comes from the engine, nothing is recomputed here.

(function () {
  'use strict';

  const App = window.HiddenWayApp;
  const HW = window.HiddenWay;
  const R = HW.DEFAULT_RATES;
  const { reveal, showEl, hideEl } = App.ui;

  const $ = sel => document.querySelector(sel);
  const money = n => '£' + Math.round(n).toLocaleString('en-GB');

  // ── Copy, by Figma variant ────────────────────────────────
  const T100 = money(R.taperThreshold);            // £100,000
  const T125 = money(R.additionalRateThreshold);   // £125,140
  const PA = money(R.personalAllowance);           // £12,570

  const CLAIM = 'Claim it online at gov.uk, or on your Self Assessment return if you file one.';
  const CARRY = 'You may be able to pay in more using unused allowance from earlier years. We can’t see that, so we haven’t included it.';
  const OVER_LIMIT = 'If you pay in more than that, a tax charge may apply. We haven’t worked it out.';
  const LIMIT_DEF = 'This is the most you can pay into pensions each year with tax relief.';

  // WhyBody: [title, text]
  const WHY = {
    'A': ['Why you’re not affected', `You earn under ${T100}, so you keep your full tax-free personal allowance.`],
    'B': ['Why this happens', `You’ve lost part of your tax-free personal allowance because you earn over ${T100}. Paying into a pension brings it back, and part of what you put in saves you around 60% in tax.`],
    'B partial': ['Why this happens', `You’ve lost part of your tax-free allowance because you earn over ${T100}. Paying in more gets some of it back and saves you 60p in tax for every £1. You’ll reach the most you can pay into pensions each year with tax relief before you get all of it back. ${CARRY}`],
    'C': ['Why this happens', `You’ve lost your whole ${PA} tax-free personal allowance because you earn over ${T125}. Paying into a pension can bring it back. The part of your payment that brings your income back below ${T125} saves 60% in tax. The rest saves 45%.`],
    'C partial': ['Why this happens', `You’ve lost all of your tax-free allowance because you earn over ${T125}. Paying in more gets some of it back. You’ll reach the most you can pay into pensions each year with tax relief before you get all of it back. ${CARRY}`],
    'C partial none back': ['Why this happens', `You’ve lost all of your tax-free allowance because you earn over ${T125}. Paying in more still saves you tax. You’ll reach the most you can pay into pensions each year with tax relief before any of your tax-free allowance comes back. ${CARRY}`],
    'D': ['Why this happens', `You’ve lost all of your tax-free allowance because you earn over ${T125}. Getting it back would take more than your yearly pension limit. ${LIMIT_DEF} So we’ve worked out what using all of it would save you. ${CARRY}`],
    'D reduced headroom': ['Why this happens', `Some of your yearly pension limit has already been used, including by any employer payments. ${LIMIT_DEF} Using the rest still saves you tax. ${CARRY}`],
    'D zero headroom': ['Why this happens', `Your payments this year, including any from your employer, have used up your yearly pension limit. ${LIMIT_DEF} You may be able to pay in more using unused allowance from earlier years. We can’t see that, so check your position at <a href="https://www.gov.uk/guidance/pension-schemes-work-out-your-annual-allowance" target="_blank" rel="noopener">gov.uk<span class="visually-hidden"> (opens in a new tab)</span></a> before paying in more.`],
    'D over limit': ['Why this happens', `Your payments this year, including any from your employer, have used up your yearly pension limit. ${LIMIT_DEF} ${OVER_LIMIT} You may be able to pay in more using unused allowance from earlier years. We can’t see that, so check your position at <a href="https://www.gov.uk/guidance/pension-schemes-work-out-your-annual-allowance" target="_blank" rel="noopener">gov.uk<span class="visually-hidden"> (opens in a new tab)</span></a> before paying in more.`],
    'Already-escaped (both)': ['How you got clear', `Your income was over ${T100}, which starts eating into your tax-free personal allowance. Your pension contributions and charitable donations have brought your income down, and your full tax-free allowance with it.`],
    'Already-escaped pension only': ['How you got clear', `Your income was over ${T100}, which starts eating into your tax-free personal allowance. Your pension contributions have brought your income down, and your full tax-free allowance with it.`],
    'Already-escaped donations only': ['How you got clear', `Your income was over ${T100}, which starts eating into your tax-free personal allowance. Your charitable donations have brought your income down, and your full tax-free allowance with it.`],
  };

  const NEAR = `You’re close to that. Above ${T100} your personal allowance starts to reduce.`;
  const EARNINGS_WARNING = ['You’re paying in more than you earn', 'Tax relief is only given on pension payments up to your earnings, or £3,600 if that is higher. The figures below assume you get relief on the full amount.'];

  const LIMIT_LINE = 'This is all your yearly pension limit has room for.';
  const LIMIT_LINE_ZERO = 'Your payments are already saving you tax. We haven’t worked out anything further.';

  function headline(view) {
    const v = view.variants.resultsHeadlineBlock;
    if (v === 'A') return { text: 'You’re not affected by the £100k tax trap this year' };
    if (v === 'Already-escaped') return { text: 'You’re already clear of the £100k tax trap' };
    if (v === 'D zero headroom') return { text: 'You’ve already used your yearly pension limit for this year', limit: LIMIT_LINE_ZERO };
    return {
      text: `Putting ${money(view.headline.amount)} more into your pension would cost you ${money(view.headline.costsYou)}`,
      limit: view.limitLine ? LIMIT_LINE : null,
    };
  }

  // ── Breakdown rows ────────────────────────────────────────
  const row = (label, value, subs, key) => `
    <div class="b-row${key ? ' b-row--key' : ''}">
      <div class="b-text"><p class="b-label">${label}</p>${(subs || []).map(s => `<p class="b-sub">${s}</p>`).join('')}</div>
      <p class="b-value">${value}</p>
    </div>`;

  function panel(a, which, ctx) {
    const col = which === 'after' ? a.after : a.before;
    const lost = R.personalAllowance - col.personalAllowance;
    const paSub = lost === 0 ? (which === 'after' && ctx.lostBefore > 0 ? 'Restored in full' : 'Full')
      : col.personalAllowance === 0 ? 'Allowance fully lost' : `${money(lost)} lost`;

    const div = col.taxDetail.dividends, sav = col.taxDetail.savings;
    const incomeTaxRow = col.incomeTax - div - sav;     // so the tax rows add up to the total

    const youPay = col.paid.sacrifice + col.paid.netPay + col.paid.reliefAtSource + col.paid.topUp;
    const provider = col.relief.addedToPot;
    const intoPension = col.pensionGross + a.employer;

    const claim = col.relief.toClaim + col.relief.giftAidToClaim;
    const payroll = col.relief.payroll;
    const reliefTotal = payroll + provider + claim;
    const reliefSubs = [];
    if (reliefTotal > 0) {
      const parts = [];
      if (provider > 0) parts.push(`${money(provider)} goes into your pension automatically.`);
      if (claim > 0) parts.push(`${money(claim)} you can claim back from HMRC.`);
      if (payroll > 0 && provider === 0 && claim === 0) parts.push('All of it, given in your pay before tax.');
      else if (payroll > 0) parts.push(`${money(payroll)} is given in your pay before tax.`);
      reliefSubs.push(parts.join(' '));
    }

    let html = '<div class="b-rows">';
    html += row('Adjusted net income', money(col.ani), ['Your income after any pension or gift aid contributions that reduce it.']);
    html += row('Personal allowance', money(col.personalAllowance), [paSub]);
    html += row('Income tax', money(incomeTaxRow), ctx.rental > 0 ? ['Includes tax on your rental profit'] : []);
    html += row('National Insurance', money(col.ni));
    if (ctx.dividends > 0) html += row('Dividend tax', money(div));
    if (ctx.savings > 0) html += row('Savings tax', money(sav));
    html += row('Income after tax and NI', money(col.incomeAfterTaxAndNI), [`${money(col.incomeAfterTaxAndNIMonthly)}/month`]);
    if (intoPension > 0) {
      const subs = [`You pay in ${money(youPay)}`];
      if (provider > 0) subs.push(`Your provider adds ${money(provider)}`);
      if (a.employer > 0) subs.push(`Your employer adds ${money(a.employer)}`);
      html += row('Into your pension', money(intoPension), subs);
    }
    html += '</div>';

    if (reliefTotal > 0) {
      html += `<div class="b-relief">${row('Tax relief', money(reliefTotal), reliefSubs, true)}`;
      if (claim > 0) html += `
        <div class="callout callout--info">
          <p class="t-body-trust">You’ll only get the ${money(claim)} if you claim it yourself</p>
          <p class="t-body-regular">${CLAIM}</p>
        </div>`;
      html += '</div>';
    }
    html += `<div class="b-rows">${row('Left in your pocket this year', money(col.leftInPocket), ['After what you paid in, and what you claim back'], true)}</div>`;
    if (which === 'after' && a.topUp) {
      html += `<p class="b-note">This assumes you pay the ${money(a.topUp.net)} yourself, as a one-off. If your employer offers salary sacrifice, paying that way also saves National Insurance.</p>`;
    }
    return html;
  }

  // ── Render ────────────────────────────────────────────────
  let tabsWired = false;

  function render() {
    const input = App.engineInput();
    const view = HW.toView(input);
    const a = HW.analyse(input);
    App.view = view;

    // Headline, why, how it works
    const h = headline(view);
    const overLimit = view.variants.whyBody === 'D zero headroom' && (view.warnings || []).includes('overAnnualAllowance');
    const [whyTitle, whyText] = WHY[overLimit ? 'D over limit' : view.variants.whyBody];
    const near = view.variants.whyBody === 'A' && view.why && view.why.proximity ? NEAR : null;
    const earningsWarn = (view.warnings || []).includes('contributionsExceedRelevantEarnings');
    let html = `
      <div class="headline-block">
        <p class="t-h2">${h.text}</p>
        ${h.limit ? `<p class="t-body">${h.limit}</p>` : ''}
      </div>
      ${earningsWarn ? `<div class="warning-block" role="status">
        <p class="t-body-trust">${EARNINGS_WARNING[0]}</p>
        <p class="t-body-regular">${EARNINGS_WARNING[1]}</p>
      </div>` : ''}
      <div class="result-blocks">
        <div class="result-block">
          <h3 class="t-emphasis">${whyTitle}</h3>
          <p class="t-body">${whyText}</p>
          ${near ? `<p class="t-body">${near}</p>` : ''}
        </div>`;
    if (view.howItWorks) {
      const hw = view.howItWorks;
      html += `
        <div class="result-block">
          <h3 class="t-emphasis">How it works</h3>
          <ul class="t-body">
            <li>You pay in ${money(hw.youPayInExtra)} extra</li>
            <li>Your provider adds ${money(hw.providerAdds)} automatically</li>
            ${hw.youClaim > 0 ? `<li>You claim ${money(hw.youClaim)} back from HMRC. ${CLAIM} It won’t arrive on its own.</li>` : ''}
          </ul>
        </div>`;
    }
    html += '</div>';
    $('[data-results-summary]').innerHTML = html;

    // Breakdown: Before and After (tabs below 1024, side by side above), Before only or a single panel otherwise
    const ctx = { dividends: App.state.dividends, savings: App.state.savings, rental: App.state.rental,
      lostBefore: R.personalAllowance - a.before.personalAllowance };
    const both = view.toggle === 'on' && !!a.after;
    const wrap = $('[data-breakdown-wrap]');
    wrap.classList.toggle('is-wide', both);
    wrap.innerHTML = `
      <div class="accordion-row">
        <h3 class="t-body-trust" id="breakdown-title">Full tax breakdown</h3>
        <button type="button" class="accordion-toggle" aria-expanded="true" aria-controls="breakdown-body">
          <span class="accordion-label">Hide</span><img class="accordion-icon" src="assets/icon-arrow-up.svg" width="24" height="24" alt="">
        </button>
      </div>
      <div class="breakdown" id="breakdown-body" role="group" aria-labelledby="breakdown-title">
        ${both ? `
        <div class="b-tabs" role="tablist" aria-label="Before or after">
          <button type="button" class="b-tab" role="tab" id="tab-before" aria-selected="true" aria-controls="panel-before" data-tab="before"><span>Before</span></button>
          <button type="button" class="b-tab" role="tab" id="tab-after" aria-selected="false" aria-controls="panel-after" data-tab="after" tabindex="-1"><span>After</span></button>
        </div>` : ''}
        <div class="b-columns">
          <div class="b-col" id="panel-before" ${both ? 'role="tabpanel" aria-labelledby="tab-before"' : ''} data-panel="before">
            ${both ? '<p class="t-emphasis b-col-head" aria-hidden="true">Before</p>' : ''}
            <div class="b-panel">${panel(a, 'before', ctx)}</div>
          </div>
          ${both ? `
          <div class="b-col" id="panel-after" role="tabpanel" aria-labelledby="tab-after" data-panel="after" data-hidden-narrow>
            <p class="t-emphasis b-col-head" aria-hidden="true">After</p>
            <div class="b-panel">${panel(a, 'after', ctx)}</div>
          </div>` : ''}
        </div>
      </div>`;
    wireBreakdown(wrap);
  }

  function wireBreakdown(wrap) {
    const toggle = wrap.querySelector('.accordion-toggle');
    const body = wrap.querySelector('#breakdown-body');
    toggle.addEventListener('click', () => {
      const open = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', open ? 'false' : 'true');
      toggle.querySelector('.accordion-label').textContent = open ? 'Show' : 'Hide';
      toggle.classList.toggle('is-closed', open);
      if (open) hideEl(body); else showEl(body);
    });

    const tabs = Array.from(wrap.querySelectorAll('.b-tab'));
    const select = (which, focus) => {
      tabs.forEach(t => { const on = t.dataset.tab === which; t.setAttribute('aria-selected', on ? 'true' : 'false'); t.tabIndex = on ? 0 : -1; if (on && focus) t.focus(); });
      wrap.querySelectorAll('.b-col').forEach(c => c.toggleAttribute('data-hidden-narrow', c.dataset.panel !== which));
    };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => select(t.dataset.tab, false));
      t.addEventListener('keydown', e => {
        if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        e.preventDefault();
        select(tabs[(i + 1) % tabs.length].dataset.tab, true);
      });
    });
  }

  // ── Show and clear ────────────────────────────────────────
  function show() {
    const step = $('#step-results');
    const wasShown = !step.hidden;
    render();
    reveal('step-results');
    document.body.classList.add('has-results');
    document.dispatchEvent(new CustomEvent('hw:results-shown'));
    if (wasShown) step.querySelector('h2').focus({ preventScroll: true });
  }

  // Answers changed after results were shown: the figures are stale, so take them away until the next tap.
  function clear() {
    const step = $('#step-results');
    if (step.hidden) return;
    document.body.classList.remove('has-results');
    document.dispatchEvent(new CustomEvent('hw:results-cleared'));
    hideEl(step).then(() => { if (step.hidden) { $('[data-results-summary]').innerHTML = ''; $('[data-breakdown-wrap]').innerHTML = ''; } });
  }

  App.renderResults = show;
  App.clearResults = clear;
})();
