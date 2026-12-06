// HiddenWay calculator: feedback.
// Figma Feedback Section. Ask (thumbs) → Comment up or down (optional note, Send or Skip) → Thanks.
// What is sent: the answer and the optional comment. No figures, no identifiers (see the Privacy page).
// Skip skips the comment only. The answer is still sent.

(function () {
  'use strict';

  const App = window.HiddenWayApp;
  const { showEl, hideEl, morph } = App.ui;
  const ENDPOINT = 'https://formspree.io/f/meedzezl';

  const wrap = document.querySelector('[data-feedback]');
  if (!wrap) return;
  const section = wrap.querySelector('.feedback');
  const panel = name => wrap.querySelector(`[data-panel="${name}"]`);
  const Q = {
    yes: 'Glad it helped. What worked well?',
    no: 'Sorry it didn’t help. What got in the way?',
  };
  let answer = null;

  function go(to, focusSel) {
    const from = Array.from(wrap.querySelectorAll('.feedback-panel')).find(p => !p.hidden);
    morph(section, () => { if (from) from.hidden = true; panel(to).hidden = false; });
    const target = focusSel ? wrap.querySelector(focusSel) : panel(to);
    if (target) target.focus({ preventScroll: true });
  }

  function send(comment) {
    const data = new FormData();
    data.append('_gotcha', '');   // honeypot: people leave it empty, bots fill it and Formspree discards the message
    data.append('answer', answer);
    if (comment) data.append('comment', comment);
    // Best effort. A failure must never get in the person's way.
    try { fetch(ENDPOINT, { method: 'POST', body: data, headers: { Accept: 'application/json' } }).catch(() => {}); } catch (e) { /* ignore */ }
    go('thanks');
  }

  wrap.querySelectorAll('.thumb').forEach(b => b.addEventListener('click', () => {
    answer = b.dataset.answer;
    wrap.querySelector('[data-feedback-question]').textContent = Q[answer];
    go('comment', '#feedback-comment');
  }));

  panel('comment').addEventListener('submit', e => {
    e.preventDefault();
    send(wrap.querySelector('#feedback-comment').value.trim());
  });
  wrap.querySelector('.feedback-skip').addEventListener('click', () => send(''));

  document.addEventListener('hw:results-shown', () => showEl(wrap));
  document.addEventListener('hw:results-cleared', () => hideEl(wrap));
})();
