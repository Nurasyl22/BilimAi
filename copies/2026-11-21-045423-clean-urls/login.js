'use strict';

/**
 * Кіру беті.
 *  • тіл таңдауышы
 *  • құпиясөзді көрсету/жасыру
 *  • форманы жіберу → /api/auth/login → dashboard.html
 *  • тіркелген қолданушыны бірден дашбордқа жіберу
 */

(function () {
  const form = document.getElementById('loginForm');
  const msg = document.getElementById('loginMsg');
  const submit = document.getElementById('loginSubmit');

  function setMessage(text, kind) {
    if (!msg) return;
    msg.textContent = text || '';
    msg.className = 'message-box' + (kind ? ` is-${kind}` : '');
  }

  /* --------------------------------------------------------- тіл */
  const langSelect = document.querySelector('select[data-lang-select]');
  I18n.setLang(I18n.stored());
  I18n.apply();
  if (langSelect) {
    langSelect.value = I18n.lang;
    langSelect.addEventListener('change', () => {
      I18n.setLang(langSelect.value);
      I18n.apply();
      document.title = `BilimAI — ${I18n.t('auth.login.title')}`;
      if (msg && msg.textContent) setMessage(msg.textContent, msg.classList.contains('is-error') ? 'error' : null);
    });
  }
  document.title = `BilimAI — ${I18n.t('auth.login.title')}`;

  const forgot = document.getElementById('forgotLink');
  if (forgot) {
    forgot.addEventListener('click', (event) => {
      event.preventDefault();
      setMessage('Құпиясөзді қалпына келтіру әзірге қолжетімсіз — тіркелу бетінен жаңа аккаунт аш.', 'error');
    });
  }

  /* ---------------------------------------- құпиясөзді көрсету */
  document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.getAttribute('data-toggle-password'));
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.setAttribute('aria-pressed', show ? 'true' : 'false');
    });
  });

  /* --------------------------------- тіркелген болса — дашборд */
  (async function guard() {
    try {
      const session = await API.session();
      if (session && session.authenticated) {
        location.replace('dashboard.html');
      }
    } catch {
      /* сервер жоқ болса — форма көріне береді */
    }
  })();

  /* -------------------------------------------------- жіберу */
  if (form) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      setMessage('');

      const email = String(document.getElementById('loginEmail').value || '').trim();
      const password = String(document.getElementById('loginPassword').value || '');
      const remember = Boolean(document.getElementById('loginRemember').checked);

      if (!email || !password) {
        setMessage('Email мен құпиясөзді толтыр.', 'error');
        return;
      }

      if (submit) {
        submit.disabled = true;
        submit.dataset.label = submit.textContent;
        submit.textContent = '…';
      }

      try {
        await API.login({ email, password, remember });
        setMessage('Сәтті кірдің. Басты бетке өтіп барамыз…', 'ok');
        location.replace('dashboard.html');
      } catch (err) {
        setMessage(err.message || 'Кіру мүмкін болмады.', 'error');
        if (submit) {
          submit.disabled = false;
          if (submit.dataset.label) submit.textContent = submit.dataset.label;
        }
        const pw = document.getElementById('loginPassword');
        if (pw) {
          pw.focus();
          pw.select();
        }
      }
    });
  }
})();
