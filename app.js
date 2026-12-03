// HiddenWay calculator — front end for the Figma build.
// Sections reveal one at a time and stay open once completed (Global note: v1 does not collapse).
// The calculation lives in hiddenway-engine.js (window.HiddenWay); this file only collects answers.

(function () {
  'use strict';

  const state = {
    earningType: null,   // 'paye' | 'self'
  };

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ── Reveal and scroll ─────────────────────────────────────
  function reveal(stepId) {
    const step = document.getElementById(stepId);
    if (!step) return;
    if (step.hidden) {
      step.hidden = false;
      step.classList.add('is-entering');
      step.addEventListener('animationend', () => step.classList.remove('is-entering'), { once: true });
    }
    const heading = step.querySelector('h2');
    step.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    if (heading) heading.focus({ preventScroll: true });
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

  // ── Validation (Section / Scaffold rules) ─────────────────
  // Next is always active. With an error, a tap shows the banner, scrolls to the
  // first error and moves focus there, on every tap.
  function setFieldError(section, field, show) {
    const group = section.querySelector(`[data-field="${field}"]`);
    const message = section.querySelector(`#${group.getAttribute('aria-labelledby').replace('-title', '')}-error`);
    if (show) {
      group.setAttribute('data-invalid', '');
      group.setAttribute('aria-invalid', 'true');
      group.setAttribute('aria-describedby', message.id);
      message.hidden = false;
    } else {
      group.removeAttribute('data-invalid');
      group.removeAttribute('aria-invalid');
      group.removeAttribute('aria-describedby');
      message.hidden = true;
    }
  }

  function setBanner(section, show) {
    const banner = section.querySelector('.error-block');
    if (banner) banner.hidden = !show;
  }

  function focusFirstError(section) {
    const firstMessage = section.querySelector('.error-message:not([hidden])');
    const control = section.querySelector('[data-invalid] [role="radio"][tabindex="0"], [data-invalid] input');
    (firstMessage || section).scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    if (control) control.focus({ preventScroll: true });
  }

  const validators = {
    earn(section) {
      const ok = state.earningType !== null;
      setFieldError(section, 'earningType', !ok);
      return ok;
    },
  };

  const nextStep = { earn: 'step-income' };

  // ── Wire up ───────────────────────────────────────────────
  document.querySelector('[data-action="start"]').addEventListener('click', () => reveal('step-earn'));

  const earnSection = document.querySelector('[data-step="earn"]');
  initSelectGroup(earnSection.querySelector('[data-field="earningType"]'), value => {
    state.earningType = value;
    // Clear the error as soon as it is answered; the banner goes with it.
    setFieldError(earnSection, 'earningType', false);
    setBanner(earnSection, false);
  });

  document.querySelectorAll('[data-action="next"]').forEach(btn => {
    btn.addEventListener('click', () => {
      const section = btn.closest('[data-step]');
      const key = section.dataset.step;
      if (!validators[key](section)) {
        setBanner(section, true);
        focusFirstError(section);
        return;
      }
      setBanner(section, false);
      reveal(nextStep[key]);
    });
  });

  // Exposed for the build and for checks in the console. Not part of the UI.
  window.HiddenWayApp = { state };
})();
