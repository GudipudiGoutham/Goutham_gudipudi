/* Mike — AI assistant widget (right side). */
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const launcher = $('#mikeLauncher'), panel = $('#mikePanel'), body = $('#mikeBody'), form = $('#mikeForm'), input = $('#mikeText');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const linkify = (s) => esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(https?:\/\/[^\s<)]+|\/uploads\/[^\s<)]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');

  const store = {
    get(k, d) { try { return JSON.parse(sessionStorage.getItem(k)) ?? d; } catch { return d; } },
    set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } },
  };
  let history = store.get('mike.history', []);
  let sessionId = store.get('mike.session', null) || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));
  store.set('mike.session', sessionId);
  let greeting = "Hi! I'm Mike, the AI assistant here. Ask me anything about skills, projects or experience — or I can help you book a meeting.";
  let busy = false;

  document.addEventListener('portfolio:loaded', (e) => {
    const m = e.detail.settings.mike || {};
    launcher.classList.toggle('hidden', m.enabled === false);
    if (m.greeting) greeting = m.greeting;
    if (!panel.hidden && !history.length) render();
  });

  function bubble(role, text, actions = []) {
    const el = document.createElement('div');
    el.className = `msg ${role === 'user' ? 'me' : 'bot'}`;
    el.innerHTML = linkify(text);
    body.appendChild(el);
    if (actions.length) {
      const a = document.createElement('div');
      a.className = 'msg-actions';
      if (actions.includes('book')) a.innerHTML += '<button data-act="book">📅 Open scheduler</button>';
      if (actions.includes('contact')) a.innerHTML += '<button data-act="contact">✉ Contact form</button>';
      body.appendChild(a);
    }
  }
  function render() {
    body.innerHTML = '';
    bubble('assistant', greeting);
    history.forEach((m) => bubble(m.role, m.content, m.actions || []));
    body.scrollTop = body.scrollHeight;
  }
  function open() {
    panel.hidden = false; launcher.classList.add('open'); launcher.setAttribute('aria-expanded', 'true');
    render(); setTimeout(() => input.focus(), 50);
  }
  function close() { panel.hidden = true; launcher.classList.remove('open'); launcher.setAttribute('aria-expanded', 'false'); }

  async function send(text) {
    text = text.trim();
    if (!text || busy) return;
    busy = true;
    history.push({ role: 'user', content: text });
    bubble('user', text);
    const typing = document.createElement('div');
    typing.className = 'msg bot typing'; typing.innerHTML = '<i></i><i></i><i></i>';
    body.appendChild(typing); body.scrollTop = body.scrollHeight;
    try {
      const res = await fetch('/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, messages: history.map(({ role, content }) => ({ role, content })) }),
      });
      const data = await res.json().catch(() => ({}));
      typing.remove();
      if (!res.ok) throw new Error(data.error || 'Mike is unavailable');
      history.push({ role: 'assistant', content: data.reply, actions: data.actions || [] });
      bubble('assistant', data.reply, data.actions || []);
    } catch (err) {
      typing.remove();
      history.pop();
      bubble('assistant', `⚠ ${err.message}. Please try again.`);
    } finally {
      history = history.slice(-20);
      store.set('mike.history', history);
      busy = false;
      body.scrollTop = body.scrollHeight;
    }
  }

  launcher.addEventListener('click', open);
  $('#mikeClose').addEventListener('click', close);
  $('#mikeReset').addEventListener('click', () => { history = []; store.set('mike.history', []); render(); });
  form.addEventListener('submit', (e) => { e.preventDefault(); const t = input.value; input.value = ''; send(t); });
  $('#mikeChips').addEventListener('click', (e) => { const b = e.target.closest('button[data-q]'); if (b) send(b.dataset.q); });
  body.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const target = b.dataset.act === 'book' ? '#meet' : '#contact';
    window.__bookingSource = b.dataset.act === 'book' ? 'mike' : undefined;
    if (innerWidth < 700) close();
    document.querySelector(target)?.scrollIntoView({ behavior: 'smooth' });
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) close(); });
})();
