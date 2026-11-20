'use strict';

/**
 * Профиль беті — үш қойынды (профиль / статистика / баптаулар).
 *
 * Келісім (тесттер осыған сүйенеді):
 *   #profileName #profileEmail #profileAvatar
 *   #infoGrade #infoSchool #infoCity #infoBio #infoJoined
 *   #statPoints #statTests #statAverage #statNotes
 *   #setName #setBio #setCity #setGrade  (.color-choice[data-color])
 *   #panel-overview #panel-stats #panel-settings  (hidden қасиетімен)
 *   .profile-tab[data-tab] / .profile-tab.active
 *   #profileForm (submit) → #profileMsg
 */

(function () {
  const $ = (id) => document.getElementById(id);

  const PANELS = ['panel-overview', 'panel-stats', 'panel-settings'];
  const COLORS = ['blue', 'violet', 'green', 'orange'];

  let color = 'blue';

  function setMessage(el, text, kind) {
    if (!el) return;
    el.textContent = text || '';
    el.className = 'message-box' + (kind ? ` is-${kind}` : '');
  }

  /* ------------------------------------------------- панель ауыстыру */
  function switchTab(tab) {
    PANELS.forEach((id) => {
      const panel = $(id);
      if (!panel) return;
      const show = id === `panel-${tab}`;
      panel.hidden = !show;
      panel.classList.toggle('hidden', !show);
    });

    document.querySelectorAll('.profile-tab').forEach((btn) => {
      const active = btn.getAttribute('data-tab') === tab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    try {
      history.replaceState(null, '', `#${tab}`);
    } catch {
      /* file:// тәрізді ортада өткізіп жібереміз */
    }
  }

  /* --------------------------------------------------- аватар түсі */
  function paintColor(next, persistToForm) {
    color = COLORS.includes(next) ? next : 'blue';

    const avatar = $('profileAvatar');
    if (avatar) {
      avatar.classList.remove('avatar-blue', 'avatar-violet', 'avatar-green', 'avatar-orange');
      avatar.classList.add(`avatar-${color}`);
    }

    document.querySelectorAll('.color-choice').forEach((btn) => {
      const active = btn.getAttribute('data-color') === color;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    if (persistToForm) {
      // серверге кететін мән форма ішінде сақталады
      const hidden = $('setAvatarColor');
      if (hidden) hidden.value = color;
    }
  }

  /* -------------------------------------------------- деректерді салу */
  function fillInfo(user) {
    const empty = I18n.t('profile.placeholder.empty');

    const nameEl = $('profileName');
    if (nameEl) nameEl.textContent = user.name || '—';

    const emailEl = $('profileEmail');
    if (emailEl) emailEl.textContent = user.email || '—';

    const avatar = $('profileAvatar');
    if (avatar) avatar.textContent = user.initials || '—';

    const gradeEl = $('infoGrade');
    if (gradeEl) gradeEl.textContent = user.grade || empty;

    const schoolEl = $('infoSchool');
    if (schoolEl) schoolEl.textContent = user.school || empty;

    const cityEl = $('infoCity');
    if (cityEl) cityEl.textContent = user.city || empty;

    const joinedEl = $('infoJoined');
    if (joinedEl) joinedEl.textContent = user.createdAt ? UiKit.formatDate(user.createdAt) : '—';

    const bioEl = $('infoBio');
    if (bioEl) {
      bioEl.textContent = user.bio && user.bio.trim() ? user.bio : I18n.t('profile.placeholder.bio');
    }

    // шағын чиптер
    const chips = $('profileChips');
    if (chips) {
      const items = [user.grade, user.school, user.city].filter(Boolean);
      chips.innerHTML = items
        .map((text) => `<span class="badge">${UiKit.escapeHtml(text)}</span>`)
        .join('');
    }

    paintColor(user.avatarColor, true);

    // форманы толтырамыз
    if ($('setName')) $('setName').value = user.name || '';
    if ($('setGrade')) $('setGrade').value = user.grade || '';
    if ($('setSchool')) $('setSchool').value = user.school || '';
    if ($('setCity')) $('setCity').value = user.city || '';
    if ($('setBio')) $('setBio').value = user.bio || '';
    if ($('setLanguage')) $('setLanguage').value = I18n.lang;
  }

  function fillStats(progress) {
    const pointsEl = $('statPoints');
    if (pointsEl) pointsEl.textContent = String(UiKit.totalPoints(progress));

    const testsEl = $('statTests');
    if (testsEl) testsEl.textContent = String(UiKit.quizCount(progress));

    const avgEl = $('statAverage');
    if (avgEl) avgEl.textContent = `${UiKit.averagePercent(progress)}%`;

    const notesEl = $('statNotes');
    if (notesEl) notesEl.textContent = String(Number(progress && progress.notesCreated) || 0);
  }

  function render(user, progress) {
    fillInfo(user);
    fillStats(progress);
  }

  /* ------------------------------------------------------ қойындылар */
  document.querySelectorAll('.profile-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
  });

  document.querySelectorAll('.color-choice').forEach((btn) => {
    btn.addEventListener('click', () => paintColor(btn.getAttribute('data-color'), true));
  });

  /* ---------------------------------------------------- форма сақтау */
  const form = $('profileForm');
  if (form) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const msg = $('profileMsg');
      const btn = $('saveProfile');

      const payload = {
        name: String(($('setName') || {}).value || '').trim(),
        grade: String(($('setGrade') || {}).value || '').trim(),
        school: String(($('setSchool') || {}).value || '').trim(),
        city: String(($('setCity') || {}).value || '').trim(),
        bio: String(($('setBio') || {}).value || '').trim(),
        language: ($('setLanguage') || {}).value || I18n.lang,
        avatarColor: color
      };

      if (payload.name.length < 2) {
        setMessage(msg, 'Аты кемінде 2 таңба болуы керек.', 'error');
        return;
      }

      if (btn) {
        btn.disabled = true;
        const label = btn.querySelector('span');
        if (label) label.textContent = I18n.t('common.saving');
      }

      try {
        const res = await API.saveProfile(payload);
        Shell.user = res.user;
        render(res.user, Shell.progress);
        setMessage(msg, I18n.t('profile.saved'), 'ok');

        // тіл ауысса — интерфейсті де ауыстырамыз
        if (payload.language !== I18n.lang) {
          Shell.setLanguage(payload.language);
        } else {
          Shell.applyLanguage();
        }
        switchTab('settings');
      } catch (err) {
        const detail = err.data && err.data.errors && err.data.errors.length ? err.data.errors[0] : err.message;
        setMessage(msg, detail || 'Сақтау мүмкін болмады.', 'error');
      } finally {
        if (btn) {
          btn.disabled = false;
          const label = btn.querySelector('span');
          if (label) label.textContent = I18n.t('common.save');
        }
      }
    });
  }

  /* -------------------------------------------------- құпиясөз ауыстыру */
  const pwForm = $('passwordForm');
  if (pwForm) {
    pwForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const msg = $('passwordMsg');
      const btn = $('changePassword');

      const currentPassword = String(($('currentPassword') || {}).value || '');
      const newPassword = String(($('newPassword') || {}).value || '');

      if (!currentPassword || !newPassword) {
        setMessage(msg, 'Екі өрісті де толтыр.', 'error');
        return;
      }
      if (newPassword.length < 6) {
        setMessage(msg, 'Жаңа құпиясөз кемінде 6 таңба болуы керек.', 'error');
        return;
      }

      if (btn) btn.disabled = true;
      try {
        await API.changePassword({ currentPassword, newPassword });
        // тіркелген сессия сақталады, қалтадағы cookie өзгермейді
        setMessage(msg, I18n.t('profile.password.saved'), 'ok');
        if ($('currentPassword')) $('currentPassword').value = '';
        if ($('newPassword')) $('newPassword').value = '';
      } catch (err) {
        setMessage(msg, err.message || 'Құпиясөзді ауыстыру мүмкін болмады.', 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  /* --------------------------------------------------------- шығу */
  const logoutBtn = $('profileLogout');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      logoutBtn.disabled = true;
      try {
        await API.logout();
      } catch {
        /* сессия жоқ болса да кіру бетіне жібереміз */
      }
      location.replace('login.html');
    });
  }

  /* ---------------------------------------------------------- boot */
  (async function boot() {
    const session = await Shell.init('profile');
    if (!session) return;

    render(session.user, session.progress);

    // ашылған қойындыны hash-тан аламыз
    const hash = String(location.hash || '').replace('#', '');
    switchTab(['overview', 'stats', 'settings'].includes(hash) ? hash : 'overview');

    Shell.onRefresh = () => render(Shell.user, Shell.progress);

    const fresh = await Shell.refreshProgress();
    if (fresh) {
      Shell.progress = fresh;
      fillStats(fresh);
    }
  })();
})();
