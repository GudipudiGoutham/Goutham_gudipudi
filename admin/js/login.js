(() => {
  'use strict';
  const form = document.getElementById('loginForm');
  const err = document.getElementById('loginError');
  const btn = document.getElementById('loginBtn');
  document.getElementById('pwToggle').addEventListener('click', (e) => {
    const i = form.password; const show = i.type === 'password';
    i.type = show ? 'text' : 'password'; e.target.textContent = show ? 'Hide' : 'Show';
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    if (!form.email.value || !form.password.value) { err.textContent = 'Enter your email and password.'; return; }
    btn.disabled = true; btn.textContent = 'Signing in…';
    try {
      const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: form.email.value.trim(), password: form.password.value }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Sign in failed');
      location.href = location.pathname.replace(/\/login(\.html)?$/, '/');
    } catch (ex) {
      err.textContent = ex.message;
      btn.disabled = false; btn.textContent = 'Sign in';
    }
  });
})();
