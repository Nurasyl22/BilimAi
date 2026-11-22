'use strict';

/**
 * BilimAI — ортақ клиенттік қабат.
 *
 *   API.*        — сервермен сөйлесу
 *   Shell.init() — сессияны тексеру, sidebar/topbar құру, тілді қосу
 *
 * Ереже: тіркелмеген қолданушы қорғалған бетті ашса — бірден login.html.
 *        Лендинг (/) және ортақ тапсырманың орындау сілтемесі — қоғамдық.
 *        Тіркелген қолданушы login/register ашса —
 *        бірден dashboard.html.
 */

(function () {
  /* ------------------------------------------------------------ API */
  async function request(path, options) {
    const opts = Object.assign({ headers: {} }, options);
    if (opts.body && typeof opts.body !== 'string') {
      opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers);
      opts.body = JSON.stringify(opts.body);
    }
    let res;
    try {
      res = await fetch(path, opts);
    } catch {
      throw new Error('Серверге қосылу мүмкін болмады. Сервер істеп тұр ма?');
    }
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!res.ok || (data && data.ok === false)) {
      const err = new Error((data && data.error) || 'Сұраныс орындалмады');
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  const API = {
    session: () => request('/api/auth/session'),
    login: (body) => request('/api/auth/login', { method: 'POST', body }),
    register: (body) => request('/api/auth/register', { method: 'POST', body }),
    logout: () => request('/api/auth/logout', { method: 'POST' }),
    profile: () => request('/api/profile'),
    saveProfile: (body) => request('/api/profile', { method: 'PATCH', body }),
    changePassword: (body) => request('/api/profile/password', { method: 'POST', body }),
    progress: () => request('/api/progress'),
    quizDailyLimit: () => request('/api/progress/daily-limit'),
    saveQuiz: (body) => request('/api/progress', { method: 'POST', body }),
    saveGoals: (body) => request('/api/goals', { method: 'POST', body }),
    explainQuiz: (body) => request('/api/ai/explain', { method: 'POST', body }),
    clearProgress: () => request('/api/progress', { method: 'DELETE' }),
    noteCreated: () => request('/api/notes/created', { method: 'POST' }),
    generateNotes: (body) => request('/api/ai/notes', { method: 'POST', body }),
    generateQuiz: (body) => request('/api/ai/quiz', { method: 'POST', body }),
    getPlan: (date) => request(`/api/plan?date=${encodeURIComponent(date)}`),
    savePlan: (date, tasks) => request(`/api/plan?date=${encodeURIComponent(date)}`, { method: 'PUT', body: { tasks } }),
    createActivity: (body) => request('/api/activities', { method: 'POST', body }),
    getActivity: (id) => request(`/api/activities/${encodeURIComponent(id)}`),
    getActivityResults: (id) => request(`/api/activities/${encodeURIComponent(id)}/results`),
    updateActivityResult: (activityId, resultId, name) => request(`/api/activities/${encodeURIComponent(activityId)}/results/${encodeURIComponent(resultId)}`, { method: 'PATCH', body: { name } }),
    deleteActivityResult: (activityId, resultId) => request(`/api/activities/${encodeURIComponent(activityId)}/results/${encodeURIComponent(resultId)}`, { method: 'DELETE' }),
    deleteActivity: (id) => request(`/api/activities/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    submitActivity: (id, body) => request(`/api/activities/${encodeURIComponent(id)}`, { method: 'POST', body }),
    myActivities: () => request('/api/activities/mine'),
    gameHistory: () => request('/api/game-history'),
    saveGameHistory: (body) => request('/api/game-history', { method: 'POST', body })
  };

  /* --------------------------------------------------------- көмекші */
  function escapeHtml(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function initialsOf(name) {
    return String(name || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || 'О';
  }

  function firstNameOf(name) {
    return String(name || '').trim().split(/\s+/).filter(Boolean)[0] || '';
  }

  const MONTHS = {
    kk: ['қаңтар', 'ақпан', 'наурыз', 'сәуір', 'мамыр', 'маусым', 'шілде', 'тамыз', 'қыркүйек', 'қазан', 'қараша', 'желтоқсан'],
    ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
    en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  };

  function formatDate(iso, opts) {
    const date = iso ? new Date(iso) : null;
    if (!date || Number.isNaN(date.getTime())) return '—';
    const lang = (window.I18n && I18n.lang) || 'kk';
    const months = MONTHS[lang] || MONTHS.kk;
    const day = date.getDate();
    const month = months[date.getMonth()];
    const year = date.getFullYear();
    if (opts && opts.short) {
      return lang === 'en' ? `${month} ${day}` : `${day} ${month}`;
    }
    return lang === 'en' ? `${month} ${day}, ${year}` : `${day} ${month} ${year}`;
  }

  function formatTime(iso) {
    const date = iso ? new Date(iso) : null;
    if (!date || Number.isNaN(date.getTime())) return '';
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  function averagePercent(progress) {
    const quizzes = (progress && progress.quizzes) || [];
    if (!quizzes.length) return 0;
    const sum = quizzes.reduce((acc, item) => acc + (Number(item.percent) || 0), 0);
    return Math.round(sum / quizzes.length);
  }

  function totalPoints(progress) {
    return Number(progress && progress.points) || 0;
  }

  function quizCount(progress) {
    return ((progress && progress.quizzes) || []).length;
  }

  /* -------------------------------------------------------- иконкалар */
  const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
    chat: '<path d="M21 12a8 8 0 0 1-8 8H7l-4 3v-6.5A8 8 0 0 1 11 4h2a8 8 0 0 1 8 8Z"/>',
    notes: '<path d="M5 3h11l3 3v15H5z"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    quiz: '<path d="M9 9a3 3 0 1 1 4.5 2.6c-.9.5-1.5 1.2-1.5 2.4"/><circle cx="12" cy="18" r=".6"/><rect x="3" y="3" width="18" height="18" rx="4"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 2.5 15 0 18-2.5-3-2.5-15.5 0-18Z"/>',
    logout: '<path d="M15 12H3M8 7l-5 5 5 5"/><path d="M13 4h6a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-6"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    arrow: '<path d="M9 6l6 6-6 6"/>',
    send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
    star: '<path d="m12 3 2.6 5.6 6 .8-4.4 4.3 1.1 6.1L12 17l-5.3 2.8 1.1-6.1L3.4 9.4l6-.8z"/>',
    fire: '<path d="M12 3s5 4 5 9a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5C10 9 12 6.5 12 3Z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    check: '<path d="M4 12.5 9 17.5 20 6.5"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2.2 4.8-4.8 2.2 2.2-4.8z"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1"/>'
  };

  function icon(name, cls) {
    const path = ICONS[name] || '';
    return `<svg class="ico${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  }

  /* ------------------------------------------------------------ shell */
  const NAV = [
    { section: 'nav.section.learn' },
    { key: 'dashboard', href: '/dashboard', icon: 'home', label: 'nav.dashboard' },
    { key: 'tutor', href: '/tutor', icon: 'chat', label: 'nav.tutor' },
    { key: 'notes', href: '/notes', icon: 'notes', label: 'nav.notes' },
    { key: 'quiz', href: '/quiz', icon: 'quiz', label: 'nav.quiz' },
    { key: 'career', href: '/career', icon: 'compass', label: 'nav.career' },
    { key: 'explain', href: '/explain', icon: 'notes', label: 'Түсіндіру' },
    { key: 'plan', href: '/plan', icon: 'clock', label: 'nav.plan' },
    { key: 'progress', href: '/progress', icon: 'chart', label: 'nav.progress' },
    { key: 'achievements', href: '/achievements', icon: 'star', label: 'nav.achievements' },
    { key: 'activities', href: '/activities', icon: 'send', label: 'nav.activities' },
    { key: 'gameHistory', href: '/game-history', icon: 'star', label: 'nav.gameHistory' }
  ];

  const Shell = {
    user: null,
    progress: null,
    pageKey: '',
    /** Беттер тіл ауысқанда динамикалық мәтінді қайта салу үшін орнатады. */
    onRefresh: null,

    async init(pageKey) {
      this.pageKey = pageKey || '';

      let session;
      try {
        session = await API.session();
      } catch {
        session = { authenticated: false, user: null };
      }

      if (!session || !session.authenticated) {
        // тіркелмеген — бірден кіру бетіне
        location.replace('/login');
        return null;
      }
      this.user = session.user;
      this.progress = session.progress;

      // тіл: бұл құрылғыда таңдалған тіл басым
      let lang = null;
      try {
        lang = localStorage.getItem(I18n.STORAGE_KEY);
      } catch {
        lang = null;
      }
      if (!I18n.SUPPORTED.includes(lang)) lang = this.user.language || 'kk';
      I18n.setLang(lang);

      this.renderChrome();
      this.applyLanguage();

      document.documentElement.classList.remove('auth-checking');
      return { user: this.user, progress: this.progress };
    },

    /** Тіркелген қолданушыны кіру бетінен алып кетеді. */
    async redirectIfSignedIn() {
      let session;
      try {
        session = await API.session();
      } catch {
        session = null;
      }
      const lang = I18n.stored();
      I18n.setLang(lang);
      I18n.apply();
      return session && session.authenticated ? session : null;
    },

    renderChrome() {
      const sidebar = document.getElementById('sidebar');
      const topbar = document.getElementById('topbar');
      const footer = document.getElementById('footer');
      const user = this.user;

      if (sidebar) {
        sidebar.innerHTML = `
          <a class="brand" href="/dashboard">
            <span class="brand-mark">B</span>
            <span class="brand-name-wrap">
              <span class="brand-name">Bilim<span>AI</span></span>
              <small data-i18n="brand.tagline">SMART LEARNING</small>
            </span>
          </a>
          <nav class="nav" aria-label="BilimAI">
            ${NAV.map((item) => {
              // бөлім тақырыбы
              if (item.section) {
                return `<div class="nav-section" data-i18n="${item.section}">${I18n.t(item.section)}</div>`;
              }
              const active = item.key === this.pageKey ? ' active' : '';
              const current = item.key === this.pageKey ? ' aria-current="page"' : '';
              return `<a class="nav-item${active}" href="${item.href}"${current}>
                ${icon(item.icon)}
                <span data-i18n="${item.label}">${I18n.t(item.label)}</span>
              </a>`;
            }).join('')}
          </nav>
          <div class="sidebar-foot">
            <div class="side-help">
              <strong data-i18n="side.help.title">Көмек керек пе?</strong>
              <p data-i18n="side.help.text">BilimAI мүмкіндіктерімен танысып көр.</p>
              <a href="/about" data-i18n="side.help.link">Жоба туралы →</a>
            </div>
            <a class="profile-mini" href="/profile">
              <span class="avatar avatar-${escapeHtml(user.avatarColor)}">${escapeHtml(user.initials)}</span>
              <span class="profile-mini-text">
                <strong>${escapeHtml(user.name)}</strong>
                <small data-i18n="profile.role.student">${I18n.t('profile.role.student')}</small>
              </span>
            </a>
            <button class="logout-btn" type="button" id="logoutBtn" data-i18n-title="common.logout" title="${I18n.t('common.logout')}">
              ${icon('logout')}
              <span data-i18n="common.logout">${I18n.t('common.logout')}</span>
            </button>
          </div>
        `;
      }

      if (topbar) {
        const titleKey = `topbar.${this.pageKey}.title`;
        topbar.innerHTML = `
          <button class="menu-toggle" type="button" id="menuToggle" data-i18n-aria="common.menu" aria-label="${I18n.t('common.menu')}">
            ${icon('menu')}
          </button>
          <div class="breadcrumb">
            <span>BilimAI</span>
            <span class="sep" aria-hidden="true">/</span>
            <strong data-i18n="${titleKey}">${I18n.t(titleKey)}</strong>
          </div>
          <div class="topbar-spacer"></div>
          <span class="date-pill" id="topbarDate"></span>
          <div class="lang-wrap">
            ${icon('globe')}
            <select data-lang-select data-i18n-aria="common.language" aria-label="${I18n.t('common.language')}">
              ${I18n.SUPPORTED.map(
                (code) => `<option value="${code}"${code === I18n.lang ? ' selected' : ''}>${escapeHtml(I18n.DICT[code]['lang.name'])}</option>`
              ).join('')}
            </select>
          </div>
          <a class="topbar-user" href="/profile">
            <span class="avatar avatar-sm avatar-${escapeHtml(user.avatarColor)}">${escapeHtml(user.initials)}</span>
            <span>${escapeHtml(user.name)}</span>
          </a>
        `;
        this.renderDate();
      }

      if (footer) {
        footer.innerHTML = `
          <span>© ${new Date().getFullYear()} BilimAI</span>
          <span data-i18n="footer.note">${I18n.t('footer.note')}</span>
        `;
      }

      this.bindChrome();
    },

    /** Topbar-дағы бүгінгі күн (фото бойынша «2026 ж. 17 қараша»). */
    renderDate() {
      const el = document.getElementById('topbarDate');
      if (!el) return;
      const now = new Date();
      const lang = I18n.lang;
      const months = MONTHS[lang] || MONTHS.kk;
      const day = now.getDate();
      const month = months[now.getMonth()];
      const year = now.getFullYear();
      if (lang === 'en') el.textContent = `${month} ${day}, ${year}`;
      else if (lang === 'ru') el.textContent = `${day} ${month} ${year}`;
      else el.textContent = `${year} ж. ${day} ${month}`;
    },

    bindChrome() {
      const logoutBtn = document.getElementById('logoutBtn');
      if (logoutBtn && !logoutBtn.dataset.bound) {
        logoutBtn.dataset.bound = '1';
        logoutBtn.addEventListener('click', async () => {
          logoutBtn.disabled = true;
          try {
            await API.logout();
          } catch {
            /* сессия жоқ болса да кіру бетіне жібереміз */
          }
          location.replace('/login');
        });
      }

      const langSelect = document.querySelector('select[data-lang-select]');
      if (langSelect && !langSelect.dataset.bound) {
        langSelect.dataset.bound = '1';
        langSelect.addEventListener('change', () => {
          this.setLanguage(langSelect.value);
        });
      }

      const menuToggle = document.getElementById('menuToggle');
      const scrim = document.getElementById('scrim');
      const sidebar = document.getElementById('sidebar');
      const closeMenu = () => {
        if (sidebar) sidebar.classList.remove('is-open');
        if (scrim) scrim.classList.remove('is-open');
      };
      if (menuToggle && !menuToggle.dataset.bound) {
        menuToggle.dataset.bound = '1';
        menuToggle.addEventListener('click', () => {
          if (sidebar) sidebar.classList.toggle('is-open');
          if (scrim) scrim.classList.toggle('is-open');
        });
      }
      if (scrim && !scrim.dataset.bound) {
        scrim.dataset.bound = '1';
        scrim.addEventListener('click', closeMenu);
      }
      if (sidebar && !sidebar.dataset.bound) {
        sidebar.dataset.bound = '1';
        sidebar.addEventListener('click', (event) => {
          if (event.target.closest('a')) closeMenu();
        });
      }
    },

    setLanguage(lang) {
      I18n.setLang(lang);
      I18n.apply();
      // тіл таңдауышын синхронда
      const sel = document.querySelector('select[data-lang-select]');
      if (sel) sel.value = I18n.lang;
      // пайдаланушы есімі тілге тәуелсіз — оны қайта жазамыз (жоғалып кетпеуі үшін)
      this.refillUserText();
      this.renderDate();
      if (typeof this.onRefresh === 'function') this.onRefresh();
      // серверге де сақтаймыз (үнсіз)
      API.saveProfile({ language: I18n.lang }).catch(() => {});
    },

    /** Тіл ауысқанда есім/инициал сияқты деректер сақталып қалады. */
    refillUserText() {
      if (!this.user) return;
      const mini = document.querySelector('.profile-mini strong');
      if (mini) mini.textContent = this.user.name;
      const miniAvatar = document.querySelector('.profile-mini .avatar');
      if (miniAvatar) miniAvatar.textContent = this.user.initials;
      const topName = document.querySelector('.topbar-user span:last-child');
      if (topName) topName.textContent = this.user.name;
      document.querySelectorAll('[data-user-name]').forEach((el) => {
        el.textContent = this.user.name;
      });
      document.querySelectorAll('[data-user-first-name]').forEach((el) => {
        el.textContent = firstNameOf(this.user.name);
      });
      document.querySelectorAll('[data-user-initials]').forEach((el) => {
        el.textContent = this.user.initials;
      });
      document.querySelectorAll('[data-user-email]').forEach((el) => {
        el.textContent = this.user.email;
      });
    },

    applyLanguage() {
      I18n.apply();
      this.refillUserText();
    },

    async refreshProgress() {
      try {
        const data = await API.progress();
        this.progress = data.progress;
      } catch {
        /* үнсіз */
      }
      return this.progress;
    }
  };

  /* ------------------------------------------------- мәзір жабылуы */
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const sidebar = document.getElementById('sidebar');
    const scrim = document.getElementById('scrim');
    if (sidebar) sidebar.classList.remove('is-open');
    if (scrim) scrim.classList.remove('is-open');
  });

  window.API = API;
  window.Shell = Shell;
  window.UiKit = {
    icon,
    escapeHtml,
    initialsOf,
    firstNameOf,
    formatDate,
    formatTime,
    averagePercent,
    totalPoints,
    quizCount
  };
})();
