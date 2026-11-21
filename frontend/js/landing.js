'use strict';

/**
 * Лендинг (басты бет).
 *  • тіл таңдауышы (i18n.js қолданады)
 *  • тіркелген қолданушыға басқару тақтасына өту батырмасын көрсету
 *  • футер жылы
 */

(function () {
  const year = document.getElementById('landingYear');
  if (year) year.textContent = String(new Date().getFullYear());

  /* ----------------------------------------------- тіл */
  const langSelect = document.querySelector('select[data-lang-select]');
  I18n.setLang(I18n.stored());
  I18n.apply();
  if (langSelect) {
    langSelect.value = I18n.lang;
    langSelect.addEventListener('change', () => {
      I18n.setLang(langSelect.value);
      I18n.apply();
      document.title = `BilimAI — ${I18n.t('landing.doc.title')}`;
    });
  }
  document.title = `BilimAI — ${I18n.t('landing.doc.title')}`;

  /* ------------------------------- тіркелген болса — батырманы ауыстыру */
  (async function updateHeaderActions() {
    try {
      const response = await fetch('/api/auth/session', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) return;
      const session = await response.json();
      if (!session || !session.authenticated) return;
      ['landingAuthActions', 'landingHeroAuthActions', 'landingBottomAuthActions'].forEach((id) => {
        document.getElementById(id)?.classList.add('hidden');
      });
      ['landingDashboard', 'landingHeroDashboardAction', 'landingLoopDashboard', 'landingBottomDashboardAction'].forEach((id) => {
        document.getElementById(id)?.classList.remove('hidden');
      });
      document.getElementById('landingLoopRegister')?.classList.add('hidden');
    } catch {
      /* сервер жоқ болса — лендинг көріне береді */
    }
  })();
})();
