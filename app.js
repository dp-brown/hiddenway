// HiddenWay calculator — front end for the Figma build.
// Sections reveal one at a time and stay open once completed (Global note: v1 does not collapse).
// The calculation lives in hiddenway-engine.js (window.HiddenWay); this file only collects answers.

(function () {
  'use strict';

  const state = {
    earningType: null,   // 'paye' | 'self'
    salary: null,        // £ a year, before tax
    dividends: 0,
    savings: 0,
    rental: 0,
    giftAid: { choice: null, amount: 0 },   // choice: 'yes' | 'no'; amount is what the person paid, net
    pension: {
      mine: false,          // "My contributions" ticked
      employerOn: false,    // "My employer's contributions" ticked
      none: false,          // "I don't pay into a pension" ticked
      cards: [],            // [{ id, method: null|'sacrifice'|'net_pay'|'relief_at_source', unit: 'gbp'|'pct', raw: '' }]
      employer: { unit: 'pct', raw: '' },
    },
  };

  const MESSAGES = {
    earningType: 'Choose employed or self-employed.',
    salaryMissing: 'Enter your annual income.',
    notANumber: 'Enter an amount as a number, like 500.',
    salaryNotANumber: 'Enter your salary as a number.',
    giftAidChoice: 'Choose Yes or No.',
    giftAidMissing: 'Enter how much you donate with Gift Aid.',
    pensionNoneChosen: 'Choose how you pay into a pension, or choose I don’t pay into a pension.',
    methodMissing: 'Choose how you pay this in.',
    methodDuplicate: 'You’ve already added this method. Choose a different one, or change the first.',
    amountMissing: 'Enter how much you pay in.',
    percentOver100: 'Enter a percentage of your salary',
    employerMissingPct: 'Enter your employer’s percentage.',
    employerMissingGbp: 'Enter your employer’s amount.',
  };

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scrollBehaviour = () => (reduceMotion ? 'auto' : 'smooth');

  // ── Amount parsing ────────────────────────────────────────
  // Accepts "120000", "120,000", "£120,000", "120 000", "1234.56". Empty is null.
  // Anything else, including negatives, is NaN.
  function parseAmount(raw) {
    const s = String(raw || '').replace(/[£,\s]/g, '');
    if (s === '') return null;
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
    return Number(s);
  }

  function formatAmount(n) {
    return n.toLocaleString('en-GB', { maximumFractionDigits: 2 });
  }

  // Tidy a £ amount when the field loses focus (120000 → 120,000).
  // Chrome scrolls an input into view when its value is set during blur, which can move
  // the button being tapped out from under the pointer, so the scroll position is kept.
  // Percentage fields take digits and one decimal point, nothing else. Typing a letter does nothing; pasted text is cleaned.
  const PCT_KEEP = /[^0-9.]/g;
  function cleanPct(value) {
    const v = value.replace(PCT_KEEP, '');
    const dot = v.indexOf('.');
    return dot < 0 ? v : v.slice(0, dot + 1) + v.slice(dot + 1).replace(/\./g, '');
  }
  function guardPct(input, unit) {
    input.addEventListener('beforeinput', e => {
      if (unit() !== 'pct' || e.inputType !== 'insertText' || e.data == null) return;
      if (e.data.length === 1 && /[^0-9.]/.test(e.data)) e.preventDefault();   // longer text (autofill, predictive keyboards) is cleaned after the fact
    });
    input.addEventListener('input', () => {
      if (unit() !== 'pct') return;
      const clean = cleanPct(input.value);
      if (clean === input.value) return;
      const caret = input.selectionStart - (input.value.length - clean.length);
      input.value = clean;
      input.setSelectionRange(Math.max(0, caret), Math.max(0, caret));
    });
  }

  function tidyOnBlur(input) {
    const n = parseAmount(input.value);
    if (!Number.isFinite(n)) return input.value;
    const x = window.scrollX, y = window.scrollY;
    input.value = formatAmount(n);
    if (window.scrollY !== y || window.scrollX !== x) window.scrollTo(x, y);
    return input.value;
  }

  // ── Motion ────────────────────────────────────────────────
  // Showing and hiding use the same height-and-fade, so reversing a change (fixing an error,
  // unticking a row) is as gentle as making it (Global note: about 200ms).
  const MOTION = { duration: 200, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fadeIn: 'cubic-bezier(0.5, 0, 1, 1)', fadeOut: 'cubic-bezier(0, 0, 0.5, 1)' };
  const motion = new WeakMap();   // el -> { anim, out, promise }

  function stopMotion(el) {
    const m = motion.get(el);
    if (m) { m.anim.cancel(); if (m.fade) m.fade.cancel(); motion.delete(el); }
    el.style.overflow = '';
  }

  // The parent's flex gap also collapses with the element, so a negative top margin cancels it.
  function gapOf(el) {
    const ps = el.parentElement && getComputedStyle(el.parentElement);
    if (!ps || !ps.display.includes('flex') || !ps.flexDirection.startsWith('column')) return 0;
    return parseFloat(ps.rowGap) || 0;
  }
  function collapsedState(el) {
    const cs = getComputedStyle(el);
    return { height: '0px', paddingTop: '0px', paddingBottom: '0px', marginTop: `${(parseFloat(cs.marginTop) || 0) - gapOf(el)}px`, opacity: 0 };
  }
  function openState(el) {
    const cs = getComputedStyle(el);
    return { height: `${el.getBoundingClientRect().height}px`, paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, marginTop: cs.marginTop, opacity: 1 };
  }

  function runMotion(el, from, to, out) {
    stopMotion(el);
    el.style.overflow = 'hidden';
    // Height, padding and margin ease in-out; opacity lags behind (ease-in on the way in, ease-out on the way out),
    // so content at the bottom of a panel fades up as it is uncovered rather than appearing at the end.
    const { opacity: fromOpacity, ...fromBox } = from;
    const { opacity: toOpacity, ...toBox } = to;
    const anim = el.animate([fromBox, toBox], { duration: MOTION.duration, easing: MOTION.easing, fill: 'forwards' });
    const fade = el.animate([{ opacity: fromOpacity }, { opacity: toOpacity }], { duration: MOTION.duration, easing: out ? MOTION.fadeOut : MOTION.fadeIn, fill: 'forwards' });
    const rec = { anim, fade, out };
    rec.promise = anim.finished.then(() => {
      if (motion.get(el) !== rec) return false;
      if (out) el.hidden = true;
      motion.delete(el); el.style.overflow = ''; anim.cancel(); fade.cancel();
      return true;
    }, () => false);
    motion.set(el, rec);
    return rec.promise;
  }

  function showEl(el) {
    const m = motion.get(el);
    if (m && m.out) { stopMotion(el); return; }   // changed its mind mid-exit: stay visible
    if (!el.hidden) return;
    el.hidden = false;
    if (!reduceMotion) runMotion(el, collapsedState(el), openState(el), false);
  }

  function hideEl(el) {
    const m = motion.get(el);
    if (m && m.out) return m.promise;
    if (el.hidden) return Promise.resolve();
    if (reduceMotion) { stopMotion(el); el.hidden = true; return Promise.resolve(); }
    const from = openState(el), to = collapsedState(el);
    return runMotion(el, from, to, true).then(() => undefined);
  }

  // A freshly rendered element grows in (a new contribution card).
  function enterEl(el) {
    if (reduceMotion || !el) return;
    runMotion(el, collapsedState(el), openState(el), false);
  }

  // Re-rendered content changes height: ease the container from its old height to its new one.
  function morph(el, mutate) {
    if (reduceMotion) { mutate(); return; }
    stopMotion(el);
    const before = el.getBoundingClientRect().height;
    mutate();
    const after = el.getBoundingClientRect().height;
    if (Math.abs(after - before) < 1) return;
    el.style.overflow = 'hidden';
    const anim = el.animate([{ height: `${before}px` }, { height: `${after}px` }], { duration: MOTION.duration, easing: MOTION.easing });
    const rec = { anim, out: false };
    rec.promise = anim.finished.then(() => { if (motion.get(el) === rec) { motion.delete(el); el.style.overflow = ''; } }, () => {});
    motion.set(el, rec);
  }

  // ── Reveal and scroll ─────────────────────────────────────
  // The newest section lands near the top of the screen with a fixed offset (scroll-margin-top in CSS).
  // The page keeps scroll room below it, so short sections can reach the top.
  function scrollToSection(step) {
    const target = step.querySelector('.scaffold, .results') || step;
    target.scrollIntoView({ behavior: scrollBehaviour(), block: 'start' });
  }

  function reveal(stepId) {
    const step = document.getElementById(stepId);
    if (!step) return;
    document.body.classList.add('has-steps');
    if (step.hidden) {
      step.hidden = false;
      step.classList.add('is-entering');
      step.addEventListener('animationend', () => step.classList.remove('is-entering'), { once: true });
    }
    scrollToSection(step);
    const heading = step.querySelector('h2');
    if (heading) heading.focus({ preventScroll: true });
  }

  // ── Field errors (ErrorMessage sits directly above the control) ──
  function fieldEl(name) { return document.querySelector(`[data-field="${name}"]`); }
  function controlOf(field) {
    return field.querySelector('input') || field.querySelector('[data-control]');
  }

  function setFieldError(nameOrEl, message) {
    const field = typeof nameOrEl === 'string' ? fieldEl(nameOrEl) : nameOrEl;
    const control = controlOf(field);
    const msg = field.querySelector('.error-message');
    const help = field.querySelector('.t-helper');
    if (message) {
      msg.querySelector('span').textContent = message;
      showEl(msg);
      field.setAttribute('data-invalid', '');
      control.setAttribute('aria-invalid', 'true');
      control.setAttribute('aria-describedby', msg.id);
    } else {
      hideEl(msg);
      field.removeAttribute('data-invalid');
      control.removeAttribute('aria-invalid');
      if (help) control.setAttribute('aria-describedby', help.id);
      else control.removeAttribute('aria-describedby');
    }
  }

  function setBanner(section, show) {
    const banner = section.querySelector('.error-block');
    if (banner) { if (show) showEl(banner); else hideEl(banner); }
  }

  function clearBannerIfFixed(section) {
    if (!section.querySelector('[data-invalid]')) setBanner(section, false);
  }

  // With an error, a tap scrolls to the first error and moves focus there, on every tap.
  function focusFirstError(section) {
    const field = section.querySelector('[data-invalid]');
    if (!field) return;
    const visible = el => el.offsetParent !== null;
    const candidates = Array.from(field.querySelectorAll('input, [role="radio"][tabindex="0"], [role="checkbox"]')).filter(visible);
    const target = candidates[0];
    if (target) target.focus({ preventScroll: true });
    // The banner and messages are still growing, so wait for them before scrolling.
    const scroll = () => field.scrollIntoView({ behavior: scrollBehaviour(), block: 'center' });
    if (reduceMotion) scroll(); else setTimeout(scroll, MOTION.duration + 30);
  }

  // ── Select cards (role=radio inside a radiogroup) ─────────
  function initSelectGroup(group, onChange) {
    const options = Array.from(group.querySelectorAll('[role="radio"]'));

    function choose(option, focus) {
      options.forEach(o => {
        const on = o === option;
        o.setAttribute('aria-checked', on ? 'true' : 'false');
        o.tabIndex = on ? 0 : -1;
      });
      if (focus) option.focus();
      onChange(option.dataset.value);
    }

    // Nothing is pre-selected, so the first option takes focus until an answer is given.
    options.forEach((o, i) => { o.tabIndex = i === 0 ? 0 : -1; });

    options.forEach((o, i) => {
      o.addEventListener('click', () => choose(o, false));
      o.addEventListener('keydown', e => {
        let next = null;
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = options[(i + 1) % options.length];
        if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = options[(i - 1 + options.length) % options.length];
        if (next) { e.preventDefault(); choose(next, true); }
      });
    });
  }

  // ── Amount fields ─────────────────────────────────────────
  // Errors appear only after a tap on Next. Once shown, they clear as soon as the value is valid.
  function initAmountField(name, { required }) {
    const field = fieldEl(name);
    const input = field.querySelector('input');
    const section = field.closest('[data-step]');

    input.addEventListener('input', () => {
      if (!field.hasAttribute('data-invalid')) return;
      if (amountError(name, required) === null) { setFieldError(name, null); clearBannerIfFixed(section); }
    });
    input.addEventListener('blur', () => tidyOnBlur(input));
  }

  function amountError(name, required) {
    const n = parseAmount(fieldEl(name).querySelector('input').value);
    if (n === null) return required ? MESSAGES.salaryMissing : null;
    if (Number.isNaN(n)) return required ? MESSAGES.salaryNotANumber : MESSAGES.notANumber;
    if (required && n === 0) return MESSAGES.salaryMissing;
    return null;
  }

  function readAmount(name) {
    const n = parseAmount(fieldEl(name).querySelector('input').value);
    return Number.isFinite(n) ? n : 0;
  }


  // ── Pension step ──────────────────────────────────────────
  const METHODS = [
    { value: 'sacrifice', title: 'Salary sacrifice', desc: 'My salary is lower and my employer pays the difference into my pension. My payslip may show it as an employer payment.' },
    { value: 'net_pay', title: 'From pay, before tax', desc: 'Taken from my pay before tax is worked out. My provider doesn’t add anything.' },
    { value: 'relief_at_source', title: 'I pay in myself', desc: 'I pay from my bank account, or from pay after tax, and my provider adds 25%.' },
  ];
  const ANNUAL_ALLOWANCE = 60000;
  const P = state.pension;
  let cardSeq = 0;
  const pensionSection = () => document.querySelector('[data-step="pension"]');
  const ALERT = '<img src="assets/icon-circle-alert.svg" width="20" height="20" alt="">';
  const RADIO = '<span class="radio" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24"><circle class="ring" cx="12" cy="12" r="11"/><circle class="dot" cx="12" cy="12" r="8"/></svg></span>';

  // Self-employed people (sole traders) only have "I pay in myself" and no employer row.
  const methodsFor = () => state.earningType === 'self' ? METHODS.filter(m => m.value === 'relief_at_source') : METHODS;

  // Salary sacrifice and net pay default to % (decided 3 Dec). Relief at source is £ only.
  const defaultUnit = method => method === 'relief_at_source' ? 'gbp' : 'pct';

  function amountFieldHTML(id, unit, showToggle, labelledBy) {
    const toggle = showToggle ? `
      <div class="tab-switch" role="radiogroup" aria-label="Amount type">
        <button type="button" class="tab" role="radio" aria-checked="${unit === 'gbp'}" tabindex="${unit === 'gbp' ? 0 : -1}" aria-label="Pounds" data-unit="gbp"><span>£</span></button>
        <button type="button" class="tab" role="radio" aria-checked="${unit === 'pct'}" tabindex="${unit === 'pct' ? 0 : -1}" aria-label="Percentage of salary" data-unit="pct"><span>%</span></button>
      </div>` : '';
    const adornL = unit === 'gbp' ? '<span class="input-adornment" aria-hidden="true">£</span>' : '';
    const adornR = unit === 'pct' ? '<span class="input-adornment" aria-hidden="true">%</span>' : '';
    const ph = unit === 'pct' ? 'Enter percentage of salary' : 'Enter amount';
    return `${toggle}
      <div class="input">${adornL}<input id="${id}" type="text" inputmode="decimal" autocomplete="off" placeholder="${ph}" aria-labelledby="${labelledBy}">${adornR}</div>`;
  }

  function renderCards() {
    const host = document.querySelector('[data-cards]');
    host.innerHTML = '';
    P.cards.forEach((card, i) => {
      const n = i + 1;
      const el = document.createElement('div');
      el.className = 'contribution-card';
      el.dataset.card = card.id;
      const methods = methodsFor();
      el.innerHTML = `
        ${methods.length === 1 ? '' : `<div class="card-header">
          <p class="t-mono-label" id="card-${card.id}-label">Contribution ${n}</p>
          <button type="button" class="link-button" data-action="delete-card" aria-label="Delete contribution ${n}">Delete</button>
        </div>`}
        ${methods.length === 1 ? '' : `<div class="method-field form-field" data-card-method>
          <div class="error-message t-message" id="card-${card.id}-method-error" hidden>${ALERT}<span></span></div>
          <div class="type-options" role="radiogroup" aria-labelledby="card-${card.id}-label" data-control>
            ${methods.map(m => `
              <button type="button" class="type-option" role="radio" aria-checked="${card.method === m.value}" data-value="${m.value}">
                <span class="type-option-text"><span class="t-value">${m.title}</span><span class="desc">${m.desc}</span></span>${RADIO}
              </button>`).join('')}
          </div>
        </div>`}
        <div class="amount-block form-field" data-card-amount ${card.method ? '' : 'hidden'}>
          ${card.method === 'relief_at_source' ? `
          <div class="net-label" id="card-${card.id}-amount-label">
            <span class="t-bold-small">How much do you pay in?</span>
            <span class="help">The amount that leaves your bank. Your provider adds 25% on top, and we account for that.</span>
          </div>` : `<span class="visually-hidden" id="card-${card.id}-amount-label">Contribution ${n} amount</span>`}
          <div class="error-message t-message" id="card-${card.id}-amount-error" hidden>${ALERT}<span></span></div>
          <div class="amount-field ${card.method === 'relief_at_source' ? 'no-toggle' : ''}">
            ${card.method ? amountFieldHTML(`card-${card.id}-amount`, card.unit, card.method !== 'relief_at_source', `card-${card.id}-amount-label`) : ''}
          </div>
        </div>`;
      host.appendChild(el);
      const input = el.querySelector('input');
      if (input) input.value = card.raw;
      wireCard(el, card);
    });
  }

  function wireCard(el, card) {
    const opts = Array.from(el.querySelectorAll('.type-options [role="radio"]'));
    const pick = (o, focus) => {
      if (card.method === o.dataset.value) return;
      // Switching the method resets the amount, and the unit to the method's default.
      const first = !card.method;
      card.method = o.dataset.value; card.raw = ''; card.unit = defaultUnit(card.method);
      if (first) {
        // The amount field is new: let it grow in on its own (height and fade) rather than morphing the whole list.
        stopMotion(document.querySelector('[data-cards]'));
        renderCards();
        enterEl(document.querySelector(`[data-card="${card.id}"] [data-card-amount]`));
      } else morph(document.querySelector('[data-cards]'), renderCards);
      onPensionChange();
      const again = document.querySelector(`[data-card="${card.id}"] .type-options [data-value="${card.method}"]`);
      if (focus && again) again.focus();
      revalidatePensionIfShown();
    };
    opts.forEach((o, i) => {
      o.tabIndex = (card.method ? o.dataset.value === card.method : i === 0) ? 0 : -1;
      o.addEventListener('click', () => pick(o, false));
      o.addEventListener('keydown', e => {
        let next = null;
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = opts[(i + 1) % opts.length];
        if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = opts[(i - 1 + opts.length) % opts.length];
        if (next) { e.preventDefault(); pick(next, true); }
      });
    });
    el.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
      if (card.unit === t.dataset.unit) return;
      card.unit = t.dataset.unit; card.raw = '';   // clear on switch: never convert
      renderCards(); onPensionChange();
      document.querySelector(`[data-card="${card.id}"] .tab[data-unit="${card.unit}"]`).focus();
      revalidatePensionIfShown();
    }));
    const input = el.querySelector('input');
    if (input) {
      guardPct(input, () => card.unit);
      input.addEventListener('input', () => { card.raw = input.value; onPensionChange(); revalidatePensionIfShown(); });
      input.addEventListener('blur', () => { if (card.unit === 'gbp') card.raw = tidyOnBlur(input); });
      input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); pensionSection().querySelector('[data-action="next"]').click(); } });
    }
    const del = el.querySelector('[data-action="delete-card"]');   // absent for self-employed: untick the row instead
    if (del) del.addEventListener('click', () => {
      const idx = P.cards.indexOf(card);
      const siblings = Array.from(document.querySelectorAll('.contribution-card')).filter(c => c !== el);
      P.cards.splice(idx, 1);
      // Deleting the last card unticks its row, and the whole list closes with it.
      const gone = P.cards.length === 0 ? setRow('mine', false) : hideEl(el);
      onPensionChange(); revalidatePensionIfShown();
      const focusTo = siblings[Math.min(idx, siblings.length - 1)];
      (focusTo ? focusTo.querySelector('[role="radio"][tabindex="0"], [role="radio"]') : document.querySelector('[data-row="mine"]')).focus();
      gone.then(() => renderCards());   // renumbers the labels once the card has gone
    });
  }

  function addCard(animate) {
    // With one method only (self-employed) there is nothing to choose: the card is just the amount field.
    const only = methodsFor().length === 1 ? methodsFor()[0].value : null;
    P.cards.push({ id: ++cardSeq, method: only, unit: defaultUnit(only), raw: '' });
    renderCards();
    if (animate) { const all = document.querySelectorAll('.contribution-card'); enterEl(all[all.length - 1]); }
  }

  function renderEmployer() {
    const host = document.querySelector('[data-field="employer"] [data-amount-field]');
    host.innerHTML = amountFieldHTML('employer-amount', P.employer.unit, true, 'employer-label');
    const input = host.querySelector('input');
    input.value = P.employer.raw;
    host.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
      if (P.employer.unit === t.dataset.unit) return;
      P.employer.unit = t.dataset.unit; P.employer.raw = '';
      renderEmployer(); onPensionChange();
      host.querySelector(`.tab[data-unit="${P.employer.unit}"]`).focus();
      revalidatePensionIfShown();
    }));
    guardPct(input, () => P.employer.unit);
    input.addEventListener('input', () => { P.employer.raw = input.value; onPensionChange(); revalidatePensionIfShown(); });
    input.addEventListener('blur', () => { if (P.employer.unit === 'gbp') P.employer.raw = tidyOnBlur(input); });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); pensionSection().querySelector('[data-action="next"]').click(); } });
  }

  function setRow(row, on) {
    const btn = document.querySelector(`[data-row="${row}"]`);
    btn.setAttribute('aria-checked', on ? 'true' : 'false');
    if (row === 'none') { P.none = on; return Promise.resolve(); }
    if (row === 'mine') P.mine = on;
    if (row === 'employer') P.employerOn = on;
    const panel = document.getElementById(row === 'mine' ? 'mine-panel' : 'employer-panel');
    if (on) { showEl(panel); return Promise.resolve(); }
    return hideEl(panel);
  }

  // Closing a row empties it, but only once its panel has finished collapsing,
  // so the content doesn't vanish halfway through the motion.
  function closeMine() {
    P.cards = [];
    setRow('mine', false).then(() => { if (!P.mine) renderCards(); });
  }
  function closeEmployer() {
    P.employer = { unit: 'pct', raw: '' }; P.employerArmed = false;
    setRow('employer', false).then(() => { if (!P.employerOn) renderEmployer(); });
  }

  function toggleRow(row) {
    const on = !(row === 'mine' ? P.mine : row === 'employer' ? P.employerOn : P.none);
    if (row === 'none' && on) {
      // Exclusive: clears and collapses the other rows.
      if (P.mine) closeMine();
      if (P.employerOn) closeEmployer();
    } else if (on) {
      setRow('none', false);
    }
    if (row === 'mine') {
      if (on && P.cards.length === 0) addCard(false);   // rendered while the panel is still closed
      if (!on) closeMine();
    }
    if (row === 'employer' && !on) closeEmployer();
    setRow(row, on);
    onPensionChange();
    revalidatePensionIfShown();
  }

  // Gross amounts, for the £60,000 warning. Headroom counts personal, employer and sacrifice.
  function grossPensionTotal() {
    const salary = state.salary || 0;
    let total = 0;
    for (const c of P.cards) {
      const n = parseAmount(c.raw);
      if (!c.method || !Number.isFinite(n)) continue;
      if (c.method === 'relief_at_source') total += n / 0.8;
      else total += c.unit === 'pct' ? salary * n / 100 : n;
    }
    if (P.employerOn) {
      const n = parseAmount(P.employer.raw);
      if (Number.isFinite(n)) total += P.employer.unit === 'pct' ? salary * n / 100 : n;
    }
    return total;
  }

  function onPensionChange() {
    const warning = document.querySelector('[data-warning-60k]');
    if (grossPensionTotal() > ANNUAL_ALLOWANCE) showEl(warning); else hideEl(warning);
  }

  let pensionErrorsShown = false;
  function revalidatePensionIfShown() {
    if (!pensionErrorsShown) return;
    validatePension();
    clearBannerIfFixed(pensionSection());
  }

  function pctOrAmountError(raw, unit, missingMsg) {
    const n = parseAmount(raw);
    if (n === null || n === 0) return missingMsg;
    if (Number.isNaN(n)) return MESSAGES.notANumber;
    if (unit === 'pct' && n > 100) return MESSAGES.percentOver100;
    return null;
  }

  // Errors only show on a field once a Next tap has checked it ("armed"). A field that appears
  // afterwards (a new row, card or amount) stays quiet until the next tap, even while other errors show.
  function validatePension(arm) {
    let ok = true;
    if (arm) {
      P.cards.forEach(card => { card.armed = card.armed || {}; card.armed.method = true; if (card.method) card.armed.amount = true; });
      if (P.employerOn) P.employerArmed = true;
    }
    const anyChosen = P.mine || P.employerOn || P.none;
    setFieldError('pensionChoice', anyChosen ? null : MESSAGES.pensionNoneChosen);
    if (!anyChosen) ok = false;

    const seen = new Set();
    P.cards.forEach(card => {
      const el = document.querySelector(`[data-card="${card.id}"]`);
      const methodField = el.querySelector('[data-card-method]');   // absent when there is only one method
      let mErr = null;
      if (!card.method) mErr = MESSAGES.methodMissing;
      else if (seen.has(card.method)) mErr = MESSAGES.methodDuplicate;
      if (card.method) seen.add(card.method);
      const armed = card.armed || {};
      if (methodField) {
        const shownM = armed.method ? mErr : null;
        setFieldError(methodField, shownM);
        methodField.classList.toggle('is-duplicate', shownM === MESSAGES.methodDuplicate);
        el.querySelectorAll('.type-options .type-option').forEach(o => o.classList.toggle('is-error', shownM === MESSAGES.methodDuplicate && o.dataset.value === card.method));
      }
      if (mErr) ok = false;
      if (card.method) {
        const aErr = pctOrAmountError(card.raw, card.unit, MESSAGES.amountMissing);
        setFieldError(el.querySelector('[data-card-amount]'), armed.amount ? aErr : null);
        if (aErr) ok = false;
      }
    });

    if (P.employerOn) {
      const eErr = pctOrAmountError(P.employer.raw, P.employer.unit,
        P.employer.unit === 'pct' ? MESSAGES.employerMissingPct : MESSAGES.employerMissingGbp);
      // The engine's employer cap is enforced here too; the message stays the plain one (decided 3 Dec).
      setFieldError('employer', !P.employerArmed ? null : eErr === MESSAGES.percentOver100 ? MESSAGES.employerMissingPct : eErr);
      if (eErr) ok = false;
    } else {
      setFieldError('employer', null);
    }
    return ok;
  }

  // Shape the answers for the engine.
  function engineInput() {
    const contributions = P.cards.filter(c => c.method).map(c => ({ method: c.method, amount: parseAmount(c.raw) || 0, unit: c.unit }));
    const employer = P.employerOn ? { amount: parseAmount(P.employer.raw) || 0, unit: P.employer.unit } : { amount: 0, unit: 'gbp' };
    return {
      earningType: state.earningType, salary: state.salary || 0,
      dividends: state.dividends, savings: state.savings, rental: state.rental,
      contributions, employer, giftAid: state.giftAid.choice === 'yes' ? state.giftAid.amount : 0,
    };
  }

  function initPension() {
    document.querySelectorAll('[data-row]').forEach(btn => {
      btn.addEventListener('click', () => toggleRow(btn.dataset.row));
    });
    document.querySelector('[data-action="add-contribution"]').addEventListener('click', () => {
      addCard(true);
      const cards = document.querySelectorAll('.contribution-card');
      cards[cards.length - 1].querySelector('[role="radio"]').focus();
      revalidatePensionIfShown();
    });
    renderEmployer();
  }

  // Called when step 4 opens: the method list depends on step 1.
  function preparePension() {
    document.querySelector('[data-employer-composition]').hidden = state.earningType === 'self';
    if (state.earningType === 'self') {
      if (P.employerOn) toggleRow('employer');
      P.cards.forEach(c => { if (c.method !== 'relief_at_source') { c.method = 'relief_at_source'; c.unit = 'gbp'; c.raw = ''; } });
    }
    // One method only: nothing to add a second contribution of.
    document.querySelector('[data-action="add-contribution"]').hidden = state.earningType === 'self';
    renderCards(); onPensionChange();
  }

  // ── Validators, one per step ──────────────────────────────
  const validators = {
    earn() {
      const err = state.earningType === null ? MESSAGES.earningType : null;
      setFieldError('earningType', err);
      return !err;
    },
    income() {
      const err = amountError('salary', true);
      setFieldError('salary', err);
      if (!err) state.salary = readAmount('salary');
      return !err;
    },
    other() {
      let ok = true;
      ['dividends', 'savings', 'rental'].forEach(name => {
        const err = amountError(name, false);
        setFieldError(name, err);
        if (err) ok = false; else state[name] = readAmount(name);
      });
      return ok;
    },
    pension() {
      pensionErrorsShown = true;
      return validatePension(true);
    },
    charity() {
      let ok = true;
      const choiceErr = state.giftAid.choice === null ? MESSAGES.giftAidChoice : null;
      setFieldError('giftAidChoice', choiceErr);
      if (choiceErr) ok = false;
      if (state.giftAid.choice === 'yes') {
        const err = donationError();
        setFieldError('giftAid', err);
        if (err) ok = false; else state.giftAid.amount = readAmount('giftAid');
      } else {
        state.giftAid.amount = 0;
      }
      return ok;
    },
  };

  // Gift Aid amount: Yes needs a real amount above zero.
  function donationError() {
    const n = parseAmount(fieldEl('giftAid').querySelector('input').value);
    if (n === null || n === 0) return MESSAGES.giftAidMissing;
    if (Number.isNaN(n)) return MESSAGES.notANumber;
    return null;
  }

  const nextStep = { earn: 'step-income', income: 'step-other', other: 'step-pension', pension: 'step-charity' };
  const beforeReveal = { 'step-pension': preparePension };

  // ── Wire up ───────────────────────────────────────────────
  document.querySelector('[data-action="start"]').addEventListener('click', () => reveal('step-earn'));

  initSelectGroup(document.querySelector('[data-field="earningType"] [role="radiogroup"]'), value => {
    state.earningType = value;
    setFieldError('earningType', null);
    clearBannerIfFixed(document.querySelector('[data-step="earn"]'));
  });

  initAmountField('salary', { required: true });
  ['dividends', 'savings', 'rental'].forEach(name => initAmountField(name, { required: false }));

  initPension();

  // The £ / % switch is a radio group: one tab stop, arrow keys move between the two.
  document.addEventListener('keydown', e => {
    const tab = e.target.closest && e.target.closest('.tab-switch .tab');
    if (!tab || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const other = Array.from(tab.parentElement.querySelectorAll('.tab')).find(t => t !== tab);
    other.click();
  });

  // Charity: Yes shows the amount field (grows in), No hides it. Errors only after a tap on See my results.
  const charitySection = () => document.querySelector('[data-step="charity"]');
  initSelectGroup(document.querySelector('[data-field="giftAidChoice"] [role="radiogroup"]'), value => {
    state.giftAid.choice = value;
    setFieldError('giftAidChoice', null);
    const amount = document.getElementById('donation-amount');
    if (value === 'yes') showEl(amount);
    else {
      hideEl(amount).then(() => { if (state.giftAid.choice !== 'yes') { amount.querySelector('input').value = ''; setFieldError('giftAid', null); } });
      state.giftAid.amount = 0;
    }
    clearBannerIfFixed(charitySection());
  });
  (function () {
    const field = fieldEl('giftAid'), input = field.querySelector('input');
    input.addEventListener('input', () => {
      if (!field.hasAttribute('data-invalid')) return;
      if (donationError() === null) { setFieldError('giftAid', null); clearBannerIfFixed(charitySection()); }
    });
    input.addEventListener('blur', () => tidyOnBlur(input));
  })();

  // Enter in a text field acts as Next for its section.
  document.querySelectorAll('[data-step] input').forEach(input => {
    input.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      input.closest('[data-step]').querySelector('[data-action="next"], [data-action="results"]').click();
    });
  });

  document.querySelectorAll('[data-action="next"]').forEach(btn => {
    btn.addEventListener('click', () => {
      const section = btn.closest('[data-step]');
      const key = section.dataset.step;
      if (!validators[key]()) {
        setBanner(section, true);
        focusFirstError(section);
        return;
      }
      setBanner(section, false);
      if (beforeReveal[nextStep[key]]) beforeReveal[nextStep[key]]();
      reveal(nextStep[key]);
    });
  });

  // See my results checks every section, not just this one. The first section with a problem gets the banner and focus.
  document.querySelector('[data-action="results"]').addEventListener('click', () => {
    const order = ['earn', 'income', 'other', 'pension', 'charity'];
    let firstBad = null;
    order.forEach(key => {
      const section = document.querySelector(`[data-step="${key}"]`);
      if (section.closest('.step').hidden) return;
      const ok = validators[key]();
      setBanner(section, !ok);
      if (!ok && !firstBad) firstBad = section;
    });
    if (firstBad) { focusFirstError(firstBad); return; }
    window.HiddenWayApp.renderResults();
  });

  // Results are only valid for the answers they were built from. Any later change takes them away until
  // the next tap on See my results.
  ['input', 'click'].forEach(type => document.addEventListener(type, e => {
    if (!e.target.closest || !e.target.closest('[data-step]') || e.target.closest('[data-results]')) return;
    if (e.target.closest('[data-action="results"], [data-action="next"]')) return;
    if (type === 'click' && !e.target.closest('button, [role="radio"], [role="checkbox"]')) return;
    if (window.HiddenWayApp.clearResults) window.HiddenWayApp.clearResults();
  }));

  // Exposed for the build and for checks in the console. Not part of the UI.
  window.HiddenWayApp = { state, parseAmount, engineInput, ui: { reveal, showEl, hideEl, morph } };
})();
