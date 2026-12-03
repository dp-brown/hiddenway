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
  };

  const MESSAGES = {
    earningType: 'Choose employed or self-employed.',
    salaryMissing: 'Enter your annual income.',
    notANumber: 'Enter an amount as a number, like 500.',
    salaryNotANumber: 'Enter your salary as a number.',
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

  // ── Reveal and scroll ─────────────────────────────────────
  function reveal(stepId) {
    const step = document.getElementById(stepId);
    if (!step) return;
    if (step.hidden) {
      step.hidden = false;
      step.classList.add('is-entering');
      step.addEventListener('animationend', () => step.classList.remove('is-entering'), { once: true });
    }
    step.scrollIntoView({ behavior: scrollBehaviour(), block: 'start' });
    const heading = step.querySelector('h2');
    if (heading) heading.focus({ preventScroll: true });
  }

  // ── Field errors (ErrorMessage sits directly above the control) ──
  function fieldEl(name) { return document.querySelector(`[data-field="${name}"]`); }
  function controlOf(field) {
    return field.querySelector('input') || field.querySelector('[data-control]');
  }

  function setFieldError(name, message) {
    const field = fieldEl(name);
    const control = controlOf(field);
    const msg = field.querySelector('.error-message');
    const help = field.querySelector('.t-helper');
    if (message) {
      msg.querySelector('span').textContent = message;
      msg.hidden = false;
      field.setAttribute('data-invalid', '');
      control.setAttribute('aria-invalid', 'true');
      control.setAttribute('aria-describedby', msg.id);
    } else {
      msg.hidden = true;
      field.removeAttribute('data-invalid');
      control.removeAttribute('aria-invalid');
      if (help) control.setAttribute('aria-describedby', help.id);
      else control.removeAttribute('aria-describedby');
    }
  }

  function setBanner(section, show) {
    const banner = section.querySelector('.error-block');
    if (banner) banner.hidden = !show;
  }

  function clearBannerIfFixed(section) {
    if (!section.querySelector('[data-invalid]')) setBanner(section, false);
  }

  // With an error, a tap scrolls to the first error and moves focus there, on every tap.
  function focusFirstError(section) {
    const field = section.querySelector('[data-invalid]');
    if (!field) return;
    field.scrollIntoView({ behavior: scrollBehaviour(), block: 'center' });
    const target = field.querySelector('input') || field.querySelector('[role="radio"][tabindex="0"]');
    if (target) target.focus({ preventScroll: true });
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
    input.addEventListener('blur', () => {
      const n = parseAmount(input.value);
      if (Number.isFinite(n)) input.value = formatAmount(n);
    });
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
  };

  const nextStep = { earn: 'step-income', income: 'step-other', other: 'step-pension' };

  // ── Wire up ───────────────────────────────────────────────
  document.querySelector('[data-action="start"]').addEventListener('click', () => reveal('step-earn'));

  initSelectGroup(document.querySelector('[data-field="earningType"] [role="radiogroup"]'), value => {
    state.earningType = value;
    setFieldError('earningType', null);
    clearBannerIfFixed(document.querySelector('[data-step="earn"]'));
  });

  initAmountField('salary', { required: true });
  ['dividends', 'savings', 'rental'].forEach(name => initAmountField(name, { required: false }));

  // Enter in a text field acts as Next for its section.
  document.querySelectorAll('[data-step] input').forEach(input => {
    input.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      input.closest('[data-step]').querySelector('[data-action="next"]').click();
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
      reveal(nextStep[key]);
    });
  });

  // Exposed for the build and for checks in the console. Not part of the UI.
  window.HiddenWayApp = { state, parseAmount };
})();
