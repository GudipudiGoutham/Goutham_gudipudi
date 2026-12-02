(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const forms = { login: $('loginForm'), forgot: $('forgotForm'), reset: $('resetForm') };
  const show = (name) => {
    Object.entries(forms).forEach(([k, f]) => f.classList.toggle('hidden', k !== name));
    const first = forms[name].querySelector('input');
    if (first) first.focus();
  };
  const post = async (url, body) => {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Something went wrong');
    return data;
  };
  const busy = (btn, on, label) => { btn.disabled = on; btn.textContent = on ? 'Please wait…' : label; };
  const adminHome = () => location.pathname.replace(/\/login(\.html)?$/, '/');

  // Show / hide password
  $('pwToggle').addEventListener('click', (e) => {
    const i = forms.login.password; const showPw = i.type === 'password';
    i.type = showPw ? 'text' : 'password'; e.target.textContent = showPw ? 'Hide' : 'Show';
  });
  document.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', () => {
    const i = forms.reset.elements[b.dataset.toggle]; const showPw = i.type === 'password';
    i.type = showPw ? 'text' : 'password'; b.textContent = showPw ? 'Hide' : 'Show';
  }));

  // Sign in
  forms.login.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('loginError'); err.textContent = '';
    const f = forms.login;
    if (!f.email.value || !f.password.value) { err.textContent = 'Enter your email and password.'; return; }
    busy($('loginBtn'), true);
    try {
      await post('/api/auth/login', { email: f.email.value.trim(), password: f.password.value });
      location.href = adminHome();
    } catch (ex) { err.textContent = ex.message; busy($('loginBtn'), false, 'Sign in'); }
  });

  // Forgot → send code
  let lastIdentifier = '';
  $('showForgot').addEventListener('click', () => {
    if (forms.login.email.value) forms.forgot.identifier.value = forms.login.email.value;
    show('forgot');
  });
  document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => show('login')));

  async function sendCode(identifier, errEl, btn, label) {
    errEl.textContent = ''; errEl.className = 'form-error';
    busy(btn, true);
    try {
      const r = await post('/api/auth/forgot', { identifier });
      lastIdentifier = identifier;
      $('sentInfo').textContent = r.sentTo && r.sentTo.length
        ? `We sent a 6-digit code to ${r.sentTo.join(' and ')}. It expires in 10 minutes. The message also shows your login email.`
        : r.message;
      show('reset');
    } catch (ex) { errEl.textContent = ex.message; }
    busy(btn, false, label);
  }
  forms.forgot.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = forms.forgot.identifier.value.trim();
    if (!id) { $('forgotError').textContent = 'Enter your email or mobile number.'; return; }
    sendCode(id, $('forgotError'), $('forgotBtn'), 'Send code');
  });
  $('resend').addEventListener('click', () => sendCode(lastIdentifier, $('resetError'), $('resend'), 'Send a new code'));

  // Code + new password
  forms.reset.code.addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6); });
  forms.reset.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = forms.reset; const err = $('resetError'); err.textContent = ''; err.className = 'form-error';
    if (!/^\d{6}$/.test(f.code.value)) { err.textContent = 'Enter the 6-digit code.'; return; }
    if (f.newPassword.value !== f.confirm.value) { err.textContent = "The two passwords don't match."; return; }
    busy($('resetBtn'), true);
    try {
      const r = await post('/api/auth/reset', { code: f.code.value, newPassword: f.newPassword.value });
      err.className = 'form-error form-ok';
      err.textContent = `✓ Password changed. Your login email is ${r.email}. Opening the admin portal…`;
      setTimeout(() => { location.href = adminHome(); }, 1800);
    } catch (ex) { err.textContent = ex.message; busy($('resetBtn'), false, 'Reset password & sign in'); }
  });
})();
