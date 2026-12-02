/* Public portfolio: renders everything from /api/portfolio and live-updates via SSE.
   Static mode (e.g. GitHub Pages, no server): falls back to data/portfolio.json,
   sends the contact form through the configured form service, and hides booking. */
// Copies of this page on static hosts (GitHub Pages) forward to the live site, so every
// visitor uses the real backend: contact form → admin inbox, bookings, Mike.
const LIVE_SITE = 'https://goutham-gudipudi.onrender.com';
if (/\.github\.io$/i.test(location.hostname)) location.replace(LIVE_SITE + '/' + location.hash);

(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => { const s = String(u || '').trim(); return /^(https?:\/\/|\/(?!\/)|mailto:|tel:|assets\/)/i.test(s) ? esc(s) : ''; };
  const initials = (s) => String(s || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const ym = (v) => { if (!v) return ''; const [y, m] = String(v).split('-'); return m ? `${MONTHS[Number(m) - 1] || ''} ${y}` : y; };
  const range = (a, b, cur) => [ym(a), cur ? 'Present' : ym(b)].filter(Boolean).join(' — ');

  const api = async (url, opts = {}) => {
    const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opts });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  };
  const toast = (msg) => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3500); };
  window.portfolioToast = toast;

  const ICONS = {
    github: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.2.5-2.3 1.2-3.1-.1-.4-.5-1.6.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.7 1.6.2 2.8.1 3.2.8.8 1.2 1.9 1.2 3.1 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .5z"/></svg>',
    linkedin: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M20.4 20.5h-3.6v-5.6c0-1.3 0-3-1.8-3s-2.1 1.4-2.1 2.9v5.7H9.3V9h3.4v1.6h.1c.5-.9 1.6-1.8 3.4-1.8 3.6 0 4.3 2.4 4.3 5.5v6.2zM5.3 7.4a2.1 2.1 0 1 1 0-4.2 2.1 2.1 0 0 1 0 4.2zM7.1 20.5H3.5V9h3.6v11.5zM22.2 0H1.8C.8 0 0 .8 0 1.7v20.6c0 .9.8 1.7 1.8 1.7h20.4c1 0 1.8-.8 1.8-1.7V1.7C24 .8 23.2 0 22.2 0z"/></svg>',
    twitter: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M18.2 2.3h3.4l-7.4 8.4 8.7 11.5h-6.8l-5.3-7-6.1 7H1.3l7.9-9L.9 2.3h7l4.8 6.3 5.5-6.3zm-1.2 17.9h1.9L7 4.2H5z"/></svg>',
    website: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 6h-3a15.7 15.7 0 0 0-1.4-3.6A8 8 0 0 1 18.9 8zM12 4a14 14 0 0 1 1.9 4h-3.8A14 14 0 0 1 12 4zM4.3 14a8.2 8.2 0 0 1 0-4h3.4a16.5 16.5 0 0 0 0 4zm.8 2h3a15.7 15.7 0 0 0 1.4 3.6A8 8 0 0 1 5.1 16zm3-8h-3a8 8 0 0 1 4.4-3.6A15.7 15.7 0 0 0 8.1 8zM12 20a14 14 0 0 1-1.9-4h3.8A14 14 0 0 1 12 20zm2.3-6H9.7a14.7 14.7 0 0 1 0-4h4.6a14.7 14.7 0 0 1 0 4zm.3 5.6a15.7 15.7 0 0 0 1.4-3.6h3a8 8 0 0 1-4.4 3.6zm1.7-5.6a16.5 16.5 0 0 0 0-4h3.4a8.2 8.2 0 0 1 0 4z"/></svg>',
    instagram: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 8.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4zM17.3 5.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zM12 2c-2.7 0-3 0-4.1.1C4.4 2.2 2.2 4.4 2.1 7.9 2 9 2 9.3 2 12s0 3 .1 4.1c.1 3.5 2.3 5.7 5.8 5.8 1.1.1 1.4.1 4.1.1s3 0 4.1-.1c3.5-.1 5.7-2.3 5.8-5.8.1-1.1.1-1.4.1-4.1s0-3-.1-4.1c-.1-3.5-2.3-5.7-5.8-5.8C15 2 14.7 2 12 2z"/></svg>',
    youtube: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8zM9.6 15.6V8.4l6.3 3.6z"/></svg>',
    email: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 4-8 5-8-5V6l8 5 8-5z"/></svg>',
  };

  let data = null;

  // ---------------- Rendering ----------------
  function socials(p) {
    const links = Object.entries(p.socials || {}).filter(([k, v]) => ICONS[k] && safeUrl(v))
      .map(([k, v]) => `<a href="${safeUrl(v)}" target="_blank" rel="noopener" aria-label="${esc(k)}">${ICONS[k]}</a>`);
    if (p.email) links.push(`<a href="mailto:${esc(p.email)}" aria-label="email">${ICONS.email}</a>`);
    return links.join('');
  }

  function renderProfile() {
    const p = data.profile;
    const s = data.settings;
    document.title = `${p.name} — ${p.title}`;
    $('meta[name="description"]').setAttribute('content', s.metaDescription || p.tagline || '');
    if (s.accentColor) document.documentElement.style.setProperty('--accent', s.accentColor);
    $('.brand-name').textContent = p.name;
    $('.brand-mark').textContent = initials(p.name).slice(0, 1);
    $('#heroName').textContent = p.name;
    $('#heroTitle').textContent = p.title;
    $('#heroTagline').textContent = p.tagline;
    $('#heroAvatar').src = safeUrl(p.avatar) ? p.avatar : 'assets/avatar.svg';
    $('#heroAvatar').alt = `${p.name} profile photo`;
    $('#availability').classList.toggle('hidden', !p.availableForWork);
    const resume = $('#heroResume');
    resume.classList.toggle('hidden', !safeUrl(p.resumeUrl));
    if (safeUrl(p.resumeUrl)) resume.href = p.resumeUrl;
    $('#heroBook').classList.toggle('hidden', !data.meetingsEnabled || !s.showSections.meetings);
    ['#heroSocials', '#contactSocials', '#footerSocials'].forEach((id) => { $(id).innerHTML = socials(p); });

    const paras = String(p.about || p.tagline || '').split(/\n{2,}|\n/).filter(Boolean);
    $('#aboutText').innerHTML = paras.map((t) => `<p>${esc(t)}</p>`).join('');
    $('#factLocation').textContent = p.location || '—';
    $('#factEmail').textContent = p.email || '—';
    $('#factYears').textContent = p.yearsExperience ? `${p.yearsExperience} years` : '—';
    $('#factCerts').textContent = data.certifications.length || '—';
    $('#statYears').textContent = p.yearsExperience || data.experience.length || '—';
    const fewProjects = data.projects.length < 3 && data.certifications.length > data.projects.length;
    $('#statProjects').textContent = fewProjects ? data.certifications.length : (data.projects.length ? `${data.projects.length}+` : '—');
    $('#statProjects').nextElementSibling.textContent = fewProjects ? 'Certifications' : 'Projects shipped';

    const em = $('#ciEmail'); em.textContent = p.email || '—'; em.href = p.email ? `mailto:${p.email}` : '#';
    const ph = $('#ciPhone'); ph.textContent = p.phone || ''; ph.href = p.phone ? `tel:${p.phone.replace(/\s/g, '')}` : '#';
    $('#ciPhoneRow').classList.toggle('hidden', !p.phone);
    $('#ciLocation').textContent = p.location || '—';
    $('#footerName').textContent = p.name;
  }

  const logo = (src, name) => (safeUrl(src) ? `<img class="logo" src="${safeUrl(src)}" alt="" loading="lazy">` : `<div class="logo">${esc(initials(name))}</div>`);
  const tags = (arr) => (arr && arr.length ? `<div class="tags">${arr.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : '');
  const empty = (txt) => `<div class="empty">${esc(txt)}</div>`;

  function renderExperience() {
    $('#experienceList').innerHTML = data.experience.length ? data.experience.map((e) => `
      <article class="tl-item glass reveal">
        <div class="tl-head">
          ${logo(e.logo, e.company)}
          <div>
            <h3>${esc(e.role)}</h3>
            <div class="tl-meta">
              ${safeUrl(e.companyUrl) ? `<a href="${safeUrl(e.companyUrl)}" target="_blank" rel="noopener"><b>${esc(e.company)}</b></a>` : `<b>${esc(e.company)}</b>`}
              ${e.employmentType ? `<span>${esc(e.employmentType)}</span>` : ''}${e.location ? `<span>${esc(e.location)}</span>` : ''}
              ${e.current ? '<span class="now">● Current</span>' : ''}
            </div>
          </div>
          <span class="tl-date">${esc(range(e.startDate, e.endDate, e.current))}</span>
        </div>
        ${e.summary ? `<p>${esc(e.summary)}</p>` : ''}
        ${e.highlights?.length ? `<ul>${e.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
        ${tags(e.tech)}
      </article>`).join('') : empty('Experience will appear here soon.');
  }

  function renderEducation() {
    $('#educationList').innerHTML = data.education.length ? data.education.map((e) => `
      <article class="edu-card glass reveal">
        <div class="tl-head">${logo(e.logo, e.institution)}<span class="tl-date">${esc(range(e.startDate, e.endDate))}</span></div>
        <h3>${esc(e.degree)}${e.field ? ` · ${esc(e.field)}` : ''}</h3>
        <div class="inst">${esc(e.institution)}${e.location ? ` <span class="muted">· ${esc(e.location)}</span>` : ''}</div>
        ${e.description ? `<p>${esc(e.description)}</p>` : ''}
        ${e.highlights?.length ? `<ul style="margin:8px 0 0 18px;color:var(--muted)">${e.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
        ${e.grade ? `<span class="grade">${esc(e.grade)}</span>` : ''}
      </article>`).join('') : empty('Education details coming soon.');
  }

  function renderSkills() {
    const groups = {};
    data.skills.forEach((s) => { (groups[s.category || 'Other'] ||= []).push(s); });
    $('#skillsList').innerHTML = Object.keys(groups).length ? Object.entries(groups).map(([cat, list]) => `
      <div class="skill-group glass reveal">
        <h3>${esc(cat)}</h3>
        ${list.map((s) => (s.level === null || s.level === undefined
          ? `<span class="chip-skill">${safeUrl(s.icon) ? `<img src="${safeUrl(s.icon)}" alt="" width="16" height="16">` : ''}${esc(s.name)}</span>`
          : `<div class="skill"><div class="skill-top"><span class="nm">${safeUrl(s.icon) ? `<img src="${safeUrl(s.icon)}" alt="">` : ''}${esc(s.name)}</span><span class="pct">${Number(s.level)}%</span></div><div class="bar"><i data-w="${Number(s.level)}"></i></div></div>`)).join('')}
      </div>`).join('') : empty('Skills coming soon.');
  }

  function renderCerts() {
    $('#certList').innerHTML = data.certifications.length ? data.certifications.map((c) => `
      <article class="cert glass reveal">
        ${safeUrl(c.image) ? `<img class="cert-img" src="${safeUrl(c.image)}" alt="" loading="lazy">` : '<div class="cert-img">🏅</div>'}
        <h3>${esc(c.name)}</h3>
        <span class="issuer">${esc(c.issuer)}</span>
        <small>${c.issueDate ? `Issued ${esc(ym(c.issueDate))}` : ''}${c.expiryDate ? ` · Expires ${esc(ym(c.expiryDate))}` : ''}${c.credentialId ? `<br>ID: ${esc(c.credentialId)}` : ''}</small>
        ${safeUrl(c.credentialUrl) ? `<a class="verify" href="${safeUrl(c.credentialUrl)}" target="_blank" rel="noopener">Verify credential →</a>` : ''}
      </article>`).join('') : empty('Certifications coming soon.');
  }

  let projectFilter = 'All';
  function renderProjects() {
    const cats = ['All', ...new Set(data.projects.map((p) => p.category).filter(Boolean))];
    if (!cats.includes(projectFilter)) projectFilter = 'All';
    $('#projectFilters').innerHTML = cats.length > 2 ? cats.map((c) => `<button role="tab" class="${c === projectFilter ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('') : '';
    const list = data.projects.filter((p) => projectFilter === 'All' || p.category === projectFilter);
    $('#projectList').innerHTML = list.length ? list.map((p) => `
      <article class="project glass reveal">
        <div class="project-cover">${safeUrl(p.image) ? `<img src="${safeUrl(p.image)}" alt="${esc(p.title)}" loading="lazy">` : esc(initials(p.title))}${p.featured ? '<span class="featured">★ Featured</span>' : ''}</div>
        <div class="project-body">
          <h3>${esc(p.title)}</h3>
          ${p.summary ? `<p><b style="color:var(--text)">${esc(p.summary)}</b></p>` : ''}
          ${p.description ? `<p>${esc(p.description)}</p>` : ''}
          ${tags(p.tech)}
          <div class="project-links">
            ${safeUrl(p.liveUrl) ? `<a href="${safeUrl(p.liveUrl)}" target="_blank" rel="noopener">Live demo ↗</a>` : ''}
            ${safeUrl(p.repoUrl) ? `<a href="${safeUrl(p.repoUrl)}" target="_blank" rel="noopener">Source code ↗</a>` : ''}
          </div>
        </div>
      </article>`).join('') : empty('Projects coming soon.');
  }

  function applyVisibility() {
    const show = data.settings.showSections || {};
    $$('section[data-sec]').forEach((sec) => {
      const key = sec.dataset.sec;
      const hidden = show[key] === false || (key === 'meetings' && !data.meetingsEnabled);
      sec.classList.toggle('hidden', hidden);
    });
    $$('#navLinks a[data-sec]').forEach((a) => {
      const key = a.dataset.sec;
      a.classList.toggle('hidden', show[key] === false || (key === 'meetings' && !data.meetingsEnabled));
    });
  }

  function renderAll() {
    renderProfile(); renderExperience(); renderEducation(); renderSkills(); renderCerts(); renderProjects(); applyVisibility();
    observeReveals();
  }

  // ---------------- Effects ----------------
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      en.target.classList.add('in');
      $$('.bar i', en.target).forEach((b) => { b.style.width = `${b.dataset.w}%`; });
      io.unobserve(en.target);
    });
  }, { threshold: 0.12 }) : null;
  function observeReveals() {
    $$('.reveal:not(.in)').forEach((el) => (io ? io.observe(el) : el.classList.add('in')));
    if (!io) $$('.bar i').forEach((b) => { b.style.width = `${b.dataset.w}%`; });
  }

  // Theme
  const storedTheme = (() => { try { return localStorage.getItem('theme'); } catch { return null; } })();
  document.documentElement.dataset.theme = storedTheme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  $('#themeToggle').addEventListener('click', () => {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('theme', t); } catch { /* ignore */ }
  });

  // Nav
  const nav = $('#nav');
  const onScroll = () => nav.classList.toggle('scrolled', scrollY > 20);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  $('#menuBtn').addEventListener('click', () => {
    const open = $('#navLinks').classList.toggle('open');
    $('#menuBtn').setAttribute('aria-expanded', open);
  });
  $$('#navLinks a').forEach((a) => a.addEventListener('click', () => $('#navLinks').classList.remove('open')));
  if (io) {
    const spy = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (en.isIntersecting) $$('#navLinks a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#${en.target.id}`));
    }), { rootMargin: '-45% 0px -50% 0px' });
    $$('section[id]').forEach((s) => spy.observe(s));
  }
  $('#projectFilters').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-cat]');
    if (!b) return;
    projectFilter = b.dataset.cat;
    renderProjects(); observeReveals();
  });
  $('#year').textContent = new Date().getFullYear();

  // ---------------- Contact form ----------------
  // Static hosting has no server, so messages go through a form-to-email service.
  async function sendStaticContact(f) {
    if (f.website) return; // honeypot
    if (!data.contactEndpoint) throw new Error(`Please email me directly at ${data.profile.email}`);
    const res = await fetch(data.contactEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ name: f.name, email: f.email, phone: f.phone, _subject: `Portfolio: ${f.subject || 'New message'} — from ${f.name}`, message: f.message, _replyto: f.email, _template: 'table', _captcha: 'false' }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || String(out.success) === 'false') throw new Error(`Couldn't send right now — please email ${data.profile.email}`);
  }
  function validate(form) {
    let ok = true;
    $$('[required]', form).forEach((el) => {
      const bad = !el.value.trim() || (el.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(el.value.trim()));
      el.classList.toggle('invalid', bad);
      if (bad) ok = false;
    });
    return ok;
  }
  $('#contactForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget, status = $('#contactStatus'), btn = $('#contactBtn');
    status.className = 'form-status';
    if (!validate(form)) { status.textContent = 'Please fill in your name, a valid email and a message.'; status.classList.add('err'); return; }
    btn.disabled = true; btn.textContent = 'Sending…';
    try {
      const fields = Object.fromEntries(new FormData(form));
      if (data && data.static) await sendStaticContact(fields);
      else await api('/api/contact', { method: 'POST', body: JSON.stringify(fields) });
      form.reset();
      status.textContent = "✓ Message sent! I'll get back to you soon — check your inbox for a confirmation.";
      status.classList.add('ok');
    } catch (err) {
      status.textContent = err.message; status.classList.add('err');
    } finally { btn.disabled = false; btn.textContent = 'Send message'; }
  });

  // ---------------- Meeting scheduler ----------------
  const guestTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  let selectedSlot = null;
  const fmtTime = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const fmtFull = (iso) => new Date(iso).toLocaleString([], { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });

  async function loadDays() {
    try {
      const d = await api('/api/meetings/days');
      $('#tzNote').textContent = `· times shown in your timezone (${guestTz})`;
      if (!d.enabled || !d.days.length) { $('#dayStrip').innerHTML = '<p class="muted">No open slots right now — please use the contact form instead.</p>'; return; }
      $('#dayStrip').innerHTML = d.days.map((x) => {
        const dt = new Date(`${x.date}T12:00:00`);
        return `<button type="button" class="day" data-date="${x.date}"><small>${dt.toLocaleDateString([], { weekday: 'short' })}</small><b>${dt.getDate()}</b><small>${dt.toLocaleDateString([], { month: 'short' })}</small><span>${x.slots} open</span></button>`;
      }).join('');
    } catch { $('#dayStrip').innerHTML = '<p class="muted">Couldn\'t load availability.</p>'; }
  }
  async function loadSlots(date) {
    $('#slotGrid').innerHTML = '<p class="muted">Loading…</p>';
    const d = await api(`/api/meetings/slots?date=${date}`);
    $('#slotGrid').innerHTML = d.slots.length ? d.slots.map((s) => `<button type="button" class="slot" data-slot="${s}">${fmtTime(s)}</button>`).join('') : '<p class="muted">No times left on this day.</p>';
  }
  function setSlot(iso) {
    selectedSlot = iso;
    $$('.slot').forEach((b) => b.classList.toggle('on', b.dataset.slot === iso));
    const el = $('#selectedSlot');
    el.textContent = iso ? `📅 ${fmtFull(iso)}` : 'No time selected yet';
    el.classList.toggle('set', !!iso);
    $('#bookBtn').disabled = !iso;
  }
  $('#dayStrip').addEventListener('click', (e) => {
    const b = e.target.closest('.day'); if (!b) return;
    $$('.day').forEach((x) => x.classList.toggle('on', x === b));
    setSlot(null); loadSlots(b.dataset.date).catch(() => toast('Could not load times'));
  });
  $('#slotGrid').addEventListener('click', (e) => { const b = e.target.closest('.slot'); if (b) setSlot(b.dataset.slot); });
  $('#bookForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget, status = $('#bookStatus'), btn = $('#bookBtn');
    status.className = 'form-status';
    if (!selectedSlot) return;
    if (!validate(form)) { status.textContent = 'Please add your name and a valid email.'; status.classList.add('err'); return; }
    btn.disabled = true; btn.textContent = 'Booking…';
    try {
      const body = { ...Object.fromEntries(new FormData(form)), start: selectedSlot, timezone: guestTz, source: window.__bookingSource || 'website' };
      await api('/api/meetings/book', { method: 'POST', body: JSON.stringify(body) });
      status.textContent = `✓ Booked for ${fmtFull(selectedSlot)}. A calendar invite is on its way to your inbox.`;
      status.classList.add('ok');
      form.reset(); setSlot(null);
      const active = $('.day.on'); if (active) loadSlots(active.dataset.date);
      loadDays();
    } catch (err) {
      status.textContent = err.message; status.classList.add('err');
      const active = $('.day.on'); if (active) loadSlots(active.dataset.date);
    } finally { btn.textContent = 'Confirm booking'; btn.disabled = !selectedSlot; }
  });

  // ---------------- Boot + live updates ----------------
  async function load() {
    try {
      data = await api('/api/portfolio');
    } catch (err) {
      const res = await fetch('data/portfolio.json', { cache: 'no-store' });
      if (!res.ok) throw err;
      data = { ...(await res.json()), static: true, meetingsEnabled: false };
    }
    window.__portfolio = data;
    renderAll();
    document.dispatchEvent(new CustomEvent('portfolio:loaded', { detail: data }));
  }
  load().then(() => {
    if (data.static) return; // no server: no booking or live updates
    loadDays();
    startLiveUpdates();
  }).catch(() => toast('Could not load the portfolio. Please refresh.'));

  function startLiveUpdates() {
    if (!('EventSource' in window)) return;
    let t;
    const es = new EventSource('/api/events');
    es.addEventListener('update', (ev) => {
      clearTimeout(t);
      t = setTimeout(() => {
        load().catch(() => {});
        if (/availability|meetings/.test(ev.data)) loadDays();
      }, 300);
    });
  }
})();
