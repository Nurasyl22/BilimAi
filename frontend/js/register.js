'use strict';

/**
 * Тіркелу беті.
 *  • тіл таңдауышы
 *  • құпиясөз күшінің индикаторы
 *  • форманы жіберу → /api/auth/register → index.html
 *  • тіркелген қолданушыны бірден басты бетке жіберу
 */

(function () {
  const form = document.getElementById('registerForm');
  const msg = document.getElementById('registerMsg');
  const submit = document.getElementById('registerSubmit');
  const passwordInput = document.getElementById('regPassword');
  const strength = document.getElementById('strength');
  const strengthText = document.getElementById('strengthText');

  function setMessage(text, kind) {
    if (!msg) return;
    msg.textContent = text || '';
    msg.className = 'message-box' + (kind ? ` is-${kind}` : '');
  }

  /* ------------------------------------------------ құпиясөз күші */
  function scorePassword(value) {
    const pass = String(value || '');
    if (!pass) return 0;
    let score = 0;
    if (pass.length >= 6) score += 1;
    if (pass.length >= 10) score += 1;
    if (/[a-z]/.test(pass) && /[A-Z]/.test(pass)) score += 1;
    if (/\d/.test(pass)) score += 1;
    if (/[^\w\s]/.test(pass)) score += 1;
    return Math.min(4, Math.max(1, score));
  }

  function paintStrength() {
    if (!strength) return;
    const level = scorePassword(passwordInput ? passwordInput.value : '');
    strength.dataset.level = String(level);
    if (strengthText) {
      strengthText.textContent = level ? I18n.t(`auth.strength.${level}`) : '';
    }
  }

  if (passwordInput) passwordInput.addEventListener('input', paintStrength);

  /* --------------------------------------------------------- тіл */
  const langSelect = document.querySelector('select[data-lang-select]');
  I18n.setLang(I18n.stored());
  I18n.apply();
  if (langSelect) {
    langSelect.value = I18n.lang;
    langSelect.addEventListener('change', () => {
      I18n.setLang(langSelect.value);
      I18n.apply();
      document.title = `BilimAI — ${I18n.t('auth.register.title')}`;
      paintStrength();
    });
  }
  document.title = `BilimAI — ${I18n.t('auth.register.title')}`;
  paintStrength();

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

  /* --------------------------------- тіркелген болса — басты бет */
  (async function guard() {
    try {
      const session = await API.session();
      if (session && session.authenticated) location.replace('index.html');
    } catch {
      /* сервер жоқ болса — форма көріне береді */
    }
  })();

  /* -------------------------------------------------- жіберу */
  if (form) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      setMessage('');

      const name = String(document.getElementById('regName').value || '').trim();
      const email = String(document.getElementById('regEmail').value || '').trim();
      const password = String(document.getElementById('regPassword').value || '');
      const grade = String(document.getElementById('regGrade').value || '').trim();
      const school = String(document.getElementById('regSchool').value || '').trim();
      const city = String(document.getElementById('regCity').value || '').trim();

      if (name.length < 2) {
        setMessage('Атыңды толық жаз (кемінде 2 таңба).', 'error');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) {
        setMessage('Email форматы дұрыс емес.', 'error');
        return;
      }
      if (password.length < 6) {
        setMessage('Құпиясөз кемінде 6 таңбадан тұруы керек.', 'error');
        return;
      }

      if (submit) {
        submit.disabled = true;
        submit.dataset.label = submit.textContent;
        submit.textContent = '…';
      }

      try {
        await API.register({
          name,
          email,
          password,
          grade,
          school,
          city,
          language: I18n.lang
        });
        setMessage('Аккаунт жасалды. Басты бетке өтіп барамыз…', 'ok');
        location.replace('index.html');
      } catch (err) {
        const detail = err.data && err.data.errors && err.data.errors.length ? err.data.errors[0] : err.message;
        setMessage(detail || 'Тіркелу мүмкін болмады.', 'error');
        if (submit) {
          submit.disabled = false;
          if (submit.dataset.label) submit.textContent = submit.dataset.label;
        }
      }
    });
  }
})();
