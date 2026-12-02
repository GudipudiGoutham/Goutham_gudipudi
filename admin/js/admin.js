/* Admin portal SPA. Every editor talks to /api/admin/* (cookie-authenticated). */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const imgOk = (u) => /^(https?:\/\/|\/(?!\/))/i.test(String(u || ''));
  const view = $('#view');
  const ADMIN_BASE = location.pathname.replace(/\/(index\.html)?$/, '');
  let schema = {};
  let tz = '';

  // ---------- helpers
  async function api(url, opts = {}) {
    const isForm = opts.body instanceof FormData;
    const res = await fetch(`/api${url}`, { credentials: 'same-origin', ...opts, headers: isForm ? {} : { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
    if (res.status === 401) { location.href = `${ADMIN_BASE}/login`; throw new Error('Signed out'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }
  const send = (method, url, body) => api(url, { method, body: body instanceof FormData ? body : JSON.stringify(body ?? {}) });
  function toast(msg, type = 'ok') {
    const t = $('#toast'); t.textContent = msg; t.className = `toast show ${type}`;
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3200);
  }
  const fail = (e) => toast(e.message, 'err');
  const fmtDT = (iso) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  const fmtAgo = (iso) => { const s = (Date.now() - new Date(iso)) / 1000; if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)}m ago`; if (s < 86400) return `${Math.floor(s / 3600)}h ago`; return new Date(iso).toLocaleDateString(); };
  const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const confirmBox = (msg) => window.confirm(msg);
  const setActions = (html) => { $('#topActions').innerHTML = html || ''; };

  // ---------- modal
  const modal = $('#modal');
  function openModal(title, bodyHtml, footHtml, onSubmit) {
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = bodyHtml;
    $('#modalFoot').innerHTML = footHtml ?? '<button type="button" class="btn btn-ghost" data-close>Cancel</button><button type="submit" class="btn btn-primary" value="save">Save</button>';
    modal.onsubmitHandler = onSubmit;
    modal.showModal();
    bindImageFields($('#modalBody'));
  }
  const closeModal = () => modal.close();
  $('#modalClose').addEventListener('click', closeModal);
  $('#modalFoot').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeModal(); });
  $('#modalForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!modal.onsubmitHandler) return closeModal();
    const btn = $('#modalFoot button[type=submit]');
    if (btn) btn.disabled = true;
    try { await modal.onsubmitHandler($('#modalForm')); closeModal(); } catch (err) { fail(err); } finally { if (btn) btn.disabled = false; }
  });

  // ---------- image / file fields with drag & drop upload
  function imageField(name, label, value, accept = 'image/*') {
    const isPdf = /\.pdf$/i.test(value || '');
    return `<div class="full"><label>${esc(label)}</label>
      <div class="img-field" data-img="${esc(name)}">
        ${value && imgOk(value) && !isPdf ? `<img class="preview" src="${esc(value)}" alt="">` : `<div class="preview">${isPdf ? '📄 PDF' : 'No image'}</div>`}
        <div class="col">
          <input name="${esc(name)}" value="${esc(value || '')}" placeholder="Upload a file or paste a URL">
          <div class="row"><div class="drop" tabindex="0" style="flex:1">⬆ Drop file here or click to upload</div>
          ${value ? '<button type="button" class="btn btn-ghost btn-sm" data-clear>Remove</button>' : ''}</div>
          <input type="file" accept="${accept}" hidden>
        </div>
      </div></div>`;
  }
  async function uploadFile(file) {
    const fd = new FormData(); fd.append('file', file);
    return send('POST', '/admin/upload', fd);
  }
  function bindImageFields(root) {
    $$('.img-field', root).forEach((box) => {
      const text = $('input[name]', box), file = $('input[type=file]', box), drop = $('.drop', box);
      const setPreview = (url) => {
        const p = $('.preview', box);
        const isPdf = /\.pdf$/i.test(url);
        const n = document.createElement(url && imgOk(url) && !isPdf ? 'img' : 'div');
        n.className = 'preview';
        if (n.tagName === 'IMG') n.src = url; else n.textContent = isPdf ? '📄 PDF' : 'No image';
        p.replaceWith(n);
      };
      const handle = async (f) => {
        if (!f) return;
        drop.textContent = 'Uploading…';
        try { const r = await uploadFile(f); text.value = r.url; setPreview(r.url); toast('Uploaded'); } catch (e) { fail(e); }
        drop.textContent = '⬆ Drop file here or click to upload';
      };
      drop.addEventListener('click', () => file.click());
      drop.addEventListener('keydown', (e) => { if (e.key === 'Enter') file.click(); });
      file.addEventListener('change', () => handle(file.files[0]));
      drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); handle(e.dataTransfer.files[0]); });
      text.addEventListener('change', () => setPreview(text.value));
      $('[data-clear]', box)?.addEventListener('click', () => { text.value = ''; setPreview(''); });
    });
  }

  // ---------- schema-driven form
  function fieldHtml(f, v) {
    const req = f.required ? ' required' : '';
    const ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : '';
    switch (f.type) {
      case 'image': return imageField(f.name, f.label, v);
      case 'textarea': return `<label class="full">${esc(f.label)}<textarea name="${f.name}" rows="4"${req}${ph}>${esc(v || '')}</textarea></label>`;
      case 'list': return `<label class="full">${esc(f.label)}<textarea name="${f.name}" rows="4">${esc((v || []).join('\n'))}</textarea></label>`;
      case 'tags': return `<label class="full">${esc(f.label)}<input name="${f.name}" value="${esc((v || []).join(', '))}"${ph}></label>`;
      case 'checkbox': return `<label class="check"><input type="checkbox" name="${f.name}"${v ? ' checked' : ''}> ${esc(f.label)}</label>`;
      case 'select': return `<label>${esc(f.label)}<select name="${f.name}"><option value="">—</option>${f.options.map((o) => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
      case 'number': return `<label>${esc(f.label)}<input type="number" name="${f.name}" value="${v ?? ''}"${f.min !== undefined ? ` min="${f.min}"` : ''}${f.max !== undefined ? ` max="${f.max}"` : ''}></label>`;
      case 'month': return `<label>${esc(f.label)}<input type="month" name="${f.name}" value="${esc(v || '')}"${req}></label>`;
      case 'url': return `<label>${esc(f.label)}<input type="url" name="${f.name}" value="${esc(v || '')}" placeholder="https://"></label>`;
      default: return `<label>${esc(f.label)}<input name="${f.name}" value="${esc(v || '')}"${req}${ph}></label>`;
    }
  }
  function readForm(form, fields) {
    const out = {};
    for (const f of fields) {
      const el = form.elements[f.name];
      if (!el) continue;
      out[f.name] = f.type === 'checkbox' ? el.checked : el.value;
    }
    return out;
  }

  // =====================================================================
  const views = {};

  views.dashboard = async () => {
    setActions('<a class="btn btn-primary btn-sm" href="/" target="_blank" rel="noopener">Open website ↗</a>');
    const o = await api('/admin/overview');
    tz = o.timezone;
    $('#unreadPill').textContent = o.unreadMessages || '';
    const integ = (on, label, hint) => `<div class="row" style="justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border)"><span><span class="status-dot ${on ? 'on' : 'off'}"></span> ${label}</span><small class="muted">${on ? 'Connected' : esc(hint)}</small></div>`;
    const doneCount = o.today.tasks.filter((t) => t.done).length;
    view.innerHTML = `
      <div class="grid g-4">
        <div class="stat link" data-go="inbox"><small>Unread messages</small><b>${o.unreadMessages}</b><small>${o.totalMessages} total</small></div>
        <div class="stat link" data-go="meetings"><small>Upcoming meetings</small><b>${o.upcomingCount}</b><small>confirmed</small></div>
        <div class="stat link" data-go="planner"><small>Today's tasks</small><b>${doneCount}/${o.today.tasks.length}</b><small>completed</small></div>
        <div class="stat link" data-go="chats"><small>Mike conversations</small><b>${o.chats}</b><small>all time</small></div>
      </div>
      <div class="grid g-2" style="margin-top:18px">
        <div class="card"><h2>📅 Today · ${esc(new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }))}</h2>
          ${o.today.meetings.length ? o.today.meetings.map((m) => `<div class="task agenda-meeting" style="margin-bottom:8px"><span class="t-time">${new Date(m.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span><div class="t-main"><div class="t-title">${esc(m.topic)}</div><small class="muted">with ${esc(m.name)}</small></div></div>`).join('') : ''}
          ${o.today.tasks.length ? o.today.tasks.map((t) => `<div class="task ${t.done ? 'done' : ''}" style="margin-bottom:8px"><span class="t-time">${esc(t.time || '—')}</span><div class="t-main"><div class="t-title">${esc(t.title)}</div></div><span class="badge ${t.priority}">${t.priority}</span></div>`).join('') : ''}
          ${!o.today.meetings.length && !o.today.tasks.length ? '<div class="empty">Nothing planned today. <a href="#planner" style="color:var(--accent)">Add a task →</a></div>' : ''}
        </div>
        <div class="card"><h2>🔌 Integrations</h2>
          ${integ(o.integrations.email, `Email${o.integrations.emailProvider && o.integrations.emailProvider !== 'none' ? ` (${o.integrations.emailProvider === 'brevo' ? 'Brevo' : 'SMTP'})` : ''}`, 'Add Brevo key in Settings → keys')}
          ${integ(!!o.integrations.ownerEmail, `Owner inbox ${o.integrations.ownerEmail ? `· ${esc(o.integrations.ownerEmail)}` : ''}`, 'Add in Settings → keys')}
          ${integ(o.integrations.sms, `SMS / WhatsApp alerts ${o.integrations.ownerPhone ? `· ${esc(o.integrations.ownerPhone)}` : ''}`, 'Add in Settings → keys')}
          ${integ(o.integrations.ai, 'Mike AI (Claude)', 'Add in Settings → keys (offline mode now)')}
          <div class="row" style="margin-top:14px"><button class="btn btn-ghost btn-sm" data-test="email">Send test email</button><button class="btn btn-ghost btn-sm" data-test="sms">Send test SMS</button><button class="btn btn-ghost btn-sm" data-test="digest">Send today's digest</button></div>
          <p class="muted" style="margin-top:10px">Timezone: ${esc(o.timezone)}</p>
        </div>
      </div>
      <div class="card" style="margin-top:18px"><h2>🗂 Website content</h2>
        <div class="grid g-4">${Object.entries(o.counts).map(([k, n]) => `<div class="stat link" data-go="content/${k}"><small>${esc(schema[k]?.label || k)}</small><b>${n}</b></div>`).join('')}
        <div class="stat link" data-go="profile"><small>Profile</small><b>✎</b></div></div>
      </div>
      <div class="card"><h2>📆 Next meetings</h2>${o.upcomingMeetings.length ? `<div class="items">${o.upcomingMeetings.map((m) => `<div class="item"><div class="thumb">📅</div><div class="meta"><b>${esc(m.topic)} — ${esc(m.name)}</b><small>${fmtDT(m.start)} · ${esc(m.email)}</small></div><span class="badge ${m.status}">${m.status}</span></div>`).join('')}</div>` : '<div class="empty">No upcoming meetings yet.</div>'}</div>`;
    view.onclick = async (e) => {
      const go = e.target.closest('[data-go]'); if (go) { location.hash = go.dataset.go; return; }
      const t = e.target.closest('[data-test]');
      if (t) {
        t.disabled = true;
        try { const r = await send('POST', '/admin/notifications/test', { channel: t.dataset.test }); toast(r.ok ? 'Sent ✓' : r.skipped ? 'Not configured — check .env' : `Failed: ${r.error}`, r.ok ? 'ok' : 'err'); } catch (er) { fail(er); }
        t.disabled = false;
      }
    };
  };

  views.profile = async () => {
    const p = await api('/admin/profile');
    setActions('<button class="btn btn-primary btn-sm" form="profileForm" type="submit">Save profile</button>');
    const s = p.socials || {};
    view.innerHTML = `<form id="profileForm" class="card" novalidate><div class="form-grid">
      ${imageField('avatar', 'Profile picture', p.avatar)}
      <label>Full name<input name="name" value="${esc(p.name)}" required></label>
      <label>Title / headline<input name="title" value="${esc(p.title)}"></label>
      <label class="full">Tagline<input name="tagline" value="${esc(p.tagline)}"></label>
      <label class="full">About me <small class="muted">(blank line = new paragraph)</small><textarea name="about" rows="8">${esc(p.about)}</textarea></label>
      <label>Location<input name="location" value="${esc(p.location)}"></label>
      <label>Years of experience<input name="yearsExperience" value="${esc(p.yearsExperience)}" placeholder="e.g. 3+"></label>
      <label>Public email<input type="email" name="email" value="${esc(p.email)}"></label>
      <label>Public phone <small class="muted">(leave blank to hide)</small><input name="phone" value="${esc(p.phone)}"></label>
      ${imageField('resumeUrl', 'Resume / CV (PDF)', p.resumeUrl, 'application/pdf')}
      <label class="check full"><input type="checkbox" name="availableForWork"${p.availableForWork ? ' checked' : ''}> Show "Available for opportunities" badge</label>
      <label>GitHub<input type="url" name="s_github" value="${esc(s.github)}"></label>
      <label>LinkedIn<input type="url" name="s_linkedin" value="${esc(s.linkedin)}"></label>
      <label>X / Twitter<input type="url" name="s_twitter" value="${esc(s.twitter)}"></label>
      <label>Website<input type="url" name="s_website" value="${esc(s.website)}"></label>
      <label>Instagram<input type="url" name="s_instagram" value="${esc(s.instagram)}"></label>
      <label>YouTube<input type="url" name="s_youtube" value="${esc(s.youtube)}"></label>
    </div><div class="row" style="margin-top:18px"><span class="spacer"></span><button class="btn btn-primary" type="submit">Save profile</button></div></form>`;
    bindImageFields(view);
    $('#profileForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.currentTarget;
      const body = {};
      ['name', 'title', 'tagline', 'about', 'location', 'yearsExperience', 'email', 'phone', 'avatar', 'resumeUrl'].forEach((k) => { body[k] = f.elements[k].value; });
      body.availableForWork = f.elements.availableForWork.checked;
      body.socials = {};
      ['github', 'linkedin', 'twitter', 'website', 'instagram', 'youtube'].forEach((k) => { body.socials[k] = f.elements[`s_${k}`].value; });
      try { await send('PUT', '/admin/profile', body); toast('Profile saved — live on the website ✓'); } catch (er) { fail(er); }
    });
  };

  views.content = async (section) => {
    const def = schema[section];
    if (!def) { view.innerHTML = '<div class="empty">Unknown section</div>'; return; }
    $('#viewTitle').textContent = def.label;
    setActions(`<button class="btn btn-primary btn-sm" id="addItem">+ Add ${esc(def.label.replace(/s$/, '').toLowerCase())}</button>`);
    const list = await api(`/admin/content/${section}`);
    const titleOf = (r) => r.role || r.degree || r.name || r.title || '(untitled)';
    const subOf = (r) => [r.company, r.institution, r.issuer, r.category, r.summary, r.startDate && `${r.startDate} → ${r.current ? 'present' : r.endDate || ''}`, r.level != null && r.level !== '' && section === 'skills' ? `${r.level}%` : ''].filter(Boolean).join(' · ');
    const imgOf = (r) => r.logo || r.image || r.icon;
    view.innerHTML = list.length ? `<div class="items">${list.map((r) => `
      <div class="item" data-id="${r.id}">
        ${imgOk(imgOf(r)) ? `<img class="thumb" src="${esc(imgOf(r))}" alt="">` : `<div class="thumb">${esc(titleOf(r).slice(0, 2).toUpperCase())}</div>`}
        <div class="meta"><b>${esc(titleOf(r))} ${r.featured ? '<span class="badge new">featured</span>' : ''}${r.current ? ' <span class="badge confirmed">current</span>' : ''}</b><small>${esc(subOf(r))}</small></div>
        <div class="actions"><button class="btn btn-ghost btn-sm" data-edit>Edit</button><button class="btn btn-danger btn-sm" data-del>Delete</button></div>
      </div>`).join('')}</div>` : `<div class="empty">No ${esc(def.label.toLowerCase())} yet. Click “Add” to create the first one.</div>`;

    const edit = (rec) => openModal(rec ? `Edit ${def.label.replace(/s$/, '')}` : `Add ${def.label.replace(/s$/, '')}`,
      `<div class="form-grid">${def.fields.map((f) => fieldHtml(f, rec ? rec[f.name] : (f.type === 'number' && f.name === 'order' ? list.length + 1 : ''))).join('')}</div>`, null,
      async (form) => {
        const body = readForm(form, def.fields);
        if (rec) await send('PUT', `/admin/content/${section}/${rec.id}`, body); else await send('POST', `/admin/content/${section}`, body);
        toast('Saved — live on the website ✓'); views.content(section);
      });
    $('#addItem').onclick = () => edit(null);
    view.onclick = async (e) => {
      const item = e.target.closest('.item'); if (!item) return;
      const rec = list.find((r) => r.id === item.dataset.id);
      if (e.target.closest('[data-edit]')) edit(rec);
      if (e.target.closest('[data-del]') && confirmBox(`Delete “${titleOf(rec)}”?`)) {
        try { await send('DELETE', `/admin/content/${section}/${rec.id}`); toast('Deleted'); views.content(section); } catch (er) { fail(er); }
      }
    };
  };

  views.media = async () => {
    setActions('<button class="btn btn-primary btn-sm" id="upBtn">⬆ Upload files</button><input type="file" id="upInput" multiple accept="image/*,application/pdf" hidden>');
    const files = await api('/admin/uploads');
    view.innerHTML = `<p class="muted" style="margin-bottom:14px">Images and PDFs you upload are stored here. Copy a link to use it anywhere.</p>${files.length ? `<div class="media-grid">${files.map((f) => `
      <div class="media">${/\.pdf$/i.test(f.name) ? '<div class="pdf">📄</div>' : `<img src="${esc(f.url)}" alt="" loading="lazy">`}
      <div class="m"><button class="btn btn-ghost" data-copy="${esc(f.url)}">Copy URL</button><button class="btn btn-danger" data-delf="${esc(f.name)}">✕</button></div></div>`).join('')}</div>` : '<div class="empty">No uploads yet.</div>'}`;
    $('#upBtn').onclick = () => $('#upInput').click();
    $('#upInput').onchange = async (e) => {
      for (const f of e.target.files) { try { await uploadFile(f); } catch (er) { fail(er); } }
      toast('Upload complete'); views.media();
    };
    view.onclick = async (e) => {
      const c = e.target.closest('[data-copy]');
      if (c) { try { await navigator.clipboard.writeText(location.origin + c.dataset.copy); toast('Link copied'); } catch { prompt('Copy this URL', location.origin + c.dataset.copy); } }
      const d = e.target.closest('[data-delf]');
      if (d && confirmBox('Delete this file? Anything using it will show a broken image.')) { try { await send('DELETE', `/admin/uploads/${encodeURIComponent(d.dataset.delf)}`); views.media(); } catch (er) { fail(er); } }
    };
  };

  views.inbox = async (selId) => {
    let filter = views.inbox.filter || 'active';
    setActions(`<select id="inboxFilter" style="width:auto"><option value="active">Inbox</option><option value="new">Unread</option><option value="starred">Starred</option><option value="archived">Archived</option><option value="all">All</option></select>`);
    $('#inboxFilter').value = filter;
    $('#inboxFilter').onchange = (e) => { views.inbox.filter = e.target.value; views.inbox(); };
    const all = await api('/admin/messages');
    $('#unreadPill').textContent = all.filter((m) => m.status === 'new').length || '';
    const list = all.filter((m) => filter === 'all' || (filter === 'active' ? m.status !== 'archived' : filter === 'starred' ? m.starred : m.status === filter));
    const sel = list.find((m) => m.id === selId) || null;
    view.innerHTML = `<div class="inbox">
      <div class="items">${list.length ? list.map((m) => `<div class="item ${m.status === 'new' ? 'unread' : ''} ${sel && sel.id === m.id ? 'sel' : ''}" data-id="${m.id}">
        <div class="meta"><b>${m.starred ? '⭐ ' : ''}${esc(m.name)}</b><small>${esc(m.subject)}</small><small>${esc(m.message.slice(0, 80))}</small></div>
        <div style="text-align:right"><small class="muted">${fmtAgo(m.createdAt)}</small><br><span class="badge ${m.status}">${m.status}</span></div></div>`).join('') : '<div class="empty">No messages here.</div>'}</div>
      <div class="card msg-view">${sel ? `
        <div class="row"><h2 style="margin:0;flex:1">${esc(sel.subject)}</h2>
          <button class="btn btn-ghost btn-sm" data-star>${sel.starred ? '★ Unstar' : '☆ Star'}</button>
          <button class="btn btn-ghost btn-sm" data-arch>${sel.status === 'archived' ? 'Unarchive' : 'Archive'}</button>
          <button class="btn btn-danger btn-sm" data-delm>Delete</button></div>
        <p class="muted" style="margin-top:8px"><b style="color:var(--text)">${esc(sel.name)}</b> &lt;<a href="mailto:${esc(sel.email)}" style="color:var(--accent)">${esc(sel.email)}</a>&gt;${sel.phone ? ` · <a href="tel:${esc(sel.phone)}">${esc(sel.phone)}</a>` : ''} · ${fmtDT(sel.createdAt)}</p>
        <div class="msg-text">${esc(sel.message)}</div>
        ${(sel.replies || []).map((r) => `<div class="reply-log"><small class="muted">You replied · ${fmtDT(r.at)}</small><br>${esc(r.body)}</div>`).join('')}
        <form id="replyForm" style="margin-top:14px;display:flex;flex-direction:column;gap:10px">
          <label>Reply by email<textarea name="body" rows="6" placeholder="Hi ${esc(sel.name.split(' ')[0])}, thanks for reaching out…"></textarea></label>
          <div class="row"><span class="spacer"></span><button class="btn btn-primary" type="submit">Send reply ✉</button></div>
        </form>` : '<div class="empty">Select a message to read it.</div>'}</div></div>`;
    if (sel && sel.status === 'new') { send('PATCH', `/admin/messages/${sel.id}`, { status: 'read' }).then(() => { const n = all.filter((m) => m.status === 'new' && m.id !== sel.id).length; $('#unreadPill').textContent = n || ''; }).catch(() => {}); }
    view.onclick = async (e) => {
      const it = e.target.closest('.item[data-id]'); if (it) return views.inbox(it.dataset.id);
      if (!sel) return;
      try {
        if (e.target.closest('[data-star]')) { await send('PATCH', `/admin/messages/${sel.id}`, { starred: !sel.starred }); views.inbox(sel.id); }
        if (e.target.closest('[data-arch]')) { await send('PATCH', `/admin/messages/${sel.id}`, { status: sel.status === 'archived' ? 'read' : 'archived' }); views.inbox(); }
        if (e.target.closest('[data-delm]') && confirmBox('Delete this message permanently?')) { await send('DELETE', `/admin/messages/${sel.id}`); views.inbox(); }
      } catch (er) { fail(er); }
    };
    $('#replyForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const b = e.currentTarget.querySelector('button'); b.disabled = true; b.textContent = 'Sending…';
      try { await send('POST', `/admin/messages/${sel.id}/reply`, { body: e.currentTarget.body.value }); toast('Reply sent ✓'); views.inbox(sel.id); } catch (er) { fail(er); b.disabled = false; b.textContent = 'Send reply ✉'; }
    });
  };

  views.meetings = async () => {
    const tab = views.meetings.tab || 'upcoming';
    setActions(`<select id="mtTab" style="width:auto"><option value="upcoming">Upcoming</option><option value="past">Past</option><option value="cancelled">Cancelled</option><option value="all">All</option></select><a class="btn btn-ghost btn-sm" href="#availability">Edit availability</a>`);
    $('#mtTab').value = tab;
    $('#mtTab').onchange = (e) => { views.meetings.tab = e.target.value; views.meetings(); };
    const all = await api('/admin/meetings');
    const now = new Date().toISOString();
    const list = all.filter((m) => tab === 'all' || (tab === 'cancelled' ? ['cancelled', 'declined'].includes(m.status) : tab === 'upcoming' ? m.end >= now && m.status === 'confirmed' : m.end < now && !['cancelled', 'declined'].includes(m.status)));
    if (tab === 'upcoming') list.sort((a, b) => a.start.localeCompare(b.start));
    view.innerHTML = list.length ? `<div class="card table-wrap"><table><thead><tr><th>When</th><th>Guest</th><th>Topic</th><th>Status</th><th></th></tr></thead><tbody>${list.map((m) => `
      <tr data-id="${m.id}"><td><b>${fmtDT(m.start)}</b><br><small class="muted">guest tz: ${esc(m.guestTimezone || '')}</small></td>
      <td>${esc(m.name)}<br><small class="muted"><a href="mailto:${esc(m.email)}">${esc(m.email)}</a>${m.phone ? ` · ${esc(m.phone)}` : ''}</small></td>
      <td>${esc(m.topic)}${m.notes ? `<br><small class="muted">${esc(m.notes.slice(0, 120))}</small>` : ''}${m.source === 'mike' ? '<br><span class="badge">via Mike</span>' : ''}</td>
      <td><span class="badge ${m.status}">${m.status}</span></td>
      <td><div class="row"><button class="btn btn-ghost btn-sm" data-manage>Manage</button></div></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No meetings in this view.</div>';
    view.onclick = (e) => {
      const tr = e.target.closest('tr[data-id]'); if (!tr || !e.target.closest('[data-manage]')) return;
      const m = all.find((x) => x.id === tr.dataset.id);
      openModal(`${m.topic} — ${m.name}`, `<div class="form-grid">
        <p class="full muted">${fmtDT(m.start)} → ${new Date(m.end).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · ${esc(m.email)}</p>
        <label>Status<select name="status">${['confirmed', 'completed', 'cancelled', 'declined'].map((s) => `<option${s === m.status ? ' selected' : ''}>${s}</option>`).join('')}</select></label>
        <label>Meeting link <small class="muted">(guest is emailed when changed)</small><input name="meetingLink" type="url" value="${esc(m.meetingLink || '')}" placeholder="https://meet.google.com/…"></label>
        <label class="full">Cancellation reason <small class="muted">(sent to guest if cancelling)</small><input name="reason"></label>
        <label class="full">Private notes<textarea name="adminNotes" rows="3">${esc(m.adminNotes || '')}</textarea></label>
        </div>`, '<button type="button" class="btn btn-danger" id="delMeeting">Delete</button><span class="spacer"></span><button type="button" class="btn btn-ghost" data-close>Close</button><button type="submit" class="btn btn-primary">Save</button>',
        async (f) => {
          await send('PATCH', `/admin/meetings/${m.id}`, { status: f.status.value, meetingLink: f.meetingLink.value, adminNotes: f.adminNotes.value, reason: f.reason.value });
          toast(f.status.value === 'cancelled' && m.status !== 'cancelled' ? 'Cancelled — guest notified' : 'Saved'); views.meetings();
        });
      $('#delMeeting').onclick = async () => { if (confirmBox('Delete this meeting record? (No email is sent.)')) { await send('DELETE', `/admin/meetings/${m.id}`); closeModal(); views.meetings(); } };
    };
  };

  views.availability = async () => {
    const a = await api('/admin/availability');
    setActions('<button class="btn btn-primary btn-sm" form="availForm" type="submit">Save availability</button>');
    const DAYS = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
    const win = (w = { start: '09:00', end: '17:00' }) => `<div class="win"><input type="time" data-s value="${w.start}"> – <input type="time" data-e value="${w.end}"><button type="button" class="btn btn-ghost btn-sm" data-rmw>✕</button></div>`;
    view.innerHTML = `<form id="availForm"><div class="card"><h2>General</h2><div class="form-grid">
        <label class="check full"><input type="checkbox" name="enabled"${a.enabled ? ' checked' : ''}> Accept meeting bookings on the website</label>
        <label>Meeting length (minutes)<input type="number" name="slotMinutes" value="${a.slotMinutes}" min="10" max="240"></label>
        <label>Buffer between meetings (minutes)<input type="number" name="bufferMinutes" value="${a.bufferMinutes}" min="0" max="120"></label>
        <label>Minimum notice (hours)<input type="number" name="minNoticeHours" value="${a.minNoticeHours}" min="0"></label>
        <label>Book up to (days ahead)<input type="number" name="maxDaysAhead" value="${a.maxDaysAhead}" min="1" max="180"></label>
        <label class="full">Default meeting link (Zoom / Meet / Teams)<input type="url" name="meetingLink" value="${esc(a.meetingLink)}" placeholder="https://"></label>
        <label class="full">Blocked dates (holidays, leave) — comma separated YYYY-MM-DD<input name="blockedDates" value="${esc((a.blockedDates || []).join(', '))}"></label>
        <p class="full muted">All times are in your timezone: <b>${esc(a.timezone)}</b>. Visitors see slots converted to their own timezone.</p>
      </div></div>
      <div class="card"><h2>Weekly hours</h2>${Object.entries(DAYS).map(([k, label]) => `
        <div class="day-row" data-day="${k}"><b>${label}</b><div class="wins">${(a.days[k] || []).map(win).join('') || '<small class="muted none">Unavailable</small>'}</div><button type="button" class="btn btn-ghost btn-sm" data-addw>+ Add hours</button></div>`).join('')}
      </div></form>`;
    view.onclick = (e) => {
      if (e.target.closest('[data-rmw]')) { const wins = e.target.closest('.wins'); e.target.closest('.win').remove(); if (!$('.win', wins)) wins.innerHTML = '<small class="muted none">Unavailable</small>'; }
      if (e.target.closest('[data-addw]')) { const wins = $('.wins', e.target.closest('.day-row')); $('.none', wins)?.remove(); wins.insertAdjacentHTML('beforeend', win()); }
    };
    $('#availForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.currentTarget;
      const days = {};
      $$('.day-row', f).forEach((r) => { days[r.dataset.day] = $$('.win', r).map((w) => ({ start: $('[data-s]', w).value, end: $('[data-e]', w).value })); });
      try {
        await send('PUT', '/admin/availability', {
          enabled: f.enabled.checked, slotMinutes: f.slotMinutes.value, bufferMinutes: f.bufferMinutes.value, minNoticeHours: f.minNoticeHours.value,
          maxDaysAhead: f.maxDaysAhead.value, meetingLink: f.meetingLink.value, blockedDates: f.blockedDates.value.split(',').map((s) => s.trim()).filter(Boolean), days,
        });
        toast('Availability saved ✓');
      } catch (er) { fail(er); }
    });
  };

  views.planner = async () => {
    const st = views.planner.state ||= { date: todayISO(), month: todayISO().slice(0, 7) };
    setActions('<button class="btn btn-ghost btn-sm" id="digestNow">Send me today\'s plan</button><button class="btn btn-primary btn-sm" id="addTask">+ Add task</button>');
    const [y, mo] = st.month.split('-').map(Number);
    const first = new Date(y, mo - 1, 1);
    const startOffset = (first.getDay() + 6) % 7;
    const gridStart = new Date(y, mo - 1, 1 - startOffset);
    const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const gridEnd = new Date(gridStart); gridEnd.setDate(gridEnd.getDate() + 41);
    const [monthTasks, agenda] = await Promise.all([api(`/admin/tasks?from=${iso(gridStart)}&to=${iso(gridEnd)}`), api(`/admin/agenda?date=${st.date}`)]);
    const has = new Set(monthTasks.map((t) => t.date));
    const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(gridStart); d.setDate(d.getDate() + i); return d; });
    const dayTasks = agenda.tasks;
    const done = dayTasks.filter((t) => t.done).length;
    view.innerHTML = `<div class="planner">
      <div class="card">
        <div class="cal-head"><button class="icon-btn" data-mo="-1">‹</button><b>${first.toLocaleDateString([], { month: 'long', year: 'numeric' })}</b><button class="icon-btn" data-mo="1">›</button></div>
        <div class="cal">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<small>${d}</small>`).join('')}
          ${cells.map((d) => `<button data-d="${iso(d)}" class="${d.getMonth() !== mo - 1 ? 'other' : ''} ${iso(d) === todayISO() ? 'today' : ''} ${iso(d) === st.date ? 'sel' : ''} ${has.has(iso(d)) ? 'has' : ''}">${d.getDate()}</button>`).join('')}
        </div>
        <button class="btn btn-ghost btn-sm btn-block" style="margin-top:12px" data-today>Jump to today</button>
      </div>
      <div>
        <div class="card"><h2>${new Date(`${st.date}T12:00`).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h2>
          <div class="row"><small class="muted">${done}/${dayTasks.length} tasks done</small></div>
          <div class="progress"><i style="width:${dayTasks.length ? (done / dayTasks.length) * 100 : 0}%"></i></div>
          <form id="quickTask" class="row" style="margin-top:14px"><input name="title" placeholder="Quick add a task and press Enter…" style="flex:1;min-width:180px"><input type="time" name="time" style="width:120px"><select name="priority" style="width:110px"><option value="normal">Normal</option><option value="high">High</option><option value="low">Low</option></select><button class="btn btn-primary" type="submit">Add</button></form>
        </div>
        <div class="card"><h2>Schedule</h2><div class="items">
          ${agenda.meetings.map((m) => `<div class="task agenda-meeting"><span class="t-time">${new Date(m.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}</span><div class="t-main"><div class="t-title">📅 ${esc(m.topic)}</div><small class="muted">Meeting with ${esc(m.name)}${m.meetingLink ? ` · <a href="${esc(m.meetingLink)}" target="_blank" rel="noopener" style="color:var(--accent)">join</a>` : ''}</small></div></div>`).join('')}
          ${dayTasks.map((t) => `<div class="task ${t.done ? 'done' : ''}" data-id="${t.id}"><input type="checkbox" data-toggle${t.done ? ' checked' : ''} aria-label="Done"><span class="t-time">${esc(t.time || '—')}</span><div class="t-main"><div class="t-title">${esc(t.title)}</div>${t.notes ? `<small class="muted">${esc(t.notes)}</small>` : ''}${t.category ? ` <span class="badge">${esc(t.category)}</span>` : ''}</div><span class="badge ${t.priority}">${t.priority}</span><button class="btn btn-ghost btn-sm" data-edit>Edit</button><button class="btn btn-danger btn-sm" data-del>✕</button></div>`).join('')}
          ${!agenda.meetings.length && !dayTasks.length ? '<div class="empty">Nothing planned for this day.</div>' : ''}
        </div></div>
      </div></div>`;
    const taskModal = (t) => openModal(t ? 'Edit task' : 'New task', `<div class="form-grid">
        <label class="full">Title<input name="title" value="${esc(t?.title || '')}" required></label>
        <label>Date<input type="date" name="date" value="${esc(t?.date || st.date)}"></label>
        <label>Time<input type="time" name="time" value="${esc(t?.time || '')}"></label>
        <label>Priority<select name="priority">${['normal', 'high', 'low'].map((p) => `<option${p === (t?.priority || 'normal') ? ' selected' : ''}>${p}</option>`).join('')}</select></label>
        <label>Category<input name="category" value="${esc(t?.category || '')}" placeholder="e.g. Job search, Learning"></label>
        <label class="full">Notes<textarea name="notes" rows="3">${esc(t?.notes || '')}</textarea></label></div>`, null,
      async (f) => {
        const body = { title: f.title.value, date: f.date.value, time: f.time.value, priority: f.priority.value, category: f.category.value, notes: f.notes.value };
        if (t) await send('PUT', `/admin/tasks/${t.id}`, body); else await send('POST', '/admin/tasks', body);
        toast('Task saved'); views.planner();
      });
    $('#addTask').onclick = () => taskModal(null);
    $('#digestNow').onclick = async () => { try { await send('POST', '/admin/notifications/test', { channel: 'digest' }); toast('Digest sent to your phone/email'); } catch (er) { fail(er); } };
    $('#quickTask').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.currentTarget;
      if (!f.title.value.trim()) return;
      try { await send('POST', '/admin/tasks', { title: f.title.value, time: f.time.value, priority: f.priority.value, date: st.date }); views.planner(); } catch (er) { fail(er); }
    });
    view.onclick = async (e) => {
      const mo2 = e.target.closest('[data-mo]');
      if (mo2) { const d = new Date(y, mo - 1 + Number(mo2.dataset.mo), 1); st.month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; return views.planner(); }
      const dd = e.target.closest('[data-d]'); if (dd) { st.date = dd.dataset.d; st.month = st.date.slice(0, 7); return views.planner(); }
      if (e.target.closest('[data-today]')) { st.date = todayISO(); st.month = st.date.slice(0, 7); return views.planner(); }
      const row = e.target.closest('.task[data-id]'); if (!row) return;
      const t = dayTasks.find((x) => x.id === row.dataset.id);
      try {
        if (e.target.closest('[data-toggle]')) { await send('PUT', `/admin/tasks/${t.id}`, { done: e.target.checked }); views.planner(); }
        if (e.target.closest('[data-edit]')) taskModal(t);
        if (e.target.closest('[data-del]') && confirmBox('Delete this task?')) { await send('DELETE', `/admin/tasks/${t.id}`); views.planner(); }
      } catch (er) { fail(er); }
    };
  };

  views.chats = async () => {
    setActions('');
    const list = await api('/admin/chats');
    view.innerHTML = list.length ? `<p class="muted" style="margin-bottom:14px">What visitors asked Mike — useful to see what recruiters care about.</p><div class="items">${list.map((c) => `
      <div class="item" data-id="${c.id}"><div class="thumb">🤖</div><div class="meta"><b>${esc(c.turns[0]?.content || '')}</b><small>${c.turns.length / 2} questions · ${fmtAgo(c.updatedAt)}</small></div>
      <div class="actions"><button class="btn btn-ghost btn-sm" data-open>View</button><button class="btn btn-danger btn-sm" data-del>✕</button></div></div>`).join('')}</div>` : '<div class="empty">No conversations yet.</div>';
    view.onclick = async (e) => {
      const it = e.target.closest('.item'); if (!it) return;
      const c = list.find((x) => x.id === it.dataset.id);
      if (e.target.closest('[data-open]')) openModal('Conversation', c.turns.map((t) => `<div class="chat-turn ${t.role}">${esc(t.content)}</div>`).join(''), '<button type="button" class="btn btn-ghost" data-close>Close</button>');
      if (e.target.closest('[data-del]') && confirmBox('Delete this conversation?')) { await send('DELETE', `/admin/chats/${c.id}`); views.chats(); }
    };
  };

  views.settings = async () => {
    const [s, log, ig] = await Promise.all([api('/admin/settings'), api('/admin/notifications'), api('/admin/integrations')]);
    setActions('<button class="btn btn-primary btn-sm" form="setForm" type="submit">Save settings</button>');
    const n = s.notifications;
    const chk = (name, val, label) => `<label class="check"><input type="checkbox" name="${name}"${val ? ' checked' : ''}> ${label}</label>`;
    view.innerHTML = `<form id="setForm">
      <div class="card"><h2>🎨 Website</h2><div class="form-grid">
        <label>Site title<input name="siteTitle" value="${esc(s.siteTitle)}"></label>
        <label>Accent colour<input type="color" name="accentColor" value="${esc(s.accentColor)}"></label>
        <label class="full">SEO description<input name="metaDescription" value="${esc(s.metaDescription)}"></label>
        <div class="full"><label>Visible sections</label><div class="row" style="margin-top:8px">${Object.entries(s.showSections).map(([k, v]) => chk(`sec_${k}`, v, k[0].toUpperCase() + k.slice(1))).join('')}</div></div>
      </div></div>
      <div class="card"><h2>🔔 Notifications &amp; automation</h2><div class="form-grid">
        ${chk('smsOnContact', n.smsOnContact, 'Text me when someone sends a contact message')}
        ${chk('emailOnContact', n.emailOnContact, 'Email me contact messages')}
        ${chk('autoReplyContact', n.autoReplyContact, 'Send visitors an automatic “thanks” email')}
        ${chk('smsOnMeeting', n.smsOnMeeting, 'Text me when a meeting is booked')}
        ${chk('emailOnMeeting', n.emailOnMeeting, 'Email me meeting bookings (with calendar invite)')}
        ${chk('dailyDigest', n.dailyDigest, 'Send me a daily plan (tasks + meetings)')}
        <label>Daily plan time<input type="time" name="digestTime" value="${esc(n.digestTime)}"></label>
        <label>Meeting reminder (minutes before)<input type="number" name="meetingReminderMinutes" value="${n.meetingReminderMinutes}" min="5" max="1440"></label>
      </div></div>
      <div class="card"><h2>🤖 Mike — AI assistant</h2><div class="form-grid">
        ${chk('mikeEnabled', s.mike.enabled, 'Show Mike on the website')}
        <label class="full">Greeting<textarea name="mikeGreeting" rows="2">${esc(s.mike.greeting)}</textarea></label>
        <label class="full">Extra instructions for Mike <small class="muted">(e.g. "Mention I'm open to remote roles", "Preferred contact is email")</small><textarea name="mikeExtra" rows="4">${esc(s.mike.extraInstructions)}</textarea></label>
      </div></div></form>
      <form class="card" id="intForm" autocomplete="off"><h2>🔑 Email, SMS &amp; AI keys</h2>
        <p class="muted" style="margin-bottom:14px">Paste your keys here — no server editing needed. They're stored only on your server and never shown again in full. Leave a secret box empty to keep the current value.</p>
        <div class="form-grid">
          <label>Where to send notifications (your email)<input name="ownerEmail" type="email" value="${esc(ig.ownerEmail)}" placeholder="you@gmail.com"></label>
          <label>Your mobile for SMS alerts<input name="ownerPhone" value="${esc(ig.ownerPhone)}" placeholder="+19285551234"></label>
          <div class="full"><h3 style="font-size:14px;margin:6px 0 2px">📧 Email via Brevo — free, <b>use this on Render</b> ${ig.emailProvider === 'brevo' ? '<span class="badge replied">active</span>' : ''}</h3>
            <small class="muted">Render's free plan blocks normal email sending, so emails go through Brevo (free, 300/day, no card):
            <b>brevo.com</b> → sign up → <b>Senders, Domains &amp; Dedicated IPs → Senders → Add sender</b> (your Gmail, then click the link Brevo emails you) →
            <b>SMTP &amp; API → API Keys → Generate a new API key</b> → paste it below.</small></div>
          <label>Brevo API key ${ig.brevoKey.set ? `<small class="muted">saved ${esc(ig.brevoKey.hint)}</small>` : ''}<input name="brevoKey" type="password" placeholder="${ig.brevoKey.set ? 'leave empty to keep' : 'xkeysib-…'}" autocomplete="new-password"></label>
          <label>Verified sender email (your Gmail)<input name="brevoSenderEmail" type="email" value="${esc(ig.brevoSenderEmail)}" placeholder="you@gmail.com"></label>
          <label class="full">Sender name<input name="brevoSenderName" value="${esc(ig.brevoSenderName)}" placeholder="Goutham Gudipudi"></label>
          <div class="full"><h3 style="font-size:14px;margin:6px 0 2px">📧 Email via Gmail SMTP — only on Oracle/paid servers ${ig.emailProvider === 'smtp' ? '<span class="badge replied">active</span>' : ''}</h3><small class="muted">Google Account → Security → 2-Step Verification → <b>App passwords</b>. Leave empty when using Brevo.</small></div>
          <label>Gmail address (sends the emails)<input name="smtpUser" value="${esc(ig.smtpUser)}" placeholder="you@gmail.com"></label>
          <label>Gmail App Password ${ig.smtpPass.set ? `<small class="muted">saved ${esc(ig.smtpPass.hint)}</small>` : ''}<input name="smtpPass" type="password" placeholder="${ig.smtpPass.set ? 'leave empty to keep' : '16-character app password'}" autocomplete="new-password"></label>
          <label>SMTP server<input name="smtpHost" value="${esc(ig.smtpHost || 'smtp.gmail.com')}"></label>
          <label>Port<input name="smtpPort" type="number" value="${esc(ig.smtpUser ? ig.smtpPort : 465)}"></label>
          <label class="check"><input type="checkbox" name="smtpSecure"${ig.smtpSecure || !ig.smtpUser ? ' checked' : ''}> Use SSL (port 465)</label>
          <label>“From” name<input name="mailFrom" value="${esc(ig.mailFrom)}" placeholder="Goutham Gudipudi &lt;you@gmail.com&gt;"></label>
          <div class="full"><h3 style="font-size:14px;margin:6px 0 2px">📱 SMS / WhatsApp (Twilio)</h3><small class="muted">console.twilio.com → copy Account SID, Auth Token and your Twilio phone number.</small></div>
          <label>Account SID<input name="twilioSid" value="${esc(ig.twilioSid)}" placeholder="AC…"></label>
          <label>Auth Token ${ig.twilioToken.set ? `<small class="muted">saved ${esc(ig.twilioToken.hint)}</small>` : ''}<input name="twilioToken" type="password" placeholder="${ig.twilioToken.set ? 'leave empty to keep' : 'auth token'}" autocomplete="new-password"></label>
          <label>Twilio number<input name="twilioFrom" value="${esc(ig.twilioFrom)}" placeholder="+1…"></label>
          <label class="check"><input type="checkbox" name="twilioWhatsapp"${ig.twilioWhatsapp ? ' checked' : ''}> Send alerts on WhatsApp instead of SMS</label>
          <div class="full"><h3 style="font-size:14px;margin:6px 0 2px">🤖 Mike AI (Claude)</h3><small class="muted">console.anthropic.com → API keys → create key. Without it Mike uses simple built-in answers.</small></div>
          <label class="full">Anthropic API key ${ig.anthropicKey.set ? `<small class="muted">saved ${esc(ig.anthropicKey.hint)}</small>` : ''}<input name="anthropicKey" type="password" placeholder="${ig.anthropicKey.set ? 'leave empty to keep' : 'sk-ant-…'}" autocomplete="new-password"></label>
        </div>
        <div class="row" style="margin-top:16px"><span class="spacer"></span><button class="btn btn-primary" type="submit">Save keys</button></div>
        <p class="muted" style="margin-top:8px">After saving, use <b>Dashboard → Send test email / Send test SMS</b> to check.</p>
      </form>
      <div class="card"><h2>📜 Notification log</h2>${log.length ? `<div class="table-wrap"><table><thead><tr><th>When</th><th>Type</th><th>Channel</th><th>Summary</th><th>Result</th></tr></thead><tbody>${log.slice(0, 50).map((l) => `<tr><td>${fmtAgo(l.createdAt)}</td><td>${esc(l.kind)}</td><td>${esc(l.channel)}</td><td>${esc(l.summary)}</td><td><span class="badge ${l.ok ? 'replied' : 'cancelled'}">${l.ok ? 'sent' : l.skipped ? 'not configured' : 'failed'}</span></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No notifications sent yet.</div>'}</div>`;
    $('#intForm').smtpSecure.addEventListener('change', (e) => { $('#intForm').smtpPort.value = e.target.checked ? 465 : 587; });
    $('#intForm').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.currentTarget;
      const body = {};
      ['ownerEmail', 'ownerPhone', 'brevoKey', 'brevoSenderEmail', 'brevoSenderName', 'smtpHost', 'smtpPort', 'smtpUser', 'smtpPass', 'mailFrom', 'twilioSid', 'twilioToken', 'twilioFrom', 'anthropicKey'].forEach((k) => { body[k] = f.elements[k].value; });
      body.smtpSecure = f.smtpSecure.checked; body.twilioWhatsapp = f.twilioWhatsapp.checked;
      if (body.smtpUser && !body.mailFrom) body.mailFrom = body.smtpUser;
      if (!body.smtpUser) { delete body.smtpHost; delete body.smtpPort; delete body.smtpSecure; }
      if (body.brevoSenderEmail && !body.ownerEmail) body.ownerEmail = body.brevoSenderEmail;
      try { await send('PUT', '/admin/integrations', body); toast('Keys saved ✓ — active now'); views.settings(); } catch (er) { fail(er); }
    });
    $('#setForm').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.currentTarget;
      const showSections = Object.fromEntries(Object.keys(s.showSections).map((k) => [k, f[`sec_${k}`].checked]));
      try {
        await send('PUT', '/admin/settings', {
          siteTitle: f.siteTitle.value, accentColor: f.accentColor.value, metaDescription: f.metaDescription.value, showSections,
          notifications: { smsOnContact: f.smsOnContact.checked, emailOnContact: f.emailOnContact.checked, autoReplyContact: f.autoReplyContact.checked, smsOnMeeting: f.smsOnMeeting.checked, emailOnMeeting: f.emailOnMeeting.checked, dailyDigest: f.dailyDigest.checked, digestTime: f.digestTime.value, meetingReminderMinutes: f.meetingReminderMinutes.value },
          mike: { enabled: f.mikeEnabled.checked, greeting: f.mikeGreeting.value, extraInstructions: f.mikeExtra.value },
        });
        toast('Settings saved ✓');
      } catch (er) { fail(er); }
    });
  };

  views.account = async () => {
    setActions('');
    const me = await api('/auth/me');
    view.innerHTML = `<div class="grid g-2">
      <form class="card" id="credForm"><h2>🔐 Sign-in details</h2><div class="form-grid">
        <label class="full">Admin email<input type="email" name="email" value="${esc(me.email)}"></label>
        <label class="full">New password <small class="muted">(10+ chars, letters &amp; numbers — leave blank to keep)</small><input type="password" name="newPassword" autocomplete="new-password"></label>
        <label class="full">Current password <small class="muted">(required)</small><input type="password" name="currentPassword" required autocomplete="current-password"></label>
      </div><div class="row" style="margin-top:14px"><span class="spacer"></span><button class="btn btn-primary" type="submit">Update</button></div>
      <p class="muted" style="margin-top:10px">Changing these signs out every other device.</p></form>
      <div class="card"><h2>💾 Backup &amp; restore</h2>
        <p class="muted">Download all content, messages, meetings and tasks as one JSON file. Uploaded images live in the <code>uploads/</code> folder.</p>
        <div class="row" style="margin-top:14px"><a class="btn btn-primary" href="/api/admin/backup">Download backup</a><button class="btn btn-ghost" id="restoreBtn">Restore from file…</button><input type="file" id="restoreFile" accept="application/json" hidden></div>
      </div></div>`;
    $('#credForm').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.currentTarget;
      try {
        await send('POST', '/auth/credentials', { email: f.email.value !== me.email ? f.email.value : undefined, newPassword: f.newPassword.value || undefined, currentPassword: f.currentPassword.value });
        toast('Sign-in details updated ✓'); f.newPassword.value = ''; f.currentPassword.value = ''; loadMe();
      } catch (er) { fail(er); }
    });
    $('#restoreBtn').onclick = () => $('#restoreFile').click();
    $('#restoreFile').onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      if (!confirmBox('Restoring replaces current content with the backup. Continue?')) return;
      try { await send('POST', '/admin/restore', JSON.parse(await file.text())); toast('Backup restored ✓'); } catch (er) { fail(er); }
    };
  };

  views.publish = async () => {
    setActions('');
    const st = await api('/admin/publish');
    view.innerHTML = `
      <div class="card"><h2>🌍 Publish to GitHub Pages</h2>
        <p class="muted">Copies everything you've edited here — text, profile picture, logos, project images and your resume — to your free GitHub Pages site. It goes live about 1 minute after publishing.</p>
        <div class="row" style="margin:16px 0"><span><span class="status-dot ${st.configured ? 'on' : 'off'}"></span> ${st.configured ? `Connected to <b>${esc(st.repo)}</b> (${esc(st.branch)})` : 'GitHub not connected — publishing will save the files on this computer instead'}</span></div>
        <div class="row">
          <button class="btn btn-primary" id="publishBtn">🚀 Publish now</button>
          ${st.pagesUrl ? `<a class="btn btn-ghost" href="${esc(st.pagesUrl)}" target="_blank" rel="noopener">Open live site ↗</a>` : ''}
        </div>
        <div id="publishResult" style="margin-top:16px"></div>
        <p class="muted" style="margin-top:14px">${st.lastPublishedAt ? `Last published ${fmtAgo(st.lastPublishedAt)}${st.lastCommitUrl ? ` · <a href="${esc(st.lastCommitUrl)}" target="_blank" rel="noopener" style="color:var(--accent)">view commit</a>` : ''}` : 'Not published from here yet.'}
        ${st.lastError ? `<br><span style="color:var(--err)">Last error: ${esc(st.lastError)}</span>` : ''}</p>
      </div>
      <div class="card"><h2>What's different on GitHub Pages</h2>
        <p class="muted">GitHub Pages only hosts files, so these need the full server version and are hidden there: meeting booking, SMS alerts, this admin portal and the Claude-powered Mike. The contact form still emails you (via FormSubmit), and Mike answers with built-in replies.</p>
      </div>
      ${st.configured ? '' : `<div class="card"><h2>🔑 Connect GitHub (one time, about 3 minutes)</h2>
        <ol style="padding-left:20px;line-height:1.9">
          <li>On GitHub, open <b>Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token</b>.</li>
          <li>Name it <code>portfolio-publish</code> and pick an expiry (for example, 1 year).</li>
          <li><b>Repository access:</b> Only select repositories → <b>${esc(st.repo)}</b>.</li>
          <li><b>Permissions → Repository permissions → Contents:</b> Read and write.</li>
          <li>Click <b>Generate token</b> and copy it.</li>
          <li>Open the <code>.env</code> file in the project folder and set <code>GITHUB_TOKEN=</code> to the token. Then stop the site (Ctrl + C) and run <code>npm start</code> again.</li>
        </ol>
        <p class="muted">The token stays on your computer in <code>.env</code>, which is never uploaded to GitHub.</p></div>`}`;
    $('#publishBtn').onclick = async (e) => {
      const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Publishing…';
      const box = $('#publishResult');
      try {
        const r = await send('POST', '/admin/publish');
        const miss = r.missing?.length ? `<br><span style="color:var(--warn)">Skipped missing files: ${esc(r.missing.join(', '))}</span>` : '';
        if (r.mode === 'github') {
          box.innerHTML = r.changed
            ? `<div class="reply-log">✅ Published! Your live site updates in about 1 minute.<br><a href="${esc(r.commitUrl)}" target="_blank" rel="noopener" style="color:var(--accent)">View on GitHub</a> · <a href="${esc(r.pagesUrl)}" target="_blank" rel="noopener" style="color:var(--accent)">Open live site</a>${miss}</div>`
            : `<div class="reply-log">ℹ Nothing changed since the last publish — the live site is already up to date.${miss}</div>`;
          toast(r.changed ? 'Published ✓' : 'Already up to date');
          const html = box.innerHTML;
          await views.publish();
          $('#publishResult').innerHTML = html;
          return;
        } else {
          box.innerHTML = `<div class="reply-log">💾 Saved ${r.files.length} file(s) into this project folder:<br><code>${r.files.map(esc).join('<br>')}</code><br><br>Upload them to GitHub to go live (GitHub Desktop: Commit → Push), or connect GitHub below to make this one click.${miss}</div>`;
          toast('Files saved locally');
        }
      } catch (er) { box.innerHTML = `<div class="reply-log" style="border-color:var(--err)">❌ ${esc(er.message)}</div>`; fail(er); }
      btn.disabled = false; btn.textContent = '🚀 Publish now';
    };
  };

  // ---------- router
  const TITLES = { dashboard: 'Dashboard', profile: 'Profile & About', media: 'Media library', inbox: 'Inbox', meetings: 'Meetings', availability: 'Meeting availability', planner: 'Daily planner', chats: 'Mike conversations', settings: 'Settings & automation', publish: 'Publish to GitHub Pages', account: 'Account & backup' };
  async function route() {
    const hash = location.hash.slice(1) || 'dashboard';
    const [name, arg] = hash.split('/');
    $$('#sbNav a').forEach((a) => a.classList.toggle('active', a.dataset.view === hash));
    $('#sidebar').classList.remove('open'); $('#sbBackdrop').classList.remove('open');
    $('#viewTitle').textContent = TITLES[name] || '';
    view.onclick = null;
    view.innerHTML = '<div class="loading">Loading…</div>';
    try { await (views[name] || views.dashboard)(arg); } catch (e) { view.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
    window.scrollTo(0, 0);
  }
  async function loadMe() { const me = await api('/auth/me'); $('#sbEmail').textContent = me.email; }

  $('#menuBtn').addEventListener('click', () => { $('#sidebar').classList.add('open'); $('#sbBackdrop').classList.add('open'); });
  $('#sbBackdrop').addEventListener('click', () => { $('#sidebar').classList.remove('open'); $('#sbBackdrop').classList.remove('open'); });
  $('#logoutBtn').addEventListener('click', async () => { await fetch('/api/auth/logout', { method: 'POST' }); location.href = `${ADMIN_BASE}/login`; });
  addEventListener('hashchange', route);

  (async () => {
    try {
      await loadMe();
      schema = await api('/admin/schema');
      const msgs = await api('/admin/messages');
      $('#unreadPill').textContent = msgs.filter((m) => m.status === 'new').length || '';
      route();
    } catch (e) { if (e.message !== 'Signed out') view.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  })();
})();
