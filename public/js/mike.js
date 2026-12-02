/* Mike — AI assistant widget (right side). */
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const launcher = $('#mikeLauncher'), panel = $('#mikePanel'), body = $('#mikeBody'), form = $('#mikeForm'), input = $('#mikeText');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const linkify = (s) => esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(https?:\/\/[^\s<)]+|\/uploads\/[^\s<)]+|\bassets\/[\w./-]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');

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
    if (!e.detail.meetingsEnabled) {
      const chip = document.querySelector('#mikeChips button[data-q*="book"]');
      if (chip) { chip.textContent = 'Contact'; chip.dataset.q = 'How can I contact him?'; }
    }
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

  // Built-in answers used when the site runs without a server (e.g. GitHub Pages).
  function localReply(text) {
    const p = window.__portfolio || {};
    const pr = p.profile || {};
    const name = pr.name || 'The owner';
    const first = name.split(' ')[0];
    const q = text.toLowerCase();
    const list = (arr, f, n = 8) => (arr || []).slice(0, n).map(f).join('\n');
    const has = (re) => re.test(q);
    if (has(/\b(hi|hello|hey|yo)\b/) && q.length < 20) return { reply: `Hi there! 👋 Ask me about ${first}'s experience, skills, education, certifications or projects.`, actions: [] };
    if (has(/(book|meet|schedule|call|interview|appointment)/)) return { reply: `The quickest way to set up a call with ${first} is the contact form — share a few times that suit you and ${first} will confirm.`, actions: ['contact'] };
    if (has(/(contact|email|hire|reach|message|opportunit|phone|number)/)) return { reply: `You can reach ${first} at ${pr.email}${pr.phone ? ` or ${pr.phone}` : ''}, or use the contact form below — it goes straight to ${first}'s inbox.`, actions: ['contact'] };
    if (has(/(resume|cv)/)) return { reply: pr.resumeUrl ? `Here's ${first}'s resume: ${pr.resumeUrl}` : `Ask for ${first}'s latest resume through the contact form and it'll be sent over.`, actions: pr.resumeUrl ? [] : ['contact'] };
    if (has(/(certif|credential|oracle cert|python institute)/) && p.certifications?.length) return { reply: `${first}'s certifications:\n${list(p.certifications, (c) => `• ${c.name} — ${c.issuer}`)}`, actions: [] };
    if (has(/(educat|degree|college|university|study|master|bachelor|m\.s)/) && p.education?.length) return { reply: `Education:\n${list(p.education, (e) => `• ${e.degree} — ${e.institution}${e.endDate ? ` (${e.endDate.slice(0, 4)})` : ''}`)}`, actions: [] };
    if (has(/(project|built|portfolio|work sample)/) && p.projects?.length) return { reply: `Projects:\n${list(p.projects, (x) => `• ${x.title}${x.summary ? ` — ${x.summary}` : ''}`)}`, actions: [] };
    if (has(/(azure|cloud|adf|data factory)/)) return { reply: `${first} builds cloud data pipelines in Microsoft Azure with Azure Data Factory — orchestrating data movement between databases, cloud storage and reporting, with scheduling, dependencies and monitoring.`, actions: [] };
    if (has(/(sql|oracle|database|pl\/sql|query)/)) return { reply: `SQL is ${first}'s core strength: advanced SQL, window functions, CTEs, query optimization with execution plans, and PL/SQL stored procedures and functions on SQL Server and Oracle.`, actions: [] };
    if (has(/(etl|pipeline|ssis|informatica|ingest)/)) return { reply: `${first} builds ETL and data pipelines with Azure Data Factory, Informatica, SSIS and Python — with a strong focus on data quality, validation and reconciliation.`, actions: [] };
    if (has(/(ai|llm|genai|generative|rag|prompt)/)) return { reply: `${first} applies Generative AI, LLMs and prompt engineering to data work — SQL development, code generation, documentation and automating repetitive data tasks — and knows RAG, embeddings and vector search.`, actions: [] };
    if (has(/(skill|tech|stack|language|tool|know)/) && p.skills?.length) {
      const groups = {};
      p.skills.forEach((s) => { (groups[s.category || 'Other'] ||= []).push(s.name); });
      return { reply: `${first}'s key skills:\n${Object.entries(groups).slice(0, 6).map(([c, n]) => `• ${c}: ${n.slice(0, 6).join(', ')}`).join('\n')}`, actions: [] };
    }
    if (has(/(experience|job|work|company|role|current|sparc|promates)/) && p.experience?.length) return { reply: `${first}'s experience:\n${list(p.experience, (e) => `• ${e.role} at ${e.company}${e.current ? ' (current)' : ''}`)}`, actions: [] };
    if (has(/(where|location|based|relocat|remote)/)) return { reply: `${first} is based in ${pr.location || 'the US'}${pr.availableForWork ? ' and is open to new opportunities' : ''}.`, actions: [] };
    return { reply: `${name} is a ${pr.title}. ${pr.tagline || ''}\nTry asking about skills, experience, education, certifications or projects — or how to get in touch.`, actions: [] };
  }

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
      if (window.__portfolio && window.__portfolio.static) {
        await new Promise((r) => setTimeout(r, 450));
        const out = localReply(text);
        typing.remove();
        history.push({ role: 'assistant', content: out.reply, actions: out.actions });
        bubble('assistant', out.reply, out.actions);
        return;
      }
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
